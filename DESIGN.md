# Join Microscope — design before implementation

## Reference structure

Keep proposal B's reading order: title and privacy promise → two file inputs
and key choices → a dominant row-count strip → an expandable cause tree →
source records and matching pairs → repair and export actions.
The count is the result of the current join, never an illustrative preview.
Before joining, replace that whole strip with a useful next step.

## Color (six named tokens)

| Name | Hex | Role and reason |
| --- | --- | --- |
| Paper | #FFFFFF | A neutral work surface for inspecting tabular evidence. |
| Mist | #EDF5F6 | Quiet areas and selected records, without decorative cards. |
| Ink | #172D3B | Strong type and connectors with a softer tone than pure black. |
| Slate | #526774 | Secondary text and rules that stay legible on Paper. |
| Petrol | #006B70 | Actions and exact matching paths, recalling instrument markings. |
| Signal | #A8420A | Extra or lost rows, always accompanied by a symbol and words. |

Use transparent mixtures of these tokens for rules and disabled controls.
No gradients or drop shadows. Avoid cream/terracotta and black/neon palettes:
a daylight inspection bench suits evidence better than lifestyle decoration.

## Type

Self-host unmodified DejaVu Sans regular/bold and DejaVu Sans Mono.
Include the locally available Bitstream Vera redistribution license and notices.
No font service or external stylesheet is requested.
Sans is for instructions and controls; tabular numerals make the large result
easy to compare; Mono is for keys and source record identifiers.
The supplied local license, rather than an assumed online license, is evidence
for redistribution. Font binaries ship in `web/fonts/`.

Type scale: 12px annotations, 14px supporting text, 16px body/controls,
20px section headings, 32px page title, 40px introduction, 64px result numbers.
On a phone the title is 24px and result numbers use 34px.
Prose has a maximum width of 68ch, below 80 characters; tables may scroll
inside labeled regions. Short labels use sentence case, never all caps.

## Space and grid

Use a 4px spacing unit, with 8/12/16/24/32/48px gaps.
Desktop content is at most 1360px wide, with 32px page margins.
The upload/key strip is a flexible grid; the result has two unequal columns.
Tree branches split in two, with equipment left and usage right.
Below 760px, use 16px margins and stack controls and tree branches.
The document scrolls vertically; no page-level horizontal scroll at 390px.
Rules separate working areas. Inputs have 6px corners, source pills 3px,
and the main result strip is rectangular with a strong left edge.
This avoids a dashboard of identical rounded, shadowed cards.

## Components

| Component | Behavior |
| --- | --- |
| Primary button | One filled starting action: “Try the sample — load & join”. |
| Secondary button | Browse files, change key, undo, and inspect rows. |
| File drop field | Real labeled file input; drag/drop is an additional route. |
| Key select | Disabled until its file loads; a prompt requires a choice. |
| Readiness text | Always explains disabled Join and Export actions. |
| Result strip button | Counts, signed difference, and explicit expand/collapse hint. |
| Key chip | Key value and computed extra/lost count; opens that cause. |
| Cause tree | Arithmetic, two source branches, and matching-pair trace. |
| Record button | Original record ID and key; reveals every original cell. |
| Pair matrix | Each intersection is one real output record, keyboard accessible. |
| Status/error strip | Polite live announcements; error includes a next step. |
| Repair bar | Explicit keeper and removed records, undo, and local CSV download. |

## Distinctive moment: the multiplication lens

The selected key's `2 × 3 = 6` opens into a two-by-three pair matrix.
Each real pair can be pressed to reveal the two original records side by side.
The matrix and tree share record IDs, so a numerical increase becomes a
visible set of exact matches. The sample's numbers come only from the core.
Use a matrix instead of crossing connector lines: every pair remains a
separate, named keyboard target and stays readable on a narrow screen.

## Access and trust

Use native controls, headings and details with visible 3px focus outlines.
Status and errors have aria-live regions; color has a text/symbol counterpart.
No essential animation; honor reduced motion. Do not auto-normalize keys.
Free/local/no-sign-up text is beside the starting action, on first paint.
No payment, account, analytics or remote data destination exists in the UI.

## Implementation boundary

Keep `src/` unchanged. Use its CSV parser, analyzer, source IDs, suspicion
records, repair preview and CSV export. Support separate single-column keys
in the UI; the core's composite-key API remains available to code users.
Compare output with right-input rows, explicitly labeled in the UI.
Show gains and missing usage rows separately, even if their net change is zero.
Default to matching rows only; also offer the core's keep-all-left mode.

Written before UI implementation. Next: `FLOW.md` requirement cross-check.
