# Delivered changes

The finished, runnable repository is in this directory. `src/`, `cli.mjs`,
fixtures and `test/core.test.mjs` are unchanged from the supplied repository.

## Added

- `DESIGN.md`: reference structure, six named colors, local type, components,
  spacing and multiplication-lens interaction; written before the UI.
- `FLOW.md`: stage table and requirement cross-check; written before the UI.
- `index.html`, `web/style.css`: product entry point and responsive design.
- `web/sample.mjs`: verbatim bundled fixture text; no runtime sample fetch.
- `web/fonts/{DejaVuSans.ttf,DejaVuSans-Bold.ttf,DejaVuSansMono.ttf,LICENSE.txt}`.
- `web/vendor/{papaparse.min.js,LICENSE}`: locally served parser and license.
- `web/core.html`, `web/core-main.mjs`: preserved original test harness.
- `test/ui.mjs`: 20 UI checks, keyboard flows, real download parsing,
  network counters and screenshot capture.
- `THIRD_PARTY.md`, `VALIDATION.md`, `CHANGELOG.md`, `docs/CORE.md`.
- `files/screens/`: 14 PNGs and a screen index.
- `results/ui.{json,log}`, `results/ui-export-{1440,390}.csv`,
  `results/python-server.json`, `results/commands.json`,
  `results/integrity.json`, `results/prototype-timing.json`: execution evidence.
- `node_modules/`: locally copied exact pinned dependencies for runnable tests.

## Changed

- `web/index.html`: replaces the plain test page with named, staged controls.
- `web/main.mjs`: uses the existing core to show real counts, causes, source
  cells, all matching pairs, missing keys, formatting candidates and repairs.
- `server.mjs`: serves local styles, fonts, vendor script and product entry;
  adds their CSP directives while retaining `connect-src 'none'`.
- `test/browser.mjs`: only the navigation URL changes to `/web/core.html`;
  all original assertions remain. Product UI is covered by the new suite.
- `package.json`: adds `test:ui` and `test:sample`; dependency pins unchanged.
- `README.md`: runnable instructions, product flow, limits and evidence links.
- Existing unit/sample/oracle/benchmark/browser results are refreshed.

## Deliberate differences from the supplied images

| Difference | Reason |
| --- | --- |
| No empty numeric banner or separate sample preview | The banner always represents a computed current join. |
| Sample explicitly says “Load both CSVs & join” | One press loads both actual fixtures, chooses code and joins. |
| Setup uses numbered stages before joining | Key choices unlock only after reading their file. |
| No shadows, gradients or repeated rounded cards | Thin rules and flat surfaces emphasize evidence and arithmetic. |
| Six-color cool palette; locally bundled DejaVu | Fits a data-inspection instrument and avoids font-service requests. |
| Pair matrix replaces the six crossing lines | All six real pairs are named keyboard targets and fit a phone. |
| Original cells appear on demand | Users can compare the duplicate's differing name, not just its key. |
| Export is the repaired joined table, with original references | It directly delivers the fixed result the count describes. |
| Counts update after repair; Undo is provided | Avoids leaving the original 15-row warning beside a fixed result. |
| Extra and lost rows are separate even when net change is zero | A stable total must not hide missing records. |
| First/last keeper and a removal preview | Makes the scope of deduplication visible before it is applied. |
| A phone stacks the two source branches | Keeps the same order and trace links without page overflow. |

The exact reference font and decorative icons were not supplied. Their
identity is unverified; this implementation uses locally licensed fonts and
text/CSS symbols. The 1440×900 page can scroll to the repair bar; it is not
compressed to force the entire tree, source details and controls into one
viewport. Full-page screenshots accompany the exact viewport captures.

No automatic normalization UI or multi-column key picker was added.
The existing core still supports both. A UI for editing arbitrary individual
cells or manually selecting any keeper is outside this prototype's scope;
first/last duplicate removal and key reselection work.
