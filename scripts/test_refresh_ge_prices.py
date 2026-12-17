import io
import json
import tempfile
import unittest
from pathlib import Path
from datetime import datetime
from refresh_ge_prices import price_day, refresh


class PriceRefreshTests(unittest.TestCase):
    def test_amsterdam_noon_changes_with_dst(self):
        for start, end in [('2026-03-28T11:00Z', '2026-03-29T10:00Z'),
                           ('2026-10-24T10:00Z', '2026-10-25T11:00Z')]:
            old, new = (datetime.fromisoformat(t.replace('Z', '+00:00')).timestamp() for t in (start, end))
            self.assertEqual(price_day(old), price_day(new - 1))
            self.assertNotEqual(price_day(old), price_day(new))

    def test_shared_refresh_interval_and_failures(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'prices.json'
            noon = datetime.fromisoformat('2026-12-17T11:00:00+00:00').timestamp()
            day = 86400
            calls = []
            data = {'13263': {'high': 30000000, 'highTime': 900}}

            def wiki(request, timeout):
                calls.append(request)
                self.assertIn('United Gimps', request.get_header('User-agent'))
                return io.BytesIO(json.dumps({'data': data}).encode())

            self.assertTrue(refresh(path, now=noon + 1600, opener=wiki))
            before = json.loads(path.read_text())
            self.assertFalse(refresh(path, now=noon + day - 1, opener=wiki))
            self.assertEqual(len(calls), 1)
            self.assertTrue(refresh(path, now=noon + day, opener=wiki))
            self.assertEqual(len(calls), 2)
            self.assertEqual(json.loads(path.read_text())['data'], data)
            failed_at = noon + 2 * day

            def broken(request, timeout):
                calls.append(request)
                raise OSError('Wiki unavailable')

            with self.assertRaises(OSError):
                refresh(path, now=failed_at, opener=broken)
            after = json.loads(path.read_text())
            self.assertEqual(after['data'], before['data'])
            self.assertEqual(after['fetchedAt'], (noon + day) * 1000)
            self.assertFalse(refresh(path, now=failed_at + 3600, opener=broken))
            self.assertEqual(len(calls), 3, 'failed attempts preserve prices until the next Amsterdam noon')

            def invalid(request, timeout):
                return io.BytesIO(b'{"data": {}}')

            with self.assertRaises(ValueError):
                refresh(path, now=failed_at + day, opener=invalid)
            self.assertEqual(json.loads(path.read_text())['data'], data)


if __name__ == '__main__':
    unittest.main()
