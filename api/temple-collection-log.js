'use strict';

const { LEGACY_ORIGIN: ALLOWED_ORIGIN, isAllowedOrigin, setOriginHeader } = require('../lib/site-origin');
const SNAPSHOT_URL = 'https://marnixs.github.io/fun/docs/data/temple-clog.json';
const TEMPLE_BASE = 'https://templeosrs.com/api/collection-log';
const TEMPLE_STATS = 'https://templeosrs.com/api/player_stats.php';
const CACHE_MS = 90_000;
const PLAYERS = {
  dikste: 'Dikste',
  'big dog aura': 'Big Dog Aura',
  lijpste: 'Lijpste',
  'poep aura': 'Poep Aura',
  lompste: 'Lompste',
};
const USER_AGENT = 'United-Gimps-Collection-Log/25.0 (github.com/MarnixS/fun)';

let memoryCache = null;
let memoryCachedAt = 0;
let inflight = null;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function mapWithConcurrency(entries, limit, worker) {
  const results = new Array(entries.length);
  let cursor = 0;
  async function consume() {
    while (cursor < entries.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(entries[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, entries.length) }, consume));
  return results;
}

function validLog(value) {
  if (!value || typeof value !== 'object' || value.error || value.errors) return false;
  const data = value.data ?? value;
  return Boolean(data && typeof data === 'object' && data.items && typeof data.items === 'object');
}

function normalizedMetricKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function extractBossKc(payload) {
  const data = payload?.data ?? payload;
  if (!data || typeof data !== 'object' || payload?.error || payload?.errors) return null;
  const wanted = {
    demonicgorilla: 'demonic_gorilla',
    demonicgorillas: 'demonic_gorilla',
    torturedgorilla: 'tortured_gorilla',
    torturedgorillas: 'tortured_gorilla',
  };
  const out = {};
  for (const [rawKey, rawValue] of Object.entries(data)) {
    const key = wanted[normalizedMetricKey(rawKey)];
    if (!key) continue;
    const value = Number(rawValue);
    if (Number.isFinite(value) && value >= 0) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

async function fetchJson(url, { attempts = 2, timeout = 20_000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      if (response.ok) return await response.json();
      const error = new Error(`HTTP ${response.status}`);
      error.status = response.status;
      lastError = error;
      if (response.status !== 429 && response.status < 500) throw error;
      const retryAfter = Number(response.headers.get('Retry-After')) || 0;
      await wait(Math.max(retryAfter * 1000, 500 * (attempt + 1)));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
      await wait(400 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

function recentRows(payload, player) {
  const data = payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload;
  const rows = Array.isArray(data) ? data : data && typeof data === 'object' ? Object.values(data) : [];
  return rows.map((row) => normalizeRecent(row, player)).filter(Boolean);
}

function normalizeRecent(row, player = '') {
  if (!row || typeof row !== 'object' || row.Code || row.code || row.error || row.errors) return null;
  const id = Number(row.id ?? row.item_id);
  const name = String(row.name ?? row.item_name ?? '').trim();
  const owner = String(row.player_name_with_capitalization || row.player || player).trim();
  const time = recentTime(row);
  if (!Number.isInteger(id) || id <= 0 || !name || !owner || !time) return null;
  return {
    ...row,
    id,
    name,
    player: owner,
    player_name_with_capitalization: owner,
    date_unix: Math.floor(time / 1000),
    date: new Date(time).toISOString().slice(0, 19).replace('T', ' '),
  };
}

function recentKey(row) {
  return [
    String(row.player_name_with_capitalization || row.player || '').toLowerCase(),
    String(row.id || row.item_id || ''),
    String(row.date_unix || row.date || ''),
  ].join('|');
}

function recentTime(row) {
  const unix = Number(row.date_unix);
  if (Number.isFinite(unix) && unix > 0) return unix > 1e12 ? unix : unix * 1000;
  const numeric = Number(row.date);
  if (Number.isFinite(numeric) && numeric > 0) return numeric > 1e12 ? numeric : numeric * 1000;
  const parsed = Number(new Date(row.date));
  return Number.isFinite(parsed) ? parsed : 0;
}

// Only used for all-category requests including missing items. Partial
// responses must never be treated as evidence that items disappeared.
function completeLog(log,player,prior) {
  if(!validLog(log))return false;
  const data=log.data??log, old=prior?.data??prior;
  const normalize=s=>String(s).trim().toLowerCase().replace(/_/g,' ');
  if(data.player&&normalize(data.player)!==normalize(player))return false;
  if(Number(old?.last_checked)>0&&!(Number(data.last_checked)>=Number(old.last_checked)))return false;
  const items=logItems(log);
  if(!items.size||[...items.values()].some(item=>!Number.isSafeInteger(item.count)))return false;
  const expected=data.total_collections_available??old?.total_collections_available;
  if(expected!=null&&items.size!==Number(expected))return false;
  const obtained=[...items.values()].filter(item=>item.count>0).length;
  return [data.total_collections_finished,data.total_collections_in_response]
    .every(total=>total==null||Number(total)===obtained);
}

function logItems(log) {
  if (!validLog(log)) return new Map();
  const data = log.data ?? log;
  const found = new Map();
  function walk(node) {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const id = Number(node.id ?? node.item_id);
    if (Number.isInteger(id) && id > 0) {
      const count = Math.max(0, Number(node.count ?? node.quantity ?? 0));
      const time = recentTime(node);
      const name = String(node.name ?? node.item_name ?? '').trim();
      const previous = found.get(id);
      // The same item can appear in several categories. Its newest date
      // and highest quantity need not come from the same category.
      found.set(id, { id, count: Math.max(previous?.count||0,count),
        time: Math.max(previous?.time||0,time), name: name||previous?.name||'' });
      return;
    }
    Object.values(node).forEach(walk);
  }
  walk(data.items);
  return found;
}


function augmentCatalogCategories(players, catalog, categories) {
  const clone = (value) => {
    try { return JSON.parse(JSON.stringify(value ?? {})); } catch { return {}; }
  };
  let outCatalog = clone(catalog);
  let items;
  if (outCatalog && typeof outCatalog === 'object' && !Array.isArray(outCatalog)
      && outCatalog.items && typeof outCatalog.items === 'object' && !Array.isArray(outCatalog.items)) {
    items = outCatalog.items;
  } else {
    items = {};
    if (Array.isArray(outCatalog)) {
      for (const row of outCatalog) {
        const id = Number(row?.id ?? row?.item_id);
        const name = String(row?.name ?? row?.item_name ?? '').trim();
        if (Number.isInteger(id) && id > 0 && name) items[id] = name;
      }
    } else if (outCatalog && typeof outCatalog === 'object') {
      for (const [key, value] of Object.entries(outCatalog)) {
        if (/^\d+$/.test(key) && typeof value === 'string') items[key] = value;
      }
    }
    outCatalog = { items };
  }

  const outCategories = clone(categories);
  const root = outCategories.data && typeof outCategories.data === 'object' && !Array.isArray(outCategories.data)
    ? outCategories.data : outCategories;
  const tabs = ['bosses', 'raids', 'clues', 'minigames', 'other'];
  for (const tab of tabs) if (!root[tab] || typeof root[tab] !== 'object' || Array.isArray(root[tab])) root[tab] = {};

  const existing = new Set(), locations = new Map();
  for (const tab of tabs) for (const [key, values] of Object.entries(root[tab])) {
    if (!Array.isArray(values)) continue;
    if (!locations.has(key)) locations.set(key, [tab, key]);
    for (const value of values) {
      const id = Number(value?.id ?? value?.item_id ?? value);
      if (Number.isInteger(id) && id > 0) existing.add(id);
    }
  }

  let inferredCatalogItems = 0, inferredCategoryLinks = 0;
  function walk(node, category = '') {
    if (Array.isArray(node)) { node.forEach((value) => walk(value, category)); return; }
    if (!node || typeof node !== 'object') return;
    const id = Number(node.id ?? node.item_id);
    if (Number.isInteger(id) && id > 0) {
      const name = String(node.name ?? node.item_name ?? '').trim();
      if (name && !Object.hasOwn(items, String(id))) { items[id] = name; inferredCatalogItems++; }
      if (!existing.has(id) && category) {
        const [tab, key] = locations.get(category) || ['other', category];
        if (!Array.isArray(root[tab][key])) root[tab][key] = [];
        root[tab][key].push(id);
        locations.set(category, [tab, key]);
        existing.add(id);
        inferredCategoryLinks++;
      }
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      const next = category || (/^\d+$/.test(key) ? '' : key);
      walk(value, next);
    }
  }
  for (const log of Object.values(players || {})) {
    const data = log?.data ?? log;
    walk(data?.items || {});
  }
  outCatalog.items = items;
  return {
    catalog: outCatalog,
    categories: outCategories,
    diagnostics: {
      catalogItems: Object.keys(items).length,
      categoryItems: existing.size,
      inferredCatalogItems,
      inferredCategoryLinks,
    },
  };
}

function derivedRecentRows(players, previous, freshRecent = [], detectedAt = Date.now()) {
  const rows = [];
  const cutoff = Number(previous?.fetchedAt) || 0;
  const keys = Object.keys(PLAYERS);
  const currentLogs = new Map(keys.filter((key) => validLog(players[key])).map((key) => [key, logItems(players[key])]));
  const previousLogs = new Map(keys.filter((key) => validLog(previous?.players?.[key])).map((key) => [key, logItems(previous.players[key])]));
  const completeGroup = currentLogs.size === keys.length && previousLogs.size === keys.length;
  const groupCount = (logs, id) => keys.reduce((total, key) => total + (logs.get(key)?.get(id)?.count || 0), 0);
  const freshByItem = new Map();
  for (const raw of freshRecent) {
    const row = normalizeRecent(raw);
    if (!row || recentTime(row) <= cutoff) continue;
    const key = `${String(row.player_name_with_capitalization || row.player || '').toLowerCase()}|${row.id}`;
    const old = freshByItem.get(key);
    if (!old || recentTime(row) > recentTime(old)) freshByItem.set(key, row);
  }
  for (const [key, player] of Object.entries(PLAYERS)) {
    const currentLog = players[key];
    const previousLog = previous?.players?.[key];
    if (!validLog(currentLog) || !validLog(previousLog)) continue;
    const current = currentLogs.get(key);
    const before = previousLogs.get(key);
    for (const item of current.values()) {
      const old = before.get(item.id);
      const previousCount = Math.max(0, Number(old?.count) || 0);
      const currentCount = Math.max(0, Number(item.count) || 0);
      const countDelta = currentCount - previousCount;
      if (countDelta <= 0 || !item.name) continue;

      const matchKey = `${player.toLowerCase()}|${item.id}`;
      const exactRecent = freshByItem.get(matchKey);
      const newerItemTime = item.time > Math.max(old?.time || 0, cutoff);
      const eventTime = exactRecent ? recentTime(exactRecent) : newerItemTime ? item.time : detectedAt;
      const row = normalizeRecent({
        ...(exactRecent || {}),
        id: item.id,
        name: item.name,
        date_unix: Math.floor(eventTime / 1000),
        player,
        source: exactRecent
          ? 'Temple recent item + Collection Log count change'
          : 'Collection Log count change',
        previous_count: previousCount,
        current_count: currentCount,
        count_delta: countDelta,
        // These are the all-member totals at the same saved refresh, not an
        // invented ordering when several members obtain the item together.
        ...(completeGroup ? {
          group_previous_count: groupCount(previousLogs, item.id),
          group_current_count: groupCount(currentLogs, item.id),
          group_count_scope: 'refresh',
        } : {}),
        repeat_drop: previousCount > 0,
        detected_from_count: !exactRecent && !newerItemTime,
        detected_at: detectedAt,
      }, player);
      if (row) rows.push(row);
    }
  }
  return rows;
}

async function buildDocument(previous) {
  if (!previous) {
  try {
    previous = await fetchJson(SNAPSHOT_URL, { attempts: 1, timeout: 10_000 });
  } catch {
    previous = {};
  }
  }

  const players = {};
  for (const key of Object.keys(PLAYERS)) {
    if (validLog(previous.players?.[key])) players[key] = previous.players[key];
  }

  const playerEntries = Object.entries(PLAYERS);
  const bossKc = Object.fromEntries(
    Object.entries(previous?.bossKc || {}).map(([key, value]) => [key, { ...(value || {}) }]),
  );
  const playerResults = await mapWithConcurrency(playerEntries, 2, async ([key, player], index) => {
    if (index % 2) await wait(225);
    const query = new URLSearchParams({
      player,
      categories: 'all',
      includenames: '1',
      includemissingitems: '1',
      onlyitems: '0',
      dateformat: 'unix',
    });
    let payload = null;
    try {
      payload = await fetchJson(`${TEMPLE_BASE}/player_collection_log.php?${query}`, {
        attempts: 1,
        timeout: 15_000,
      });
      if (!completeLog(payload,player,previous.players?.[key])) throw new Error('Incomplete or stale Collection Log response');
    } catch {
      return { key, ok: false, bossKc: null };
    }
    let playerBossKc = null;
    try {
      const statsQuery = new URLSearchParams({ player, bosses: '1' });
      playerBossKc = extractBossKc(await fetchJson(`${TEMPLE_STATS}?${statsQuery}`, {
        attempts: 1,
        timeout: 15_000,
      }));
    } catch {}
    return { key, payload, ok: true, bossKc: playerBossKc };
  });
  const freshPlayers = playerResults.filter((result) => result.ok).map((result) => result.key);
  const failedPlayers = playerResults.filter((result) => !result.ok).map((result) => result.key);
  playerResults.filter((result) => result.ok).forEach((result) => { players[result.key] = result.payload; });
  playerResults.forEach((result) => {
    if (result.bossKc) bossKc[result.key] = { ...(bossKc[result.key] || {}), ...result.bossKc };
  });
  const bossKcPlayers = playerResults.filter((result) => result.bossKc).map((result) => result.key);

  if (!freshPlayers.length) throw new Error('Temple returned no valid Collection Logs');

  let catalog = previous.catalog || previous.catalogue || [];
  let categories = previous.categories || {};
  // Always refresh these maps: game updates can add Collection Log entries
  // even when a previously saved catalog/categories document is still valid.
  const staticTasks = [
    ['catalog', `${TEMPLE_BASE}/items.php`],
    ['categories', `${TEMPLE_BASE}/categories.php`],
  ];
  const staticResults = await mapWithConcurrency(staticTasks, 2, async ([kind, url], index) => {
    if (index % 2) await wait(225);
    try {
      const payload = await fetchJson(url, { attempts: 1, timeout: 15_000 });
      return { kind, payload, ok: true };
    } catch {
      return { kind, ok: false };
    }
  });
  // Check the source maps before missing entries can be inferred from player
  // logs. A partially successful refresh must not advance the database time.
  const itemResponse = staticResults.find(result => result.kind === 'catalog')?.payload;
  const items = itemResponse?.data ?? itemResponse;
  const groups = staticResults.find(result => result.kind === 'categories')?.payload;
  const counts = augmentCatalogCategories({}, items,
    groups && typeof groups === 'object' && !Array.isArray(groups) ? groups : {}).diagnostics;
  if (counts.catalogItems) catalog = items;
  if (counts.categoryItems) categories = groups;
  const catalogSyncedAt = counts.catalogItems && counts.categoryItems
    ? Date.now() : previous.catalogSyncedAt || 0;

  const staticData = augmentCatalogCategories(players, catalog, categories);
  catalog = staticData.catalog;
  categories = staticData.categories;

  const mergedRecent = new Map();
  (Array.isArray(previous.recent) ? previous.recent : []).forEach((raw) => {
    const row = normalizeRecent(raw);
    if (row) mergedRecent.set(recentKey(row), row);
  });
  const recentEntries = playerEntries.filter(([key]) => validLog(players[key]));
  const recentResults = await mapWithConcurrency(recentEntries, 2, async ([key, player], index) => {
    if (index % 2) await wait(225);
    try {
      const query = new URLSearchParams({ player, count: '200' });
      const payload = await fetchJson(`${TEMPLE_BASE}/player_recent_items.php?${query}`, {
        attempts: 1,
        timeout: 15_000,
      });
      return { key, rows: recentRows(payload, player), ok: true };
    } catch {
      return { key, rows: [], ok: false };
    }
  });
  const recentPlayers = recentResults.filter((result) => result.ok).map((result) => result.key);
  const freshRecent = recentResults.flatMap((result) => result.rows);
  recentResults.forEach((result) => result.rows.forEach((row) => {
    const key = recentKey(row);
    mergedRecent.set(key, { ...mergedRecent.get(key), ...row });
  }));
  const detectedAt = Date.now();
  const derivedRecent = derivedRecentRows(players, previous, freshRecent, detectedAt);
  derivedRecent.forEach((row) => mergedRecent.set(recentKey(row), row));

  const validNames = new Set(
    Object.keys(PLAYERS).filter((key) => validLog(players[key])).map((key) => PLAYERS[key].toLowerCase()),
  );
  const recent = [...mergedRecent.values()]
    .filter((row) => validNames.has(String(row.player_name_with_capitalization || row.player || '').toLowerCase()))
    .sort((a, b) => recentTime(b) - recentTime(a));
  const fetchedAt = detectedAt;

  return {
    source: 'Collection Log via TempleOSRS manual site update',
    fetchedAt,
    catalogSyncedAt,
    players,
    bossKc,
    catalog,
    categories,
    recent,
    membersWithClog: Object.keys(PLAYERS).filter((key) => validLog(players[key])).length,
    groupSize: 5,
    refreshDiagnostics: {
      freshPlayers,
      failedPlayers,
      recentPlayers,
      bossKcPlayers,
      derivedRecentItems: derivedRecent.length,
      ...staticData.diagnostics,
      refreshedAt: fetchedAt,
    },
  };
}

async function getDocument(force = false) {
  if (!force && memoryCache && Date.now() - memoryCachedAt < CACHE_MS) return memoryCache;
  if (!inflight) {
    inflight = buildDocument()
      .then((document) => {
        memoryCache = document;
        memoryCachedAt = Date.now();
        return document;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

function setCommonHeaders(req, res) {
  setOriginHeader(req, res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Accept');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
}

function send(res, status, value) {
  res.statusCode = status;
  res.end(JSON.stringify(value));
}

module.exports = async function handler(req, res) {
  setCommonHeaders(req, res);
  const origin = req.headers?.origin;
  if (origin && !isAllowedOrigin(origin)) return send(res, 403, { error: 'Origin not allowed' });
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  if (req.query?.health === '1' || /(?:\?|&)health=1(?:&|$)/.test(req.url || '')) {
    res.setHeader('Cache-Control', 'no-store');
    return send(res, 200, { ok: true, service: 'united-gimps-temple-proxy' });
  }

  const force = req.query?.refresh === '1' || /(?:\?|&)refresh=1(?:&|$)/.test(req.url || '');
  res.setHeader('Cache-Control', force ? 'no-store' : 'public, max-age=0, s-maxage=90');
  try {
    const document = await getDocument(force);
    res.setHeader('X-Temple-Fresh-Players', String(document.refreshDiagnostics.freshPlayers.length));
    return send(res, 200, document);
  } catch (error) {
    return send(res, 502, { error: error?.message || 'Temple refresh failed' });
  }
};

module.exports._test = {
  ALLOWED_ORIGIN,
  PLAYERS,
  mapWithConcurrency,
  validLog,
  completeLog,
  extractBossKc,
  logItems,
  augmentCatalogCategories,
  normalizeRecent,
  derivedRecentRows,
  recentRows,
  resetCache() {
    memoryCache = null;
    memoryCachedAt = 0;
    inflight = null;
  },
};
module.exports.buildDocument = buildDocument;
