# Publication polish report

## Clean Chromium under a static subpath

Python 3.14.4 served the repository from its parent directory using `python3 -u -m http.server 0 --bind 127.0.0.1`. The app ran under `/work/`, the repository folder. Chromium Headless Shell 156.0.8078.4 used a fresh browser context at 1440 × 900 for each run. The measurements below are from the repeat run with no `node_modules` at the repository root. The test driver and its dependencies ran from a temporary directory.

| Input | Navigation to visible 12 → 15 result | Sample activation to visible result | HTTP requests | Console errors | Uncaught page errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mouse | 451 ms | 39 ms | 16 | 0 | 0 |
| Keyboard only | 373 ms | 34 ms | 16 | 0 | 0 |
| Legacy `/work/web/` entry | — | — | 16 | 0 | 0 |

Each timing is from a single run. Browser performance marks verified the visible count on the second animation frame after sample activation, allowing a frame to paint first. Navigation timing includes loading and the automated actions leading up to sample activation. Both intervals exclude browser startup.

Both main flows opened **EQ-03: +3 rows**, verified **2 × 3 = 6 joined rows**, and opened **E4/U8** to read **Projector duplicate** and **Workshop B**. Keeping the first equipment record removed **E4** and returned the result to **12 rows**. The downloaded `joined-fixed.csv` contained 12 data rows and 3 EQ-03 rows, with source record columns and no reference to E4. The keyboard run used Tab and Enter for every interaction. The separate product UI suite also passed the keyboard flow at 390 × 844.

The browser request records matched the Python access log. Each cell below gives the status of the one GET to that path in the indicated run. A dash indicates that the run made no request to that path. There were no failed, external, or upload requests, and no HTTP 404 or 413 responses. Export used a browser-generated Blob.

| GET path | Mouse | Keyboard only | Legacy entry |
| --- | ---: | ---: | ---: |
| `/work/` | 200 | 200 | 200 |
| `/work/src/csv.mjs` | 200 | 200 | 200 |
| `/work/src/explain.mjs` | 200 | 200 | 200 |
| `/work/src/index.mjs` | 200 | 200 | 200 |
| `/work/src/join.mjs` | 200 | 200 | 200 |
| `/work/src/normalize.mjs` | 200 | 200 | 200 |
| `/work/src/repair.mjs` | 200 | 200 | 200 |
| `/work/src/table.mjs` | 200 | 200 | 200 |
| `/work/web/` | — | — | 200 |
| `/work/web/fonts/DejaVuSans-Bold.ttf` | 200 | 200 | 200 |
| `/work/web/fonts/DejaVuSans.ttf` | 200 | 200 | 200 |
| `/work/web/fonts/DejaVuSansMono.ttf` | 200 | 200 | — |
| `/work/web/main.mjs` | 200 | 200 | 200 |
| `/work/web/papa-shim.mjs` | 200 | 200 | 200 |
| `/work/web/sample.mjs` | 200 | 200 | 200 |
| `/work/web/style.css` | 200 | 200 | 200 |
| `/work/web/vendor/papaparse.min.js` | 200 | 200 | 200 |

## Test commands

Node.js v26.13.0 ran the CLI and test scripts. The browser commands used `CHROMIUM_PATH` with the local headless shell. The oracle used `PYTHON` with Python 3.12.16 and pandas 2.3.3.

| Command | Passed |
| --- | --- |
| `npm test` | 14 tests, including the 13 existing unit and CLI tests |
| `npm run test:sample` | 5 assertions for the sample, repair, and leading zeros |
| `npm run test:oracle` | 128 comparisons with pandas |
| `npm run test:browser` | 1 core-harness flow, including offline recomputation |
| `npm run test:ui` | 22 checks, including visible reasons and their computed descriptions in Chromium’s accessibility tree |
| `npm run test:static` | 3 checks for the mouse flow, keyboard-only flow, and legacy entry |
| `npm run bench` | 1 benchmark scenario with 4 assertions |
| README JSON example | 1 byte-for-byte comparison with CLI stdout |

## Changes by file

| File | Change |
| --- | --- |
| `.nojekyll` | Added the empty static hosting marker. |
| `index.html` | Added adjacent descriptions for unavailable key and join controls, wired inspection and repair descriptions, and made the heading the browser’s name source. |
| `web/index.html` | Converted the legacy entry to a relative redirect with a fallback link. |
| `web/main.mjs` | Derived the tab title from the heading. Updated descriptions as CSVs load, keys change, results appear, and record or pair pages reach either end. |
| `web/style.css` | Aligned the new reasons with their controls, using the existing colors and type. |
| `web/core.html` | Added visible descriptions to the core harness controls and used an inline favicon to avoid a site-root favicon request. |
| `web/core-main.mjs` | Kept the core harness descriptions in sync with each button’s state. |
| `cli.mjs` | Added a JSON stdin invocation alongside the existing file-based CLI. |
| `package.json` | Updated the package name and registered the static browser test. |
| `package-lock.json` | Matched both root package name entries to the manifest. |
| `server.mjs` | Made the optional Node helper’s startup message generic. |
| `DESIGN.md` | Made the design note heading generic. |
| `README.md` | Documented the static site, sample, local launch, tests, privacy, limits, and the verified CLI example. |
| `THIRD_PARTY.md` | Recorded bundled assets, installed dependencies, versions, licenses, and license paths. |
| `test/core.test.mjs` | Covered JSON stdin success, malformed JSON, and missing input fields. |
| `test/browser.mjs` | Checked the core harness’s visible descriptions and state transitions. |
| `test/ui.mjs` | Checked missing files and keys, empty results, page boundaries, and accessible descriptions. |
| `test/static.mjs` | Added Python subpath verification with fresh Chromium sessions, request and error checks, timings, and CSV download assertions. |
| `files/NAME_PLACES.txt` | Listed the product name, derived title, package slug, and historical package-name references by line. |
| `files/REPORT_POLISH.md` | Recorded verification and file changes. |
| `files/polish.diff` | Captured the full delivery diff, including new files. The patch excludes its own generated contents. |

## Remaining verification

The public deployment and the final live demo URL are pending. Chromium exposed the disabled-control reasons as accessible descriptions. Spoken output from a screen reader, Firefox, and Safari remain unverified. The supplied copy omits `web/fonts/LICENSE.txt`. The credits point to the existing file in the full repository as requested.
