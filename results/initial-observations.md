Observed earlier failures
=========================

These are excerpts transcribed from the actual initial tool output. They are not a second execution or a complete raw log. Final raw test logs are stored beside this file.

Command: `python3 -c 'import pandas; print(pandas.__version__)'`

```text
Traceback (most recent call last):
  File "<string>", line 1, in <module>
    import pandas; print(pandas.__version__)
ModuleNotFoundError: No module named 'pandas'
```

Result: failed with exit status 1 in the default system Python. An existing alternative interpreter was subsequently used successfully; no Python dependency installation was performed.

Command: `npm test`

```text
tests 13
pass 12
fail 1
duration_ms 172.848908

zero sum has no invented ratio; removed rows have 0x; negative sums remain numeric
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
+ actual - expected
+ -0
- 0
```

Result: failed with exit status 1. The negative-zero result was corrected in the core. See `unit.log` for the final successful run.

Initial file discovery using `rg --files` returned exit status 127 because `rg` was not installed. This did not block implementation; standard filesystem tools were used.

A later CSV adapter probe ran the following code with `node --input-type=module`:

```js
import { parseCSV } from './src/index.mjs';
console.log(JSON.stringify({quotedEmptyRows:parseCSV('key\n""\n').rows.length,blankLineRows:parseCSV('key\n\n').rows.length}));
```

Observed output before the fix: `{"quotedEmptyRows":0,"blankLineRows":0}`. The command exited 0, but revealed a correctness defect: the quoted empty record should be retained. The CSV adapter now preserves it; the final unit test includes this regression assertion.
