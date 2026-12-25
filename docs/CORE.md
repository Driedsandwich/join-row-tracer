> Supplied core documentation, preserved as a baseline reference.
> The prototype now adds a visual UI. Historical timings and limitations below
> describe the supplied core delivery; see ../results/ for the recorded logs and ../README.md for known limitations.
> Shell commands are relative to the repository root.

Join Trace Core
===============

A local CSV join debugger for people who summarize surveys or activity logs. It explains why a join creates or drops rows, traces each result to its original records, and previews explicit repairs. This repository contains the reusable core and an intentionally plain test page. Product visual design is not included.

All explanations come from join arithmetic and fixed English templates. There are no model calls, API keys, remote inference, analytics, CDNs, or data upload endpoints. The browser reads selected files with `File.text()`. The local server only serves application files; it does not receive CSV contents. Once the modules have loaded, the test page can recompute with networking disabled. This was checked in Chromium; it is not a claim about untested future integrations.

Application installation uses npm only. From this `files/` directory:

```sh
npm install
npm run serve
```

Open `http://127.0.0.1:4173`, select `fixtures/equipment.csv` on the left and `fixtures/usage.csv` on the right, keep `code` and `Inner`, then click **Explain join**. The expected, tested outputs are **15** joined rows and **6** EQ-03 usage records. **Preview deduplication** reduces the output to **12** rows. The page can download the repaired left table. The core also exports the right and joined tables. Stop the server with Ctrl-C. No build step is required; the page is served over localhost rather than opened as `file://`.

Measured dependency versions are pinned in `package-lock.json`: Papa Parse 5.7.1 and Playwright 1.65.1. The validation machine used Node v26.13.0, Python 3.12.16 with pandas 2.3.3, and Chromium 156.0.8078.4 on Linux x64 / Intel(R) N100. Other runtime versions have not been verified. Python/pandas are independent comparison-test prerequisites, not application dependencies. An existing Python environment was used; no pip installation was performed.

The modules are separated by responsibility:

| File | Responsibility |
| --- | --- |
| `src/table.mjs` | Tables, original record numbers, key validation and typed tuple encoding |
| `src/join.mjs` | Group index, join arithmetic, inner/left output materialization and provenance |
| `src/explain.mjs` | Per-key counts, missing partners, relationships, aggregate inflation, formatting suspicions and English sentences |
| `src/normalize.mjs` | Explicit deterministic value transformations |
| `src/repair.mjs` | Pure repair previews with a change audit and before/after explanations |
| `src/csv.mjs` | Papa Parse adapter and CSV exports |
| `src/index.mjs` | Public ES module entry point |
| `cli.mjs` | JSON interface using the same parser and explanation engine |
| `web/`, `server.mjs` | Minimal browser harness; the server serves static application files only |

`join` indexes both inputs by typed key tuples and generates matching source-row pairs. A matching key with L left rows and R right rows produces L × R output rows. Inner joins produce no rows for missing partners. Left joins retain each unmatched left record once, with `right: null` and `rightRow: null`. Original left order and then original right order are preserved. Output values remain namespaced under `left` and `right`, so identically named columns cannot overwrite each other.

Keys may be one column, several columns, or paired left/right column lists. Strings and numbers are distinct: `"123"` does not equal `123`, and `"00123"` does not equal `"123"`. A tuple is JSON-encoded, avoiding delimiter collisions. Keys support strings, finite JavaScript numbers, and null. Null matches null, consistent with the tested pandas merge behavior; this is not SQL NULL behavior. Booleans and objects are rejected as keys. CSV import deliberately disables type inference, preserving zeros, spaces, case and empty strings. Blank CSV cells are empty strings, not null. Empty physical lines are skipped. Missing columns, duplicate/empty headers, inconsistent record widths and malformed quoting fail explicitly.

`sourceRow` is the 1-based logical data record number, excluding the header and skipped empty lines. A quoted multiline field is one record. These are not physical file-line numbers. For a normal CSV with one header line, source record 3 is spreadsheet line 4. Repairs preserve source numbers even after filtering. Re-importing an exported plain source table assigns new record numbers; the repair audit and joined export retain original provenance.

The public API is synchronous and independent of the DOM, Node filesystem APIs, and network services. For browser files, pass the result of `await file.text()` to `parseCSV`. Plain JavaScript arrays are accepted by the join/explanation/repair methods; use `table([], ['code'])` to specify an empty table's schema.

```js
import {
  table, parseCSV, join, explain, analyze, previewRepair, exportRepair
} from './src/index.mjs';

const left = parseCSV('code,name\nEQ-03,Projector\nEQ-03,Duplicate\n');
const right = parseCSV('code,uses\nEQ-03,1\nEQ-03,1\nEQ-03,1\n');
const options = {
  keys: 'code',                  // or ['code', 'term']
  how: 'inner',                  // or 'left'
  metrics: [{ side: 'right', operation: 'sum', column: 'uses' }]
};

const { result, explanation } = analyze(left, right, options);
// result.rows: { left, right, provenance: { leftRow, rightRow }, indicator }
// indicator is 'both' or 'left_only'; right-only records appear in explanations.
// explain(left, right, options) returns the explanation without allocating output rows.
// join(left, right, options) returns the materialized result without explanations.

const preview = previewRepair(left, right, {
  ...options,
  actions: [{ type: 'deduplicate', side: 'left', keep: 'first' }]
});
const csv = exportRepair(preview); // { left, right, joined }: CSV strings
```

Each explanation includes `counts` before/after the join, `groups` for the union of exact keys, `unmatched.left` and `unmatched.right`, and `suspicions`. Each group includes left/right/output counts, original row-number lists, the multiplication formula, and `oneToMany`, `manyToOne`, `manyToMany` flags. A one-to-many flag means one left record and several right records. `multiplication` marks matched keys with repetition on either side, rather than treating all repetition as an error. An unmatched left record is labeled as excluded or retained with a null right side according to the join mode.

Both sides have automatic count metrics. Optional `sum` metrics accept finite numbers or nonempty decimal/scientific numeric strings; invalid or blank values are rejected instead of silently counted as zero. Metrics report `before`, `after`, `factor`, `sourceRows`, and a fixed English `sentence`. Right-side contributions repeat once per matching left row; left-side contributions repeat once per matching right row, or once for unmatched left records in a left join. Zero original totals produce `factor: null` and an explicit undefined-ratio sentence. Floating point sums use JavaScript Number precision.

This sentence is copied from the executed sample output:

```text
Key ["EQ-03"]: right sum of "uses" changes from 3 to 6 (2x the original); source right rows [7, 8, 9], opposite rows [3, 4].
```

Formatting suspicions compare unmatched exact keys with possible partners, including partners that already match some other exact key. The canonical candidate index applies number-to-string conversion, trimming, lowercase conversion, and removal of leading zeros from digit-only strings. Reasons are labeled `type`, `whitespace`, `case`, or `leading-zeros`; combined differences are supported. Canonical collisions are only suggestions. They never alter the join or establish that two records refer to the same thing. The default report limit is 200 candidate key pairs, with `truncated: true` if more exist; use `maxSuspicions` to change it. `caseFold` is JavaScript `toLowerCase()`, not full Unicode case folding or locale-aware identity resolution.

Repairs are explicit, ordered actions. None mutates the original tables. Each preview returns `before`, `after.explanation`, `after.result`, `after.tables`, `impact`, and an `audit` containing removed original row numbers or changed cell values. Normalization or a new key can increase the join size; the preview reports the computed result and does not promise that every repair reduces it.

```js
// Choose the retained record. Singletons remain; choose exactly one original
// source row for every duplicate key when supplying an array.
{ type: 'deduplicate', side: 'left', keep: 'last' }
{ type: 'deduplicate', side: 'left', keep: [4] }
// The selection above is valid for the provided equipment fixture.

// Add a discriminating column, or map differently named columns.
{ type: 'keys', keys: ['code', 'term'] }
{ type: 'keys', keys: { left: ['code'], right: ['equipment_code'] } }

// Explicit rule order; conversion to strings is needed for mixed typed inputs.
{ type: 'normalize', side: 'both',
  rules: ['stringify', 'trim', 'caseFold', 'stripLeadingZeros'] }
```

Pass these objects inside `actions: [...]` to `previewRepair`. Normalization/deduplication use the currently selected join columns unless `columns` is supplied. `side` can be `left`, `right`, or `both`. Deduplication by a key deliberately discards other cell differences in removed rows; inspect the audit and choose a keeper based on the data's meaning. `exportRepair` produces corrected left/right CSVs and a namespaced joined CSV containing `__left_row`, `__right_row`, and `__indicator`. It preserves cell text by default. For spreadsheet viewing, an optional `{ escapeFormulae: true }` export setting prefixes potentially executable formula cells; that setting intentionally changes the exported cell text. CSV cannot preserve JavaScript type information or distinguish null from an empty cell.

The CLI's requested interface is:

```sh
node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --how inner --json
```

It writes the explanation as JSON to stdout and exits 0 on success. Errors are JSON on stderr and exit 1. Omit `--how` for an inner join. Composite keys accept `--key code,term` or repeated `--key` options. An additional optional `--sum right:uses` selects an explicit sum metric; repeat it for multiple sums. Key columns containing literal commas and differently named left/right keys should use the module API. CLI JSON may contain original input values; this local process does not transmit them. Any external caller that forwards the output controls that subsequent transfer.

All fixtures are fictional. `equipment.csv` has six records and repeats EQ-03 twice. `usage.csv` has twelve records, with counts EQ-01: 2, EQ-02: 4, EQ-03: 3, EQ-04: 2, EQ-05: 1. The executed sample confirmed the following arithmetic:

| Key | Equipment rows | Usage rows | Joined rows |
| --- | ---: | ---: | ---: |
| EQ-01 | 1 | 2 | 2 |
| EQ-02 | 1 | 4 | 4 |
| EQ-03 | 2 | 3 | 6 |
| EQ-04 | 1 | 2 | 2 |
| EQ-05 | 1 | 1 | 1 |
| Total | 6 | 12 | 15 |

The `leading-zero-left.csv` / `leading-zero-right.csv` pair contains `00123` versus `123` and `00456` versus `456`. Exact matching yields zero records; explicit leading-zero normalization yields two. These are different keys until the repair is requested.

The following commands were actually run from `files/`. Logs and machine-readable outputs are committed as result artifacts, not estimates. Commands shown without a `tee` suffix had their terminal output captured in the corresponding log; the complete capture forms follow the table. All reported timings are individual runs, not averages or performance guarantees.

| Executed command | Final status and observed output | Evidence |
| --- | --- | --- |
| `npm test` | Passed 13/13 tests, 0 failed; 207.514049 ms for the final suite | `results/unit.log` |
| `node test/sample.mjs` | Passed: inputs 6/12, output 15, EQ-03 sum 3 → 6 (2×); deduplication 15 → 12 and EQ-03 → 3; zero example 0 → 2 | `results/sample.log`, `results/sample.json` |
| `node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --how inner --json` | Passed: output 15; EQ-03 2 × 3 = 6; right count factor 2 | `results/cli.json`, `results/cli-summary.log` |
| `node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --how inner --sum right:uses --json` | Passed: EQ-03 sum before 3, after 6, factor 2 | `results/cli-with-sum.json` |
| `PYTHON=/path/to/python-with-pandas npm run test:oracle` | Passed: 64 table pairs × 2 modes = 128 comparisons; row counts 128/128, provenance plus indicators 128/128, groupby counts/source rows 128/128, unmatched records 128/128; 2,074 case/mode/key groups compared | `results/oracle.log`, `results/oracle-summary.json` |
| `npm run bench` | Passed: 10,000 × 10,000 inputs, 40,000 output rows; join 0.031639249 s, explanation 0.046217786 s, total 0.077857035 s; heap delta 19.930 MiB, RSS delta 31.453 MiB, process peak RSS 100.078125 MiB | `results/benchmark.log`, `results/benchmark.json` |
| `CHROMIUM_PATH=/path/to/chromium npm run test:browser` | Passed: 15 / 6 verified in 0.248802292 s from navigation; 0.080191353 s from click; repaired join 12, downloaded left records 5, offline recomputation passed, external requests 0, upload requests 0, page errors 0 | `results/browser.log`, `results/browser.json` |

Capture commands used for the final test logs:

```sh
set -o pipefail
npm test 2>&1 | tee results/unit.log
node test/sample.mjs 2>&1 | tee results/sample.log
node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --how inner --json > results/cli.json
node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --how inner --sum right:uses --json > results/cli-with-sum.json
PYTHON=/path/to/python-with-pandas npm run test:oracle 2>&1 | tee results/oracle.log
npm run bench 2>&1 | tee results/benchmark.log
CHROMIUM_PATH=/path/to/chromium npm run test:browser 2>&1 | tee results/browser.log
```

`test/oracle.mjs` fixes the random seed at **1971122**, generates 60 random input pairs and adds four targeted edge-case pairs. Random keys include duplicate values, nulls, unmatched values, empty strings, numeric/string type differences, leading zeros, case and spaces; every third random case uses composite keys. Empty tables and tuple delimiter collisions are also covered. `results/oracle-cases.json` contains the exact inputs. The Python oracle uses native `pandas.merge(..., indicator=True)` on object-typed original key columns, preserving numbers versus strings. It does not import or reproduce the JavaScript key encoder. It independently runs `groupby(..., dropna=False, sort=False)` on both inputs and on the actual merged output. The comparison checks row counts, the complete multiset of original left/right row numbers plus indicators, per-key left/right/output counts, and unmatched row numbers. Python's complete reference output is in `results/oracle-reference.json`.

The benchmark has 2,500 matching keys with four records per side per key, producing 40,000 output rows. It is not a worst-case cross product. Input construction and explicit GC precede the timer. Join and explanation timings each include their own index construction; explanation time excludes CSV parsing and JSON serialization. Both results remain live when memory is read. Baseline heap/RSS: **7.753 / 68.625 MiB**. After join: **16.282 / 80.453 MiB**. After explanation: **27.682 / 100.078 MiB**. Heap and RSS differences are snapshots, not precise per-operation allocation or peak measurements. `process.resourceUsage().maxRSS` is a process-lifetime high-water mark. These measurements are from Node, not the browser.

The browser test starts a localhost server on a free port and launches headless Chromium through Playwright. Timing begins immediately before navigation and ends after both visible results are verified. It includes page/module loading, selection of the two fixture files, the click, and verification; browser process launch is excluded. The click-only timing is also logged. It then checks repair preview, a real CSV download, and recomputation after setting the browser context offline. Network interception rejects external origins and records requests. The recorded requests were only GETs for local application files. The development server's CSP sets `connect-src 'none'`; the application contains no fetch, XHR, WebSocket, model, telemetry, or upload code. The test page uses `textContent` for data-derived output.

Failures and environment limitations encountered during this run are not hidden:

- `rg` was unavailable in the shell (`exit 127`); file discovery used standard filesystem tools instead.
- `python3 -c 'import pandas; print(pandas.__version__)'` failed with `ModuleNotFoundError: No module named 'pandas'`. The default system interpreter therefore could not run the requested reference. The existing `/path/to/python-with-pandas` successfully reported pandas 2.3.3 and ran all comparisons. On another machine, set `PYTHON` to an existing interpreter with pandas. The script fails explicitly if this prerequisite is absent.
- The first `npm test` run passed 12/13 and failed one assertion because a removed negative sum produced JavaScript `-0`. The aggregate output and ratio now canonicalize zero, and the final suite passed 13/13. The earlier run's observed summary is recorded in `results/initial-observations.md`.
- A final parser probe showed `quotedEmptyRows: 0` for a one-column CSV containing a quoted empty record. Papa Parse's `skipEmptyLines` option also skipped that meaningful record. The adapter now examines each parsed record's raw span to skip only physically empty lines. Exports quote cells to preserve empty records, including when null is serialized as empty text. Regression assertions verify that quoted empty records survive import and export.
- Chromium was already available at the recorded executable path, so no browser installation command was needed or tested. On another machine, `npm run test:browser` uses Playwright's default browser installation unless `CHROMIUM_PATH` is set. `npm exec -- playwright install chromium` is a setup option, not a command verified during this task.

The sample script also writes actual corrected CSV artifacts: `results/equipment-repaired.csv`, `results/usage-repaired.csv`, `results/joined-repaired.csv`, and the selected-record audit `results/repair-audit.json`.

Limits relevant to a later product screen:

- Joins are in-memory and output-sensitive. The default materialization limit is 1,000,000 rows, checked before output allocation; `maxOutputRows` changes it. `explain` can compute counts without allocating the join, but still holds inputs, group indexes, source-row lists and report strings in memory. A highly duplicated key can cause a very large cross product even with modest inputs. The benchmark only covers the stated distribution.
- CSV parsing and core operations are synchronous. The minimal page runs them on the main thread and may pause on large files. Streaming, a worker, cancellation, pagination and large-output export are not implemented. Browser performance for 10,000 × 10,000 inputs was not measured.
- No fuzzy matching, spelling correction, entity resolution, date interpretation, locale-sensitive case handling, identifier inference, or automatic repair is implemented. Leading-zero removal can merge genuinely distinct identifiers. Whitespace and case differences may also be meaningful.
- UTF-8 text is expected by the CLI and test page. Alternate encoding detection is not implemented. Numeric sums use finite JavaScript Number arithmetic; arbitrary-precision financial arithmetic is not implemented. CSV text preserves large identifier digits, but converting an already rounded JavaScript number cannot recover lost digits.
- Only inner and left joins are supported. Null/empty handling and strict types are deliberate, documented semantics; there is no claim of matching every pandas dtype or SQL join policy.
- No finished visual interface or usability study is included. The core exposes all repair operations; the plain test page only surfaces file selection, keys, join mode, explanation JSON, and first/last left deduplication with download.
- Competition eligibility, judging criteria, submission requirements and Devpost details are **unverified**. No competition page, Devpost page, web search or external application was consulted.

The core is ready for a separate screen to call `analyze` and `previewRepair` and render source-row links, candidate repairs and exports. The delivered test page demonstrates that the full local sample workflow works; competition-specific readiness remains unverified.
