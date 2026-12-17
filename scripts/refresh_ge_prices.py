"""Save one Wiki price snapshot for all visitors, once per Amsterdam noon."""
import json
import math
import time
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / 'docs/data/ge-prices.json'
AMSTERDAM = ZoneInfo('Europe/Amsterdam')
SOURCE_URL = 'https://prices.runescape.wiki/api/v1/osrs/latest'
USER_AGENT = 'United Gimps shared price snapshot (https://ugimps.com/; https://github.com/MarnixS/fun)'


def price_day(timestamp):
    """The same price day runs from one local noon to the next, even at DST changes."""
    return (datetime.fromtimestamp(timestamp, AMSTERDAM) - timedelta(hours=12)).date()


def save(path, snapshot):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(snapshot, separators=(',', ':')) + '\n')
    temporary.replace(path)


def refresh(path=SNAPSHOT, now=None, opener=urllib.request.urlopen):
    now = time.time() if now is None else now
    if path.exists():
        saved = json.loads(path.read_text())
        checked = max(saved.get('fetchedAt', 0), saved.get('attemptedAt', 0)) / 1000
        if checked > 0 and price_day(checked) >= price_day(now):
            if saved.get('refreshIntervalHours') != 24:
                saved['refreshIntervalHours'] = 24
                save(path, saved)
            print('Prices have already been checked since the last Amsterdam noon.')
            return False
        # Record the attempt before contacting the Wiki. A failed request keeps
        # the previous prices and successful sync time.
        saved['attemptedAt'] = int(now * 1000)
        save(path, saved)

    request = urllib.request.Request(SOURCE_URL, headers={
        'User-Agent': USER_AGENT,
        'Accept': 'application/json',
    })
    with opener(request, timeout=30) as response:
        data = json.load(response).get('data')
    if not isinstance(data, dict) or not data:
        raise ValueError('Wiki returned no price data; keeping the previous snapshot.')
    if not any(isinstance(item, dict) and any(
        isinstance(item.get(side), (int, float))
        and math.isfinite(item[side]) and item[side] > 0
        for side in ('high', 'low')
    ) for item in data.values()):
        raise ValueError('Wiki returned no priced items; keeping the previous snapshot.')

    snapshot = {
        'version': 1,
        'fetchedAt': int(now * 1000),
        'attemptedAt': int(now * 1000),
        'refreshIntervalHours': 24,
        'source': SOURCE_URL,
        'data': data,
    }
    save(path, snapshot)
    print(f'Saved Wiki prices for {len(data)} items. Next refresh is scheduled for noon in Amsterdam.')
    return True


if __name__ == '__main__':
    refresh()
