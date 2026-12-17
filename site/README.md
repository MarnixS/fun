# Static website sources

Edit page content in `site/pages/` and shared markup in `site/partials/`.
Run `python scripts/build_site.py` to generate public pages at the repository
root and compatibility copies in `docs/`. GitHub Pages serves the root HTML
files at extensionless URLs such as `ugimps.com/cumulative-xp`. Each public
page uses a `/docs/` base for shared assets and data, while feature links point
to clean root paths. `site/route-client.js` also cleans links rendered by scripts
and forwards old `/docs/` bookmarks on the public domain. Legacy docs remain
usable in offline previews. Query strings and functional tab fragments survive;
presentation-only summary fragments become scroll targets without appearing in
the URL. Canonical links and the root sitemap list the clean public URLs.
Run `python scripts/build_site.py --check` to check that generated pages match their sources. CI runs this check.

GitHub Pages continues to serve static HTML without a build server or client-side template fetches. Page-specific scripts remain in each page source; core dependencies share one partial. `nemesis-beta.html` is generated from `nemesis.html`, preserving both URLs, query strings and fragment links. `collection-log.html` is the released Collection Log Classic; `clog-beta.html` remains a compatibility alias and forwards to `/collection-log`.

`python scripts/build_favicon.py` exports square browser and touch icons from
the existing Group Ironman helmet (requires Pillow). The exported files are
committed; the normal site build does not require Pillow. Run
`node scripts/test_clean_routes.js` after changing routes or navigation.

After each functional change, run the relevant tests before proceeding. `node scripts/run_site_audit.js audit_cleanup_runtime.js` runs a browser-DOM audit with its own static server; the same runner supports the other `audit_*.js` scripts.

The daily workflow in `.github/workflows/collection-log-refresh.yml` runs at
12:00 Europe/Amsterdam. It saves Wiki GE prices, refreshes the Collection Log
item database and all five members, then updates value history and publishes a
single shared summary. The price-only workflow remains available on demand.
A failed source keeps its last successful data and timestamp. Scheduled runs
can start late. The two visible times in the shared disclosure show actual
syncs in each visitor's time zone.

The price cache rolls over at Amsterdam noon, including on 23- and 25-hour
days. Pages that use individual prices load the saved `docs/data/ge-prices.json`
snapshot from GitHub. Visitors never contact the Wiki API. The Overview reads
both timestamps from the lightweight site summary.

`scripts/build_site_summary.js` builds the same summary for GitHub Actions
and manual syncs through the Vercel proxy. Deploy changes to this builder
with the proxy too. The summary keeps current profiles, skill gains and
period anchors, plus changes to both Chambers completion counters for RNG.
Charts and records still read the complete snapshot history. Run
`node scripts/test_lightweight_data.js` to compare against the original data.

Time Records reads saved WOM snapshots through the shared store. Its pure model
finds the largest observed gain within rolling 1/7/30/90/180/365-day windows;
unknown metrics and counter corrections do not create gains. The page shows
endpoints and actual observed spans, because sparse history cannot establish
exact all-time records. Run `node scripts/test_xp_records.js` and
`node scripts/audit_xp_records.js` when changing this feature.

The Collection Log database time is `catalogSyncedAt` in the shared Temple
document and lightweight summary. Both the manual and scheduled refresh paths
advance it only after receiving usable item and category maps. A player refresh
can succeed independently. Browser imports leave the shared database time
untouched. Keep saved event counts when Temple returns an old drop without
counts, since Chronicle uses them to reconstruct historical totals.
