import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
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
