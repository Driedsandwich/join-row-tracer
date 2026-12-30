import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { table, join, analyze, explain, parseCSV, previewRepair, exportRepair, tableToCSV, joinedToCSV } from '../src/index.mjs';

const fixture = async name => parseCSV(await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const left = await fixture('equipment.csv'), right = await fixture('usage.csv');
const opts = { keys: 'code', metrics: [{ side: 'right', operation: 'sum', column: 'uses' }] };

test('sample: 6 × 12 inputs, 15 outputs; EQ-03 counts and sum 3 → 6 with exact source pairs', () => {
  const { result, explanation } = analyze(left, right, opts);
  assert.equal(left.rows.length, 6); assert.equal(right.rows.length, 12); assert.equal(result.rows.length, 15);
  const g = explanation.groups.find(g => g.key[0] === 'EQ-03');
  assert.deepEqual([g.leftCount, g.rightCount, g.outputCount], [2, 3, 6]);
  assert.equal(g.manyToMany, true);
  const sum = g.aggregates.find(a => a.operation === 'sum');
  assert.deepEqual([sum.before, sum.after, sum.factor], [3, 6, 2]);
  assert.deepEqual(sum.sourceRows, [7, 8, 9]);
  assert.match(sum.sentence, /3 to 6 \(2x/);
  assert.deepEqual(result.rows.filter(r => r.left.code === 'EQ-03').map(r => r.provenance),
    [3, 4].flatMap(l => [7, 8, 9].map(r => ({ leftRow: l, rightRow: r }))));
});

test('inner drops left-only; left join retains it and exposes both unmatched sides', () => {
  const l = [{ k: 'a' }, { k: 'b' }], r = [{ k: 'a' }, { k: 'c' }];
  assert.equal(join(l, r, { keys: 'k' }).rows.length, 1);
  const a = analyze(l, r, { keys: 'k', how: 'left' });
  assert.deepEqual(a.result.rows[1].provenance, { leftRow: 2, rightRow: null });
  assert.equal(a.result.rows[1].indicator, 'left_only');
  assert.equal(a.result.rows[1].right, null);
  assert.equal(a.explanation.unmatched.left[0].disposition, 'retained-with-null-right');
  assert.equal(a.explanation.unmatched.right[0].sourceRow, 2);
  assert.equal(a.explanation.groups.find(g => g.key[0] === 'c').aggregates[1].after, 0);
});

test('join formulas use actual right-side counts unless the left join retains an unmatched row', () => {
  for (const how of ['inner', 'left']) {
    for (let l = 0; l <= 3; l++) {
      for (let r = 0; r <= 3; r++) {
        if (!l && !r) continue;
        const input = length => table(Array.from({ length }, () => ({ code: 'x' })), ['code']);
        const { result, explanation } = analyze(input(l), input(r), { keys: 'code', how });
        const [group] = explanation.groups;
        const retain = how === 'left' && l > 0 && r === 0;
        const rightFactor = retain ? 1 : r;
        assert.equal(group.formula, `${l} * ${rightFactor} = ${result.rows.length}`, `${how}, ${l} left, ${r} right`);
        if (retain) assert.match(group.sentence, /left join keeps each left row once/i);
      }
    }
  }
});

test('composite and differently named keys; delimiter-safe typed equality; input ordering', () => {
  const l = [{ a: 'x|y', b: 'z' }, { a: 'x', b: 'y|z' }, { a: 'x|y', b: 'z' }];
  const r = [{ c: 'x', d: 'y|z' }, { c: 'x|y', d: 'z' }];
  assert.deepEqual(join(l, r, { keys: { left: ['a', 'b'], right: ['c', 'd'] } }).rows.map(x => [x.provenance.leftRow, x.provenance.rightRow]), [[1, 2], [2, 1], [3, 2]]);
  assert.equal(join([{ k: 123 }], [{ k: '123' }], { keys: 'k' }).rows.length, 0);
  assert.equal(join([{ k: null }], [{ k: null }], { keys: 'k' }).rows.length, 1);
});

test('all formatting suspicions, composed rules, and explicit normalization', () => {
  const l = [{ k: '00123' }, { k: ' abc ' }, { k: 'Foo' }, { k: 42 }, { k: ' 0009 ' }];
  const r = [{ k: '123' }, { k: 'abc' }, { k: 'foo' }, { k: '42' }, { k: 9 }];
  const e = explain(l, r, { keys: 'k' });
  assert.equal(e.counts.output, 0);
  for (const reason of ['leading-zeros', 'whitespace', 'case', 'type']) assert.ok(e.suspicions.items.some(s => s.reasons.includes(reason)));
  const fixed = previewRepair(l, r, { keys: 'k', actions: [{ type: 'normalize', side: 'both', rules: ['stringify', 'trim', 'caseFold', 'stripLeadingZeros'] }] });
  assert.equal(fixed.after.result.rows.length, 5);
  assert.equal(l[0].k, '00123');
  assert.equal(explain(l, r, { keys: 'k', maxSuspicions: 1 }).suspicions.truncated, true);
});

test('suspect counterpart may already match another source row', () => {
  const e = explain([{ k: '001' }, { k: '1' }], [{ k: '1' }], { keys: 'k' });
  assert.equal(e.suspicions.items.length, 1);
  assert.deepEqual(e.suspicions.items[0].leftRows, [1]);
});

test('leading-zero fixtures: 0 → 2; raw export preserves zeros', async () => {
  const l = await fixture('leading-zero-left.csv'), r = await fixture('leading-zero-right.csv');
  const p = previewRepair(l, r, { keys: 'code', actions: [{ type: 'normalize', side: 'both', rules: ['stripLeadingZeros'] }] });
  assert.deepEqual([p.impact.outputBefore, p.impact.outputAfter], [0, 2]);
  assert.match(tableToCSV(l), /00123/);
});

test('dedup first, last, selected row: 15 → 12; EQ-03 6 → 3; original provenance survives', () => {
  for (const [keep, expected] of [['first', 3], ['last', 4], [[4], 4]]) {
    const p = previewRepair(left, right, { ...opts, actions: [{ type: 'deduplicate', side: 'left', keep }] });
    assert.deepEqual([p.impact.outputBefore, p.impact.outputAfter], [15, 12]);
    assert.equal(p.after.result.rows.find(r => r.left.code === 'EQ-03').provenance.leftRow, expected);
    assert.equal(p.after.explanation.groups.find(g => g.key[0] === 'EQ-03').aggregates.find(a => a.operation === 'sum').after, 3);
    const files = exportRepair(p);
    assert.equal(parseCSV(files.left).rows.length, 5); assert.equal(parseCSV(files.joined).rows.length, 12);
    assert.match(files.joined, /__left_row/);
  }
  assert.equal(left.rows.length, 6);
  assert.throws(() => previewRepair(left, right, { keys: 'code', actions: [{ type: 'deduplicate', side: 'left', keep: [3, 4] }] }), /exactly one/);
});

test('reselecting a composite key corrects accidental cross-product', () => {
  const l = [{ code: 'x', term: 'A' }, { code: 'x', term: 'B' }];
  const r = [{ code: 'x', term: 'A' }, { code: 'x', term: 'B' }];
  const p = previewRepair(l, r, { keys: 'code', actions: [{ type: 'keys', keys: ['code', 'term'] }] });
  assert.deepEqual([p.impact.outputBefore, p.impact.outputAfter], [4, 2]);
});

test('CSV quoting, multiline records, BOM, empty values, Unicode and round trip', () => {
  const t = parseCSV('\uFEFFcode,note\r\n00123,"a,b"\r\n00000,"line 1\nline 2"\r\n東京,"say ""hi"""\r\n,\r\n');
  assert.deepEqual(t.rows.map(r => r.sourceRow), [1, 2, 3, 4]);
  assert.equal(t.rows[1].values.note, 'line 1\nline 2');
  assert.deepEqual(parseCSV(tableToCSV(t)), t);
  assert.equal(parseCSV('k\na\n').rows[0].values.k, 'a');
  assert.equal(parseCSV('k\n').rows.length, 0);
  assert.equal(parseCSV('k\n""\n').rows.length, 1);
  assert.equal(parseCSV('k\n""\n').rows[0].values.k, '');
  assert.equal(parseCSV('k\n\n').rows.length, 0);
  assert.equal(parseCSV(tableToCSV(parseCSV('k\n""\n'))).rows.length, 1);
  assert.equal(parseCSV(tableToCSV(table([{ k: null }]))).rows.length, 1);
  assert.throws(() => parseCSV('a,a\nx,y'), /unique/);
  assert.throws(() => parseCSV('a,b\nx'), /expected/);
  assert.throws(() => parseCSV('a,b\nx,"unclosed'), /Invalid CSV/);
});

test('CRLF CSVs preserve join keys after a long quoted field containing bare CRs', () => {
  const note = 'line\r'.repeat(220_000);
  const equipment = parseCSV(`code,note\r\n東京,"${note}"\r\n京都,plain\r\n`);
  const usage = parseCSV('code\r\n東京\r\n京都\r\n');
  for (const how of ['inner', 'left']) {
    const { result, explanation } = analyze(equipment, usage, { keys: 'code', how });
    assert.deepEqual(result.rows.map(row => row.provenance), [
      { leftRow: 1, rightRow: 1 }, { leftRow: 2, rightRow: 2 }
    ], how);
    assert.deepEqual(explanation.groups.map(group => group.key), [['東京'], ['京都']]);
    assert.deepEqual(explanation.unmatched, { left: [], right: [] });
  }
  assert.equal(equipment.rows[0].values.note, note);
  for (const newline of ['\n', '\r\n', '\r']) {
    const csv = `"quoted\nheader",note${newline}A,"a\rb\nc"${newline}`;
    const parsed = parseCSV(csv);
    assert.deepEqual(parsed.columns, ['quoted\nheader', 'note']);
    assert.deepEqual(parsed.rows[0].values, { 'quoted\nheader': 'A', note: 'a\rb\nc' });
    const literalQuote = parseCSV(`code,no"te${newline}A,plain${newline}`);
    assert.deepEqual(literalQuote.rows[0].values, { code: 'A', 'no"te': 'plain' });
  }
});

test('a stray CR in a leading blank line or after a quoted header preserves CRLF join keys', () => {
  const right = parseCSV('code\r\n東京\r\n京都\r\n');
  for (const header of ['\r\r\ncode,名称', '"code","名称"\r']) {
    const left = parseCSV(`${header}\r\n東京,Ａ\r\n京都,Ｂ\r\n`);
    assert.deepEqual(left.columns, ['code', '名称']);
    const { result } = analyze(left, right, { keys: 'code' });
    assert.deepEqual(result.rows.map(row => row.provenance), [
      { leftRow: 1, rightRow: 1 }, { leftRow: 2, rightRow: 2 }
    ]);
  }
});

test('a literal quote after a different separator does not hide CR or CRLF record endings', () => {
  const right = parseCSV('code\n東京\n京都\n');
  for (const [delimiter, literal] of [[',', '設備|"旧'], [';', '設備\t"旧'], ['\t', '設備;"旧'], ['|', '設備,"旧']]) {
    for (const [newline, note] of [['\r', 'Ａ\r\nＢ'], ['\r\n', 'Ａ\rＢ']]) {
      const csv = [
        ['code', literal, 'note'],
        ['東京', '初代', `"${note}"`],
        ['京都', '二代', 'そのまま']
      ].map(record => record.join(delimiter)).join(newline) + newline;
      const left = parseCSV(csv);
      assert.deepEqual(left.columns, ['code', literal, 'note']);
      assert.equal(left.rows[0].values.note, note);
      const { result } = analyze(left, right, { keys: 'code' });
      assert.deepEqual(result.rows.map(row => row.provenance), [
        { leftRow: 1, rightRow: 1 }, { leftRow: 2, rightRow: 2 }
      ]);
    }
  }
});

test('empty tables, invalid keys, limits and invalid numeric metrics fail clearly', () => {
  const e = table([], ['k']);
  assert.equal(join(e, e, { keys: 'k' }).rows.length, 0);
  assert.equal(join([{ k: 'a' }], e, { keys: 'k', how: 'left' }).rows.length, 1);
  assert.throws(() => join(left, right, { keys: 'missing' }), /Unknown key/);
  assert.throws(() => join(left, right, { keys: 'code', how: 'outer' }), /how/);
  assert.throws(() => join(left, right, { keys: 'code', maxOutputRows: 14 }), /15 rows/);
  assert.throws(() => explain([{ k: 'a', n: '' }], [{ k: 'a' }], { keys: 'k', metrics: [{ side: 'left', operation: 'sum', column: 'n' }] }), /Invalid sum/);
  assert.throws(() => join([{ k: true }], [{ k: true }], { keys: 'k' }), /must be/);
});

test('zero sum has no invented ratio; removed rows have 0x; negative sums remain numeric', () => {
  const e = explain([{ k: 'a', n: 0 }, { k: 'b', n: -2 }], [{ k: 'a' }], { keys: 'k', metrics: [{ side: 'left', operation: 'sum', column: 'n' }] });
  assert.equal(e.groups[0].aggregates.at(-1).factor, null);
  assert.equal(e.groups[1].aggregates.at(-1).after, 0);
});

test('special header names and optional spreadsheet formula escaping', () => {
  const t = parseCSV('__proto__,constructor\nx,=1+1');
  assert.equal(t.rows[0].values.__proto__, 'x');
  assert.match(tableToCSV(t, { escapeFormulae: true }), /'=1\+1/);
  assert.equal(join(t, t, { keys: '__proto__' }).rows.length, 1);
  assert.match(joinedToCSV(join(t, t, { keys: '__proto__' }), t.columns, t.columns), /left.__proto__/);
});

test('CLI JSON uses the same engine and rejects malformed options', () => {
  const p = spawnSync(process.execPath, ['cli.mjs', 'explain', 'fixtures/equipment.csv', 'fixtures/usage.csv', '--key', 'code', '--json'], { encoding: 'utf8', cwd: new URL('..', import.meta.url) });
  assert.equal(p.status, 0, p.stderr); assert.equal(JSON.parse(p.stdout).counts.output, 15);
  const sums = spawnSync(process.execPath, ['cli.mjs', 'explain', 'fixtures/equipment.csv', 'fixtures/usage.csv', '--key', 'code', '--sum', 'right:uses', '--json'], { encoding: 'utf8', cwd: new URL('..', import.meta.url) });
  assert.equal(sums.status, 0, sums.stderr);
  assert.equal(JSON.parse(sums.stdout).groups.find(g => g.key[0] === 'EQ-03').aggregates.at(-1).after, 6);
  const bad = spawnSync(process.execPath, ['cli.mjs', 'explain', 'fixtures/equipment.csv', 'fixtures/usage.csv', '--key'], { encoding: 'utf8', cwd: new URL('..', import.meta.url) });
  assert.equal(bad.status, 1); assert.equal(bad.stdout, ''); assert.match(bad.stderr, /Missing option/);
});

test('CLI accepts a JSON request on stdin and returns a JSON report', () => {
  const stdin = input => spawnSync(process.execPath, ['cli.mjs', 'explain', '--json'], {
    input, encoding: 'utf8', cwd: new URL('..', import.meta.url)
  });
  const leftCsv = 'code\nx\nx\n';
  const rightCsv = 'id\nx\n';
  const options = { keys: { left: ['code'], right: ['id'] }, how: 'left' };
  const result = stdin(JSON.stringify({ leftCsv, rightCsv, options }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), explain(parseCSV(leftCsv), parseCSV(rightCsv), options));
  for (const [input, message] of [
    ['{', 'Standard input must contain valid JSON'],
    [JSON.stringify({ leftCsv, rightCsv }), 'JSON input requires leftCsv and rightCsv strings and an options object']
  ]) {
    const failure = stdin(input);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, '');
    assert.deepEqual(JSON.parse(failure.stderr), { error: message });
  }
});

const ambiguousCsv = 'code,note;region;unit\n東京,投影;東;台\n大阪,点検;西;台\n';
const pipeCsv = 'code,note|region|unit\n' + '東京,投影|東|台\n'.repeat(10) + '大阪,点検\n';

test('CSV delimiter override recovers columns and uses only the requested delimiter', () => {
  assert.deepEqual(parseCSV(ambiguousCsv, { delimiter: ',' }).rows[0].values, {
    code: '東京', 'note;region;unit': '投影;東;台'
  });
  assert.throws(() => parseCSV(pipeCsv), /record 11: expected 3 fields, got 1/);
  assert.equal(parseCSV(pipeCsv, { delimiter: 'comma' }).rows.length, 11);
  assert.throws(() => parseCSV(pipeCsv, { delimiter: 'pipe' }), /record 11: expected 3 fields, got 1/);
  assert.deepEqual(parseCSV('code;note\n東京;投影', { delimiter: 'comma' }).columns, ['code;note']);
  assert.throws(() => parseCSV(ambiguousCsv, { delimiter: 'period' }), /delimiter/i);
  assert.throws(() => parseCSV(ambiguousCsv, { delimiter: null }), /delimiter/i);
  const multiline = parseCSV('\uFEFF"機材\n番号";備考\r\n001;"一行\r二行;縦|棒"\r\n', { delimiter: 'semicolon' });
  assert.deepEqual(multiline.rows[0].values, { '機材\n番号': '001', 備考: '一行\r二行;縦|棒' });
  for (const [name, character] of [['record-separator', '\x1e'], ['unit-separator', '\x1f']]) {
    const csv = `code${character}note\n東京${character}点検`;
    assert.deepEqual(parseCSV(csv, { delimiter: name }), parseCSV(csv, { delimiter: character }));
    assert.deepEqual(parseCSV(csv, { delimiter: name }).columns, ['code', 'note']);
  }
});

test('CSV auto detection keeps its chosen columns and reports ambiguity once', () => {
  const warnings = [];
  const onAmbiguousDelimiter = delimiter => warnings.push(delimiter);
  assert.deepEqual(parseCSV(ambiguousCsv, { onAmbiguousDelimiter }).columns, ['code,note', 'region', 'unit']);
  assert.deepEqual(warnings, ['semicolon']);
  warnings.length = 0;
  const sameWidth = 'code,note|kind\n東京,投影|作業\n大阪,点検|行事';
  assert.deepEqual(parseCSV(sameWidth, { onAmbiguousDelimiter }).columns, ['code', 'note|kind']);
  assert.deepEqual(warnings, ['comma']);
  warnings.length = 0;
  assert.equal(parseCSV('code,note;type\n', { onAmbiguousDelimiter }).rows.length, 0);
  assert.deepEqual(warnings, ['comma']);
  warnings.length = 0;
  const afterBlankLines = '\n'.repeat(10) + 'code;note|type\n東京;投影|作業\n大阪;点検|行事';
  assert.deepEqual(parseCSV(afterBlankLines, { onAmbiguousDelimiter }).columns, ['code;note|type']);
  assert.deepEqual(warnings, ['comma']);
  warnings.length = 0;
  assert.deepEqual(parseCSV(ambiguousCsv, { delimiter: 'semicolon', onAmbiguousDelimiter }).columns, ['code,note', 'region', 'unit']);
  assert.deepEqual(warnings, []);

  const script = `import { parseCSV } from './src/index.mjs'; parseCSV(${JSON.stringify(ambiguousCsv)});`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8', cwd: new URL('..', import.meta.url)
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^Ambiguous CSV\. Used semicolon\. Set the delimiter option\.\n$/);
});

test('CSV auto detection ignores absent, quoted, malformed and inconsistent alternatives', () => {
  const warnings = [];
  const onAmbiguousDelimiter = delimiter => warnings.push(delimiter);
  for (const [source, columns, rows] of [
    ['code;note\n東京;投影\n大阪;点検', ['code', 'note'], 2],
    ['code\tnote\n東京\t投影\n大阪\t点検', ['code', 'note'], 2],
    ['code,note\n東京,"投影;東|台"\n大阪,"点検;西|台"\n', ['code', 'note'], 2],
    ['code,note,area|kind\n東京,投影,東|"unclosed\n大阪,点検,西|行事', ['code', 'note', 'area|kind'], 2],
    ['code,note,area|role\n' + '東京,投影,東|助手\n'.repeat(14) + '大阪,点検,西', ['code', 'note', 'area|role'], 15],
    ['code\n\n""\n', ['code'], 1]
  ]) {
    const parsed = parseCSV(source, { onAmbiguousDelimiter });
    assert.deepEqual(parsed.columns, columns);
    assert.equal(parsed.rows.length, rows);
  }
  assert.throws(() => parseCSV('', { onAmbiguousDelimiter }), /nonempty, unique headers/);
  assert.deepEqual(warnings, []);
});

test('CLI file delimiters are independent and auto notices leave stdout unchanged', t => {
  const dir = mkdtempSync(pathJoin(tmpdir(), 'join-row-tracer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const leftFile = pathJoin(dir, 'equipment.csv'), rightFile = pathJoin(dir, 'usage.csv');
  writeFileSync(leftFile, ambiguousCsv);
  writeFileSync(rightFile, 'code\tevent\n東京\t貸出\n大阪\t返却');
  const run = (key, ...args) => spawnSync(process.execPath, [
    'cli.mjs', 'explain', leftFile, rightFile, '--key', key, '--json', ...args
  ], { encoding: 'utf8', cwd: new URL('..', import.meta.url) });
  const fixed = run('code', '--left-delimiter', 'comma', '--right-delimiter', 'tab');
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.equal(fixed.stderr, '');
  assert.equal(JSON.parse(fixed.stdout).counts.output, 2);

  writeFileSync(rightFile, 'unit\n台\n');
  const forced = run('unit', '--left-delimiter', 'semicolon');
  const guessed = run('unit');
  assert.equal(forced.status, 0, forced.stderr);
  assert.equal(forced.stderr, '');
  assert.equal(guessed.status, 0, guessed.stderr);
  assert.equal(guessed.stdout, forced.stdout);
  assert.match(guessed.stderr, /^Left CSV: Ambiguous CSV\. Used semicolon\. Set --left-delimiter\.\n$/);
  const invalid = run('unit', '--right-delimiter', 'period');
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  assert.match(JSON.parse(invalid.stderr).error, /delimiter/i);
});

test('CLI stdin delimiter options keep JSON errors and point to the relevant option', () => {
  const run = (keys, delimiters = {}) => spawnSync(process.execPath, ['cli.mjs', 'explain', '--json'], {
    input: JSON.stringify({ leftCsv: 'code\troom\n東京\t東\n大阪\t西', rightCsv: ambiguousCsv,
      options: { keys, ...delimiters } }),
    encoding: 'utf8', cwd: new URL('..', import.meta.url)
  });
  const fixed = run('code', { leftDelimiter: 'tab', rightDelimiter: 'comma' });
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.equal(fixed.stderr, '');
  assert.equal(JSON.parse(fixed.stdout).counts.output, 2);
  const guessed = run('code');
  assert.equal(guessed.status, 1);
  assert.equal(guessed.stdout, '');
  assert.deepEqual(JSON.parse(guessed.stderr), {
    error: 'Unknown key column: code',
    warnings: ['Right CSV: Ambiguous CSV. Used semicolon. Set options.rightDelimiter.']
  });
});

test('only record endings split keys, including mixed endings and quoted empty records', () => {
  const right = parseCSV('k\nx\n""');
  for (const a of ['\n', '\r', '\r\n']) {
    for (const b of ['\n', '\r', '\r\n']) {
      const left = parseCSV('k' + a + 'x' + b);
      assert.deepEqual(join(left, right, { keys: 'k' }).rows.map(r => r.provenance),
        [{ leftRow: 1, rightRow: 1 }]);
      for (const delimiter of [',', '\t', '|', ';', '\x1e', '\x1f']) {
        const csv = 'k' + delimiter + 'note' + a + 'x' + delimiter + '"a""' + b + 'b"' + b +
          a + '""' + delimiter + '""';
        const t = parseCSV(csv, { delimiter });
        assert.deepEqual(t.rows.map(r => [r.sourceRow, r.values.k, r.values.note]),
          [[1, 'x', 'a"' + b + 'b'], [2, '', '']]);
        assert.deepEqual(join(t, right, { keys: 'k' }).rows.map(r => r.provenance),
          [{ leftRow: 1, rightRow: 1 }, { leftRow: 2, rightRow: 2 }]);
      }
    }
  }
  assert.deepEqual(parseCSV('k,id\nx\ry,1'), table([{ k: 'x\ry', id: '1' }]));
  assert.throws(() => parseCSV('k,id\nx\ry,1,z'), /record 1: expected 2 fields/);
});

test('a CRLF split at the end of the newline sample does not change the first key', () => {
  const header = 'a'.repeat(1024 * 1024 - 3);
  const t = parseCSV('k,' + header + '\r\nx,b');
  assert.equal(t.rows[0].values.k, 'x');
  assert.equal(t.rows[0].values[header], 'b');
});

test('repeated leading BOMs do not hide a one-character last record or strip cell text', () => {
  const t = parseCSV('\uFEFF\uFEFFk\nx');
  assert.deepEqual(t, table([{ k: 'x' }]));
  assert.equal(parseCSV('k\n\uFEFFx').rows[0].values.k, '\uFEFFx');
});

test('blank CR records between CRLF records do not change exact join keys', () => {
  const left = parseCSV('asset,place,rank\r\n007,first,3\r\n\r\r\r\r012,second,4');
  const right = parseCSV('asset\n012\n007');
  assert.deepEqual(join(left, right, { keys: 'asset' }).rows.map(row => row.provenance), [
    { leftRow: 1, rightRow: 2 }, { leftRow: 2, rightRow: 1 }
  ]);
});

test('a long unquoted header does not swallow CR records', () => {
  const description = '物'.repeat(1_048_650);
  const left = parseCSV(`asset,${description},area\r0007,box,north\r12,spare,west\r`);
  assert.equal(left.columns[1], description);
  assert.deepEqual(left.rows.map(row => row.values[description]), ['box', 'spare']);
  assert.deepEqual(left.rows.map(row => row.values.asset), ['0007', '12']);
});

test('auto retries a failed dialect when a quoted header resembles comma records', () => {
  const field = 'bin,zone,floor\r'.repeat(11) + 'tail';
  const source = `asset|room"label|"${field}"\r\n007|first|west\r\n012|second|east`;
  const left = parseCSV(source, { onAmbiguousDelimiter: assert.fail });
  assert.deepEqual(left.columns, ['asset', 'room"label', field]);
  assert.deepEqual(left.rows.map(row => [row.values.asset, row.values[field]]), [
    ['007', 'west'], ['012', 'east']
  ]);
  assert.throws(() => parseCSV(source, { delimiter: 'comma' }), /expected \d+ fields/);
});

test('a literal quote in a header leaves mixed boundaries outside quoted cells', () => {
  const t = parseCSV('asset,room"label,area\n"007",first,"west"\r\n12,second,east');
  assert.deepEqual(t.rows.map(row => row.values), [
    { asset: '007', 'room"label': 'first', area: 'west' },
    { asset: '12', 'room"label': 'second', area: 'east' }
  ]);
});

test('mixed tab records keep quoted newline text and both original record numbers', () => {
  const note = 'line A\rline B\nline C';
  const left = parseCSV(`asset\tentry\r\n007\t"${note}"\r12\tplain\n013\tlast`, { delimiter: 'tab' });
  const right = parseCSV('asset\n013\n007\n12');
  assert.equal(left.rows[0].values.entry, note);
  assert.deepEqual(join(left, right, { keys: 'asset' }).rows.map(row => row.provenance), [
    { leftRow: 1, rightRow: 2 }, { leftRow: 2, rightRow: 3 }, { leftRow: 3, rightRow: 1 }
  ]);
});

test('a repeated BOM keeps a final record consisting of an explicit delimiter', () => {
  const left = parseCSV('\uFEFF\uFEFFasset;bin\r\n007;upper\r\n;', { delimiter: 'semicolon' });
  assert.deepEqual(left.rows.map(row => [row.sourceRow, row.values.asset, row.values.bin]), [
    [1, '007', 'upper'], [2, '', '']
  ]);
  const keepBOM = parseCSV('\uFEFF\uFEFF"\uFEFFasset";bin\r\n007;"\uFEFFupper"', { delimiter: 'semicolon' });
  assert.deepEqual(keepBOM.columns, ['\uFEFFasset', 'bin']);
  assert.equal(keepBOM.rows[0].values.bin, '\uFEFFupper');
});

test('existing unquoted cell line breaks still load and retain their text', () => {
  for (const delimiter of [',', '\t', '|', ';', '\x1e', '\x1f']) {
    for (const [ending, cellBreak] of [['\n', '\r'], ['\r\n', '\r'], ['\r\n', '\n'], ['\r', '\n']]) {
      const note = 'first' + cellBreak + 'second';
      const csv = ['code' + delimiter + 'note', 'x' + delimiter + note, 'y' + delimiter + 'last', ''].join(ending);
      const expected = table([{ code: 'x', note }, { code: 'y', note: 'last' }]);
      assert.deepEqual(parseCSV(csv, { delimiter }), expected);
      if (delimiter === ',') assert.deepEqual(parseCSV(csv, { onAmbiguousDelimiter: assert.fail }), expected);
    }
  }
});

test('a line break accepted as padding after a closing quote still loads', () => {
  for (const delimiter of [',', '\t', '|', ';', '\x1e', '\x1f']) {
    for (const [ending, padding] of [['\n', '\r'], ['\r', '\n']]) {
      const csv = ['code' + delimiter + 'note', '"x" ' + padding + delimiter + 'first', 'y' + delimiter + 'last', ''].join(ending);
      const expected = table([{ code: 'x', note: 'first' }, { code: 'y', note: 'last' }]);
      assert.deepEqual(parseCSV(csv, { delimiter }), expected);
      if (delimiter === ',') assert.deepEqual(parseCSV(csv, { onAmbiguousDelimiter: assert.fail }), expected);
    }
  }
});

test('line breaks inside an existing one-column key do not split it or shift row numbers', () => {
  for (const [ending, cellBreak] of [['\n', '\r'], ['\r', '\n'], ['\r\n', '\n']]) {
    const key = 'x' + cellBreak + 'y';
    const csv = ['code', key, 'z', ''].join(ending);
    const right = table([{ code: key }, { code: 'z' }]);
    for (const delimiter of [undefined, ',']) {
      const left = parseCSV(csv, { delimiter, onAmbiguousDelimiter: assert.fail });
      assert.deepEqual(left, right);
      assert.deepEqual(join(left, right, { keys: 'code' }).rows.map(r => r.provenance),
        [{ leftRow: 1, rightRow: 1 }, { leftRow: 2, rightRow: 2 }]);
    }
  }
});

test('auto keeps a working delimiter when a cell line break would change the guess', () => {
  const csv = 'code\tnote\tplace\n\n007\rtail\tfirst\t1\n\n008\tmiddle\t2\n\n009\tlast\t3\n';
  const expected = table([
    { code: '007\rtail', note: 'first', place: '1' },
    { code: '008', note: 'middle', place: '2' },
    { code: '009', note: 'last', place: '3' }
  ]);
  assert.deepEqual(parseCSV(csv, { onAmbiguousDelimiter: assert.fail }), expected);
});
