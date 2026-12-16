#!/usr/bin/env python3
"""Build a historical GE valuation of the group's saved Collection Log.

Backfill uses repository versions of temple-clog.json as ownership snapshots and
OSRS Wiki one-year price series as the contemporaneous market-value source.
After the one-time backfill, weekly runs append the current saved valuation only.
"""
import argparse
import concurrent.futures
import json
import subprocess
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs" / "data"
TEMPLE = DATA / "temple-clog.json"
PRICES = DATA / "ge-prices.json"
OUT = DATA / "collection-value-history.json"
UA = "United-Gimps-Collection-Value-History/1.0 (+https://github.com/MarnixS/fun)"
API = "https://prices.runescape.wiki/api/v1/osrs/timeseries"
PLAYERS = ("dikste", "big dog aura", "lijpste", "poep aura", "lompste")

SPECIAL_DEPS = {
    33634: (33639, 19547),
    13274: (13263,), 13275: (13263,), 13276: (13263,),
    29799: (29801, 19553),
    29790: (29796,), 29792: (29796,), 29794: (29796,),
    28319: (28338,), 28321: (28338,), 28323: (28338,), 28325: (28338,),
    28279: (28316, 28301, 565, 28276),
    28281: (28313, 28304, 565, 28276),
    28283: (28310, 28298, 565, 28276),
    28285: (28307, 28295, 565, 28276),
}


def millis(value):
    try:
        n = float(value)
        if n > 0:
            return int(n if n > 1e12 else n * 1000)
    except (TypeError, ValueError):
        pass
    if isinstance(value, str):
        try:
            return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)
        except ValueError:
            pass
    return 0


def read_json(path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {} if default is None else default


def extract_counts(doc):
    by_player = {key: {} for key in PLAYERS}

    def walk(node, target):
        if isinstance(node, list):
            for value in node:
                walk(value, target)
            return
        if not isinstance(node, dict):
            return
        try:
            item_id = int(node.get("id", node.get("item_id", 0)))
        except (TypeError, ValueError):
            item_id = 0
        if item_id > 0:
            try:
                count = max(0, int(node.get("count", node.get("quantity", 0)) or 0))
            except (TypeError, ValueError):
                count = 0
            target[item_id] = max(target.get(item_id, 0), count)
            return
        for value in node.values():
            walk(value, target)

    for key in PLAYERS:
        log = (doc.get("players") or {}).get(key)
        data = log.get("data", log) if isinstance(log, dict) else {}
        walk(data.get("items", {}) if isinstance(data, dict) else {}, by_player[key])
    return by_player


def latest_price_map(snapshot):
    data = snapshot.get("data") if isinstance(snapshot, dict) else {}
    out = {}
    for raw_id, row in (data or {}).items():
        try:
            item_id = int(raw_id)
        except (TypeError, ValueError):
            continue
        if not isinstance(row, dict):
            continue
        high, low = row.get("high"), row.get("low")
        values = [float(x) for x in (high, low) if isinstance(x, (int, float)) and x > 0]
        if values:
            out[item_id] = sum(values) / len(values)
    return out


def special_price(item_id, get):
    # Match the website's valuation rules exactly: derived component/vestige
    # values override a direct quote when a special reconstruction exists.
    if item_id == 33634:
        return max(0, get(33639) - get(19547))
    if item_id in (13274, 13275, 13276):
        return get(13263) / 3
    if item_id == 29799:
        return max(0, get(29801) - get(19553))
    if item_id in (29790, 29792, 29794):
        return get(29796) / 3
    if item_id in (28319, 28321, 28323, 28325):
        return get(28338) / 4
    recipes = {
        28279: (28316, 28301), 28281: (28313, 28304),
        28283: (28310, 28298), 28285: (28307, 28295),
    }
    if item_id in recipes:
        finished, base = recipes[item_id]
        return max(0, get(finished) - get(base) - 500 * get(565) - 3 * get(28276))
    return get(item_id)


def value_snapshot(counts, price_getter, timestamp, source, price_timestamp=None):
    exact_by_player, priced_ids, unpriced_ids = {}, set(), set()
    for key in PLAYERS:
        total = 0.0
        for item_id, count in counts.get(key, {}).items():
            if count <= 0:
                continue
            price = special_price(item_id, price_getter)
            if price > 0:
                total += price * count
                priced_ids.add(item_id)
            else:
                unpriced_ids.add(item_id)
        exact_by_player[key] = total
    by_player = {key: round(value) for key, value in exact_by_player.items()}
    rounded_total = round(sum(exact_by_player.values()))
    delta = rounded_total - sum(by_player.values())
    if delta and by_player:
        anchor = max(by_player, key=lambda key: exact_by_player[key])
        by_player[anchor] += delta
    return {
        "timestamp": int(timestamp),
        "date": datetime.fromtimestamp(timestamp / 1000, timezone.utc).date().isoformat(),
        "total": rounded_total,
        "byPlayer": by_player,
        "pricedUnique": len(priced_ids),
        "unpricedUnique": len(unpriced_ids),
        "source": source,
        **({"priceTimestamp": int(price_timestamp)} if price_timestamp else {}),
    }


def git_snapshots():
    try:
        raw = subprocess.check_output(
            ["git", "-C", str(ROOT), "log", "--format=%H|%cI", "--", "docs/data/temple-clog.json"],
            text=True,
        )
    except Exception:
        return []
    per_day = {}
    for line in raw.splitlines():
        if "|" not in line:
            continue
        sha, iso = line.split("|", 1)
        try:
            ts = int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
        except ValueError:
            continue
        day = datetime.fromtimestamp(ts / 1000, timezone.utc).date().isoformat()
        # git log is newest first: keep the first (latest) saved state for each day.
        if day in per_day:
            continue
        try:
            text = subprocess.check_output(
                ["git", "-C", str(ROOT), "show", f"{sha}:docs/data/temple-clog.json"],
                text=True,
                stderr=subprocess.DEVNULL,
            )
            doc = json.loads(text)
        except Exception:
            continue
        per_day[day] = {"timestamp": ts, "counts": extract_counts(doc), "sha": sha}
    return sorted(per_day.values(), key=lambda row: row["timestamp"])


def fetch_series(item_id):
    query = urllib.parse.urlencode({"id": item_id, "timestep": "24h"})
    req = urllib.request.Request(f"{API}?{query}", headers={"Accept": "application/json", "User-Agent": UA})
    last_error = None
    payload = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                payload = json.load(response)
            break
        except Exception as exc:
            last_error = exc
            time.sleep(0.5 * (attempt + 1))
    # Keep the one-time backfill polite: there is no bulk historical endpoint.
    time.sleep(0.18)
    if payload is None:
        return item_id, [], str(last_error)
    rows = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        return item_id, [], "invalid response"
    out = []
    for row in rows:
        try:
            ts = int(float(row.get("timestamp")) * 1000)
        except (TypeError, ValueError):
            continue
        values = [
            float(value) for value in (row.get("avgHighPrice"), row.get("avgLowPrice"))
            if isinstance(value, (int, float)) and value > 0
        ]
        if values:
            out.append((ts, sum(values) / len(values)))
    out.sort()
    return item_id, out, None


def nearest_series_price(series, target):
    if not series:
        return 0
    best = min(series, key=lambda row: abs(row[0] - target))
    # A daily series point farther than two days is not a defensible price-at-time estimate.
    return best[1] if abs(best[0] - target) <= 2 * 86400000 else 0


def backfill_points():
    snapshots = git_snapshots()
    if not snapshots:
        return []
    current_prices = latest_price_map(read_json(PRICES))
    owned = set()
    for snap in snapshots:
        for counts in snap["counts"].values():
            owned.update(item_id for item_id, count in counts.items() if count > 0)
    candidates = {item_id for item_id in owned if item_id in current_prices or item_id in SPECIAL_DEPS}
    for item_id in list(candidates):
        candidates.update(SPECIAL_DEPS.get(item_id, ()))
    print(f"Backfilling {len(snapshots)} saved Collection Log dates using {len(candidates)} historical GE series.")

    series = {}
    failures = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(fetch_series, item_id) for item_id in sorted(candidates)]
        for index, future in enumerate(concurrent.futures.as_completed(futures), 1):
            item_id, rows, error = future.result()
            series[item_id] = rows
            failures += bool(error)
            if index % 75 == 0:
                print(f"Historical GE series: {index}/{len(futures)} ({failures} unavailable)")
            time.sleep(0.02)

    points = []
    for snap in snapshots:
        target = snap["timestamp"]
        cache = {}
        def get(item_id):
            if item_id not in cache:
                cache[item_id] = nearest_series_price(series.get(item_id, []), target)
            return cache[item_id]
        points.append(value_snapshot(
            snap["counts"], get, target,
            source="saved Collection Log snapshot + OSRS Wiki 24h historical series",
        ))
    return points


def current_point():
    temple = read_json(TEMPLE)
    prices = read_json(PRICES)
    price_map = latest_price_map(prices)
    ts = millis(temple.get("fetchedAt")) or int(time.time() * 1000)
    price_ts = millis(prices.get("fetchedAt"))
    return value_snapshot(
        extract_counts(temple),
        lambda item_id: price_map.get(item_id, 0),
        ts,
        source="saved Collection Log snapshot + saved OSRS Wiki latest prices",
        price_timestamp=price_ts,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backfill", action="store_true", help="Rebuild the retroactive repository history.")
    parser.add_argument("--backfill-if-needed", action="store_true", help="Backfill only until the first successful backfill exists.")
    args = parser.parse_args()

    old = read_json(OUT, {})
    need_backfill = args.backfill or (args.backfill_if_needed and not old.get("backfilled"))
    points = backfill_points() if need_backfill else list(old.get("points") or [])
    current = current_point()
    by_day = {row.get("date"): row for row in points if row.get("date")}
    by_day[current["date"]] = current
    points = sorted(by_day.values(), key=lambda row: row["timestamp"])
    backfilled = bool(need_backfill and len(points) > 1) or bool(old.get("backfilled"))

    payload = {
        "version": 1,
        "generatedAt": int(time.time() * 1000),
        "backfilled": backfilled,
        "earliestReliableDate": points[0]["date"] if points else None,
        "valuation": "Logged stack quantity × contemporaneous OSRS Wiki GE midpoint where available; untradeable/unpriced items count as 0 gp.",
        "points": points,
    }
    OUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Saved Collection Log value history: {len(points)} points; backfilled={backfilled}; earliest={payload['earliestReliableDate']}.")


if __name__ == "__main__":
    main()
