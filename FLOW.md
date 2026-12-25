# Screen composition and pre-build check

| Stage | What is on screen | Order and action | What happens | Money / sending |
| --- | --- | --- | --- | --- |
| First visit | Title, local-data promise, one filled sample button, nearby free/local/no-sign-up sentence, two upload fields, locked key choices, instruction instead of counts | Press Try the sample — load & join; or browse/drop both CSVs | Sample loads actual bundled fixtures, selects code, joins immediately. Own files enable their key choices. | “Free to use. No uploads. No sign-up.” No payment or submission. |
| One file loaded | Real filename and record count, its key selector, other upload prompt | Load the other file and choose each key | A usable CSV gets parsed locally. Error identifies the file and asks for replacement. | Files remain in browser memory. |
| Ready to join | Two real filenames, two keys, mode, enabled Join, next-step text | Press Join CSVs | Core computes counts and explanation. No empty numeric strip. | No requests carry CSV contents. |
| Joined / collapsed | Large current input→output result, extra/lost total, affected-key buttons, expand hint | Press count strip or an affected key | Expand cause tree and select that key | Local inspection only. |
| Cause open | Selected key, multiplication, equipment/usage records, pair matrix, source-detail area | Press a record or matching pair | Show original cell values and original record numbers | Local inspection only. |
| Missing rows | Unmatched key with zero pairs, missing source IDs, possible spaces/case/zero differences | Inspect suggested records or change key | Suggestions explain a suspicion, not an automatic correction | Values are not silently changed or sent. |
| Repair | Keeper choice, exact affected original records, removal action, Change keys | Review records; remove duplicate keys and keep first/last, or change keys and join | Preview repair using core; update all current counts and enable export; Undo restores loaded data | Original files on disk are unchanged. |
| Fixed result | New count, repair statement, Undo, enabled Export fixed CSV | Press Export fixed CSV | Download the computed joined table with source references | Local download; no charge or upload. |
| Empty / error | Plain description plus next action in live area | Choose replacement CSV or a valid key | Clear outdated results; preserve unrelated valid input | No external error reporting. |

## Cross-check before implementation

| Requirement | Planned implementation | Check |
| --- | --- | --- |
| One obvious starting action | Only sample is filled on first visit | Covered |
| Free / no sending / no registration nearby | One sentence immediately below sample button | Covered |
| Current versus sample confusion | No preview counts; result exists only after computation | Covered |
| Sample takes one click | Bundle exact CSV text; load + choose code + analyze | Covered |
| Disabled Join explained | Adjacent text names missing files or keys | Covered |
| Disabled Export explained | Adjacent text says to join and repair first | Covered |
| Keys cannot be used before loading | Native disabled selects with associated hint | Covered |
| Counts lead to original rows | Banner → selected key → record buttons / pair matrix | Covered |
| Inflation and loss cannot hide each other | Separate added / missing totals beside net change | Covered |
| Formatting suspicions in tree | Core reasons and original candidate record buttons | Covered |
| Keyboard and visible position | Native controls, focus outline, Enter/Space, logical order | Covered |
| Screen reader updates | Status/error live regions and named controls | Covered |
| 1440 and 390 layouts | Responsive grid; contained wide tables; viewport checks | Covered |
| No external connections | Vendored parser, self-hosted fonts, CSP; request audit | Covered |
| No invented sample arithmetic | Bundled fixture text validated against source CSVs | Covered |

All required states are accounted for before building the UI.
Execution evidence is in `results/`; known limitations are in [README.md](README.md#known-limitations).
