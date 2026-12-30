'use strict';

const assert = require('node:assert/strict');
const handler = require('../api/temple-collection-log');

function response(value, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] || null },
    json: async () => value,
  };
}

function mockResponse() {
  const headers = new Map();
  return {
    statusCode: 0,
    body: '',
    headers,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    end(body) { this.body = body || ''; },
  };
}

async function call({ origin = 'https://marnixs.github.io', method = 'GET', url = '/api/temple-collection-log' } = {}) {
  const res = mockResponse();
  await handler({ method, url, headers: origin ? { origin } : {}, query: {} }, res);
  return { ...res, json: res.body ? JSON.parse(res.body) : null };
}

async function run() {
  const {completeLog,logItems}=handler._test;
  const repeat={data:{player:'Lijpste',last_checked:20,total_collections_available:1,total_collections_finished:1,
    items:{boss:[{id:4151,count:23,date:1700000000}],slayer:[{id:4151,count:20,date:1700000200}]}}};
  assert(completeLog(repeat,'lijpste'));
  assert.equal(logItems(repeat).get(4151).count,23);
  assert(!completeLog(repeat,'dikste'));
  assert(!completeLog(repeat,'lijpste',{data:{last_checked:21}}));
  assert(!completeLog({data:{...repeat.data,items:{}}},'lijpste'));
  assert(!completeLog({data:{...repeat.data,total_collections_available:2}},'lijpste'));
  assert(!completeLog({data:{...repeat.data,total_collections_finished:0}},'lijpste'));
  const originalFetch = global.fetch;
  try {
    handler._test.resetCache();
    let calls = [], categoriesAvailable = true;
    global.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('temple-clog.json')) {
        return response({
          fetchedAt: 1_700_000_000_000,
          players: Object.fromEntries(Object.keys(handler._test.PLAYERS).map((key) => [key, {
            data: { items: { General: [{ id: 1, name: 'Existing item', count: 1, date: 1_699_000_000 }] } },
          }])),
          recent: [{ Code: 403, Message: 'No new items', player: 'Dikste' }],
        });
      }
      if (String(url).includes('player_collection_log.php')) {
        const player = new URL(url).searchParams.get('player');
        const items = [{ id: 1, name: 'Existing item', count: player === 'Big Dog Aura' ? 2 : 1, date: 1_699_000_000 }];
        if (player === 'Lijpste') items.push({ id: 2, name: 'Recovered full-log item', count: 1, date: 1_700_000_100 });
        return response({ data: { items: { General: items }, player } });
      }
      if (String(url).includes('player_stats.php')) {
        const player = new URL(url).searchParams.get('player');
        return response({ data: {
          Player: player,
          'Demonic Gorilla': player === 'Dikste' ? 912 : 0,
          'Tortured Gorillas': player === 'Big Dog Aura' ? 14 : 0,
        } });
      }
      if (String(url).includes('player_recent_items.php')) {
        const player = new URL(url).searchParams.get('player');
        if (player === 'Lijpste') return response({ Code: 403, Message: 'No items after initial sync' }, 403);
        return response({ data: [{ id: 1, name: 'Existing item', date_unix: 1_700_000_000, player }] });
      }
      if (String(url).includes('items.php')) return response({ data: { 1: 'Test item' } });
      if (String(url).includes('categories.php')) return response(categoriesAvailable ? { other: { General: [1] } } : {data: {}});
      throw new Error(`Unexpected URL: ${url}`);
    };

    const first = await call();
    assert.equal(first.statusCode, 200);
    assert.equal(first.headers.get('access-control-allow-origin'), 'https://marnixs.github.io');
    assert.equal(first.json.refreshDiagnostics.freshPlayers.length, 5);
    assert.equal(first.json.refreshDiagnostics.recentPlayers.length, 4);
    assert.equal(first.json.refreshDiagnostics.derivedRecentItems, 2);
    assert.equal(Object.keys(first.json.players).length, 5);
    assert.equal(first.json.recent.length, 6);
    assert(first.json.recent.some((row) => row.name === 'Recovered full-log item' && row.player === 'Lijpste'));
    const repeat = first.json.recent.find((row) => row.name === 'Existing item' && row.player === 'Big Dog Aura' && row.repeat_drop);
    assert(repeat, 'count increase with unchanged item timestamp should create a repeat-drop event');
    assert.equal(repeat.previous_count, 1);
    assert.equal(repeat.current_count, 2);
    assert.equal(repeat.count_delta, 1);
    assert.equal(repeat.group_previous_count, 5);
    assert.equal(repeat.group_current_count, 6);
    assert.equal(repeat.group_count_scope, 'refresh');
    assert.equal(repeat.detected_from_count, true);
    assert(!first.json.recent.some((row) => row.Code || !row.id || !row.name), 'error objects are never published as recent items');
    assert.equal(calls.filter((url) => url.includes('player_collection_log.php')).length, 5);
    assert.equal(calls.filter((url) => url.includes('player_stats.php')).length, 5);
    assert.equal(calls.filter((url) => url.includes('player_recent_items.php')).length, 5);
    assert.equal(first.json.bossKc.dikste.demonic_gorilla, 912);
    assert.equal(first.json.bossKc['big dog aura'].tortured_gorilla, 14);
    assert.equal(first.json.catalog.items['1'], 'Test item');
    assert.equal(first.json.catalog.items['2'], 'Recovered full-log item', 'a new item present in player logs repairs a stale Temple catalog');
    assert(first.json.categories.other.General.includes(2), 'a new player-log item is attached to its inferred category');
    assert.equal(first.json.refreshDiagnostics.catalogItems, 2);
    assert.equal(first.json.refreshDiagnostics.categoryItems, 2);
    assert.deepEqual(handler._test.extractBossKc({ data: { 'Demonic Gorillas': 321, 'Tortured Gorilla': 7 } }), {
      demonic_gorilla: 321,
      tortured_gorilla: 7,
    });

    const callCount = calls.length;
    const second = await call();
    assert.equal(second.statusCode, 200);
    assert.equal(calls.length, callCount, '90-second in-memory cache should shield Temple');

    const forced = await call({ url: '/api/temple-collection-log?refresh=1' });
    assert.equal(forced.statusCode, 200);
    assert(calls.length > callCount, 'an explicit button refresh must bypass the in-memory cache');
    assert.equal(forced.headers.get('cache-control'), 'no-store');

    assert(first.json.catalogSyncedAt > 0 && first.json.catalogSyncedAt <= first.json.fetchedAt);
    categoriesAvailable = false;
    const retained = await handler.buildDocument(first.json);
    assert(retained.fetchedAt > first.json.fetchedAt);
    assert.equal(retained.catalogSyncedAt, first.json.catalogSyncedAt, 'a new player snapshot is not a successful map sync');
    assert.deepEqual(retained.categories, first.json.categories, 'an unusable category response retains the saved categories');
    const retainedRepeat = retained.recent.find((row) => row.player === 'Big Dog Aura' && row.repeat_drop);
    assert.equal(retainedRepeat.group_previous_count, 5, 'a repeated raw Temple item cannot erase saved group totals');
    assert.equal(retainedRepeat.group_current_count, 6);

    const forbidden = await call({ origin: 'https://example.com' });
    assert.equal(forbidden.statusCode, 403);

    const health = await call({ url: '/api/temple-collection-log?health=1' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json.ok, true);

    console.log('Temple proxy tests passed');
  } finally {
    global.fetch = originalFetch;
    handler._test.resetCache();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
