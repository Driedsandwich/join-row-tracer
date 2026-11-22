# Join Microscope

A local tool for finding out why joining two CSVs adds or loses rows.
Load files, choose their key columns, join, then press the large result to
follow a key back to its source records and every matching pair.

## Open the prototype

From this directory, run either command. No build or package installation is
needed to open the app: the parser and fonts are included.

```sh
npm run serve
# Open http://127.0.0.1:4173
```

Or use Python's static server:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# Open http://127.0.0.1:8000
```

Stop with Ctrl-C. Serve this directory as the site root. Opening `index.html`
as a `file://` URL is not supported because the app uses ES modules.

## Try it

1. Press **Try the sample — Load both CSVs & join**.
2. The actual fixtures produce **12 rows → 15 rows**, with **+3 extra rows**.
3. Press that strip or **EQ-03: +3 rows** to open the cause tree.
4. EQ-03 has **2 equipment records × 3 usage records = 6 joined rows**.
   Press **E3**, **E4**, or a pair such as **E4/U8** to read the original cells.
5. Review the duplicate. Keep the first or last equipment record, then press
   **Remove duplicate equipment keys**. Keeping the first removes **E4**;
   the join becomes **12 rows**, with three EQ-03 matches.
6. Press **Export fixed CSV** to download `joined-fixed.csv`. This contains
   the joined table and original source record references. **Undo repair**
   restores the previous input/key choice.

For your files, browse or drop a CSV into each labeled field. Choose a key
column on each side. Keys can have different column names. Press **Join CSVs**.
The comparison baseline is always the number of **usage/right** records;
extra matches and missing usage rows are also reported separately so they
cannot cancel each other silently.

Matching is exact. The tree highlights possible leading-zero, whitespace and
case differences without changing values. Inspect the candidate rows, change
the key, or correct your source CSV and load it again. Choose **All equipment
rows** to retain unmatched equipment records with empty usage cells.

All controls work with Tab and Shift+Tab; use Enter/Space for buttons and
arrow keys for selects. The result receives focus after a join. Pressing a
pair moves focus to its source records; **Close records** returns to that pair.
A visible outline marks focus. Result and error updates have live regions.

## Data and fonts stay local

CSV contents are read into browser memory, not sent to the server. There is
no account, payment, telemetry, CDN, remote font, model call or upload endpoint.
The app works offline after its local modules have loaded. This is not an
installed offline/PWA experience: a fresh reload still needs the local server.

Papa Parse 5.7.1 is vendored under `web/vendor/` with its MIT license.
DejaVu Sans (regular/bold) and DejaVu Sans Mono are self-hosted under
`web/fonts/` with their Bitstream Vera license and notices. See
[THIRD_PARTY.md](THIRD_PARTY.md). Export preserves CSV cell text; no automatic
normalization or formula escaping is applied.

## Checks and evidence

This delivery includes the pinned local test dependencies. If re-creating a
checkout without `node_modules`, install the versions in `package-lock.json`
using your own available package cache or setup process. No dependency was
fetched from the network during this implementation.

```sh
npm test
npm run test:sample
PYTHON=/path/to/python-with-pandas npm run test:oracle
npm run bench
CHROMIUM_PATH=/path/to/chromium npm run test:browser
CHROMIUM_PATH=/path/to/chromium npm run test:ui
```

`CHROMIUM_PATH` can be omitted when Playwright's matching browser is installed.
`PYTHON` defaults to `python3`; pandas is needed only for the comparison test.
Neither Python/pandas nor Playwright is an application runtime dependency.

The original 13 unit/CLI tests are unchanged. The original browser assertions
are retained against the preserved core harness at `/web/core.html`.
The new UI suite checks the product UI, including keyboard-only sample flows
at 1440×900 and 390×844, actual CSV downloads, lost rows, formatting suspicions,
key changes, undo, drag/drop, unsafe-looking text, pagination and large counts.

[VALIDATION.md](VALIDATION.md) records commands, exact outcomes and limits.
[Screen index](files/screens/README.md) lists the screenshots.
[DESIGN.md](DESIGN.md) and [FLOW.md](FLOW.md) were written before UI code.
[CHANGELOG.md](CHANGELOG.md) lists changed files and differences from the images.

## Structure and current scope

| Path | Responsibility |
| --- | --- |
| `index.html`, `web/index.html` | Product UI and accessible controls; identical entry documents |
| `web/style.css` | Responsive layout, self-hosted fonts and focus styles |
| `web/main.mjs` | Browser state, file reading, tree, record and pair views, repair and export |
| `web/sample.mjs` | Bundled text of the supplied CSV fixtures; tested byte-for-byte |
| `src/` | Supplied core, unchanged |
| `server.mjs` | Static localhost server with restrictive CSP |
| `web/core.html`, `web/core-main.mjs` | Preserved original browser harness |
| `test/ui.mjs` | New headless Chromium UI checks and screenshots |
| `docs/CORE.md` | Supplied API and core behavior reference; historical validation is labeled |

The screen supports one key column per file. Composite keys and normalization
remain core APIs; they are not UI controls. Repair removes duplicate equipment
keys (first or last), across the whole equipment file. The preview lists the
original record IDs and output count before you apply it. It does not decide
which record is semantically correct.

Browser limits: 5 MB and 20,000 records per input; at most 100,000 output rows.
Work is synchronous on the main thread; no worker, progress cancellation or
streaming is implemented. Source records and larger matching-pair sets are
paged. Candidate formatting details show the first 30 records per side;
choose the candidate key in the tree to inspect the rest. The core reports
at most 200 formatting candidate pairs and the UI labels truncation.

UTF-8 CSV is expected. Repairs change the browser's working result, never the
original files. Current results are not persisted across reloads.
Screen-reader announcements and reduced motion are implemented and inspected;
a real screen-reader user study, Safari and Firefox are unverified.
Competition and Devpost details are unverified; those pages were not visited.
