"""Keep the saved Collection Log catalog/category map aligned with the full player logs.

Temple's static items/categories endpoints can lag newly released Collection Log
entries. The full per-player logs already contain those entries (including
zero-count items), so they are the authoritative fallback for item identity and
category membership.
"""
from copy import deepcopy

TABS = ("bosses", "raids", "clues", "minigames", "other")


def _catalog_items(catalog):
    if isinstance(catalog, dict) and isinstance(catalog.get("items"), dict):
        return deepcopy(catalog), deepcopy(catalog["items"])
    if isinstance(catalog, dict):
        numeric = {str(k): v for k, v in catalog.items() if str(k).isdigit() and isinstance(v, str)}
        if numeric:
            return {"items": numeric}, numeric
    if isinstance(catalog, list):
        items = {}
        for row in catalog:
            if isinstance(row, dict):
                item_id = row.get("id", row.get("item_id"))
                name = row.get("name", row.get("item_name"))
                try:
                    item_id = int(item_id)
                except (TypeError, ValueError):
                    continue
                if item_id > 0 and name:
                    items[str(item_id)] = str(name)
        return {"items": items}, items
    return {"items": {}}, {}


def _category_root(categories):
    out = deepcopy(categories) if isinstance(categories, dict) else {}
    if isinstance(out.get("data"), dict):
        root = out["data"]
    else:
        root = out
    for tab in TABS:
        if not isinstance(root.get(tab), dict):
            root[tab] = {}
    return out, root


def augment_catalog_categories(players, catalog, categories):
    out_catalog, items = _catalog_items(catalog)
    out_categories, root = _category_root(categories)

    existing = set()
    category_locations = {}
    for tab in TABS:
        for key, values in root[tab].items():
            if not isinstance(values, list):
                continue
            category_locations.setdefault(str(key), (tab, key))
            for value in values:
                try:
                    item_id = int(value.get("id", value.get("item_id")) if isinstance(value, dict) else value)
                except (TypeError, ValueError):
                    continue
                if item_id > 0:
                    existing.add(item_id)

    inferred_items = 0
    inferred_category_links = 0

    def add_item(node, category):
        nonlocal inferred_items, inferred_category_links
        if not isinstance(node, dict):
            return False
        raw_id = node.get("id", node.get("item_id"))
        try:
            item_id = int(raw_id)
        except (TypeError, ValueError):
            return False
        if item_id <= 0:
            return False
        name = str(node.get("name", node.get("item_name", ""))).strip()
        if name and str(item_id) not in items:
            items[str(item_id)] = name
            inferred_items += 1
        if item_id not in existing and category:
            tab, key = category_locations.get(category, ("other", category))
            values = root[tab].setdefault(key, [])
            values.append(item_id)
            existing.add(item_id)
            category_locations.setdefault(category, (tab, key))
            inferred_category_links += 1
        return True

    def walk(node, category=""):
        if isinstance(node, list):
            for value in node:
                walk(value, category)
            return
        if not isinstance(node, dict):
            return
        if add_item(node, category):
            return
        for key, value in node.items():
            next_category = category or (str(key) if not str(key).isdigit() else "")
            walk(value, next_category)

    for log in (players or {}).values():
        data = log.get("data", log) if isinstance(log, dict) else {}
        walk(data.get("items", {}) if isinstance(data, dict) else {})

    out_catalog["items"] = items
    return out_catalog, out_categories, {
        "catalogItems": len(items),
        "categoryItems": len(existing),
        "inferredCatalogItems": inferred_items,
        "inferredCategoryLinks": inferred_category_links,
    }
