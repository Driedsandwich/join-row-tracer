# Join Row Tracer

Load two CSVs and see why joining them adds or loses rows. Trace joined rows back to the original records, then remove duplicate equipment keys or choose different keys and export the repaired join.

For students, hackathon teams, and anyone checking a CSV join before using its results.

## Try it

Live demo: https://driedsandwich.github.io/join-row-tracer/

1. Press **Try the sample — Load both CSVs & join**. The result shows **12 rows → 15 rows**.
2. Open **EQ-03: +3 rows**. Select **E4/U8** to read the two original records in that pair.
3. Close the records, leave **First original record** selected, and press **Remove duplicate equipment keys**. The result returns to **12 rows**.
4. Press **Export fixed CSV** to download `joined-fixed.csv` with source record numbers.

For your own files, browse or drop each CSV, choose its key column, and press **Join CSVs**. Choose **All equipment rows** to retain equipment records with no usage match. Use Tab and Shift+Tab to move through controls, Enter or Space to activate buttons, and arrow keys to choose options.

Each file has a **Delimiter** control that starts at **Auto**. If several delimiters give valid but different columns, a notice by the file names the one used. If a key column is missing or a CSV fails to load, choose the delimiter for that file. Changing it reads the same file again so you can select its key.

After a repair, pressing **Join CSVs** again without changing the files, keys, or row selection keeps the repaired result. Press **Undo repair** to restore the previous join. For a key change, the repair summary compares the new row count with the count that **Undo repair** restores.

## Run locally

From the repository root, run this command and open `http://127.0.0.1:8000/`.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Publish the repository root on a static host. The browser app loads from a site root or a repository subpath and needs no package installation or build.

## Command-line interface for AI coding assistants and scripts

With Node.js 20+ and dependencies installed using `npm ci`, run `node cli.mjs explain --json`. Pass a JSON object on stdin with `leftCsv` and `rightCsv` as CSV text and an `options` object. Set `options.keys` to a column name, an array of column names, or an object with separate `left` and `right` arrays. Set `options.how` to `inner` (default) or `left`. The explanation is a JSON object on stdout. Invalid input exits with code 1 and writes a JSON error to stderr.

```sh
node cli.mjs explain --json <<'JSON'
{"leftCsv":"code\nEQ-03\nEQ-03\n","rightCsv":"code\nEQ-03\n","options":{"keys":"code"}}
JSON
```

This produces the following JSON.

```json
{
  "schemaVersion": 1,
  "how": "inner",
  "keys": {
    "left": [
      "code"
    ],
    "right": [
      "code"
    ]
  },
  "counts": {
    "leftInput": 2,
    "rightInput": 1,
    "output": 2,
    "leftMatched": 2,
    "rightMatched": 1,
    "leftUnmatched": 0,
    "rightUnmatched": 0,
    "outputMinusLeft": 0,
    "outputPerLeft": 1
  },
  "rowNumberConvention": "1-based logical data record, excluding header; preserved through repairs",
  "equality": "Exact typed tuple equality; null matches null; CSV cells are strings",
  "groups": [
    {
      "key": [
        "EQ-03"
      ],
      "leftCount": 2,
      "rightCount": 1,
      "outputCount": 2,
      "leftRows": [
        1,
        2
      ],
      "rightRows": [
        1
      ],
      "relationship": "many-to-one",
      "multiplication": true,
      "oneToMany": false,
      "manyToOne": true,
      "manyToMany": false,
      "formula": "2 * 1 = 2",
      "sentence": "Key [\"EQ-03\"]: 2 left rows and 1 right rows produce 2 rows (2 * 1 = 2; many-to-one).",
      "aggregates": [
        {
          "side": "left",
          "operation": "count",
          "column": null,
          "before": 2,
          "after": 2,
          "factor": 1,
          "sourceRows": [
            1,
            2
          ],
          "sentence": "Key [\"EQ-03\"]: left row count changes from 2 to 2 (1x the original); source left rows [1, 2], opposite rows [1]."
        },
        {
          "side": "right",
          "operation": "count",
          "column": null,
          "before": 1,
          "after": 2,
          "factor": 2,
          "sourceRows": [
            1
          ],
          "sentence": "Key [\"EQ-03\"]: right row count changes from 1 to 2 (2x the original); source right rows [1], opposite rows [1, 2]."
        }
      ]
    }
  ],
  "unmatched": {
    "left": [],
    "right": []
  },
  "suspicions": {
    "items": [],
    "truncated": false,
    "limit": 200
  }
}
```

A group's `formula` uses its left and right record counts. If a left join keeps unmatched left records, the right-side multiplier is one because each left record is kept once.

To read CSVs directly from files, use `node cli.mjs explain fixtures/equipment.csv fixtures/usage.csv --key code --json`. This mode also accepts `--how inner|left` and `--sum left:column|right:column`.

Set `--left-delimiter` or `--right-delimiter` in file mode, or `options.leftDelimiter` or `options.rightDelimiter` in a stdin request. Each accepts `comma`, `tab`, `pipe`, `semicolon`, `record-separator`, `unit-separator`, or the corresponding character. For example, `--left-delimiter comma --right-delimiter tab` handles files with different delimiters. Omit either option to detect that file's delimiter automatically.

If several delimiters produce valid but different columns, the CLI keeps the automatic choice and writes one notice for that input to stderr. On failure, the JSON error object carries any notices in a `warnings` array. Successful stdout is always the explanation JSON.

## CSV module API

Import `parseCSV` from `src/index.mjs`. Use `parseCSV(text, { delimiter: ',' })` to read only with commas. The option accepts the same names or characters as the CLI. With automatic detection, ambiguity is reported through `console.warn` by default. Pass `{ onAmbiguousDelimiter: name => … }` to handle the notice yourself. The callback receives the name of the delimiter used, and `parseCSV` returns the same table shape.

## Run the tests

Use Node.js 20+ and Python 3. Install test dependencies with `npm ci` and `npx playwright install chromium`. If Chromium is already installed, you can set `CHROMIUM_PATH` to its executable for the browser commands. The oracle test requires pandas. It uses `python3` by default, or the interpreter specified by `PYTHON`.

```sh
npm test
npm run test:sample
npm run test:oracle
npm run test:browser
npm run test:ui
npm run test:static
npm run bench
```

## What stays on your device

The browser reads CSV text, calculates joins and repairs in memory, and generates the download on your device. The host serves the app files. CSVs and results stay in the browser until you export or reload, and repairs leave the original files intact. The CLI reads input and generates its JSON locally. [Third-party credits](THIRD_PARTY.md)

## Known limitations

- The browser accepts UTF-8 CSVs with up to 5 MB and 20,000 data records per input and up to 100,000 joined rows. Joining runs on the main thread.
- The browser supports one key column per file. Matching is exact, and suggestions for leading zeros, whitespace, or case differences leave the source values as entered.
- Duplicate removal keeps either the first or last equipment record for each key. Check the source records before choosing which one to keep.
- Export preserves cell text, including any spreadsheet formulas present in that text.
- Browser verification covers Chromium. Firefox, Safari, and spoken output from a screen reader are unverified.

## Built during LaunchPad Hacks (November 2026)

The project focuses on inspecting unexpected join counts, following them to source records, and exporting a corrected result.
