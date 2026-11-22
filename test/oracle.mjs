import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { table, analyze } from '../src/index.mjs';

const seed = 1971122;
let state = seed;
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const pick = array => array[Math.floor(random() * array.length)];
const cases = [];
for (let i = 0; i < 60; i++) {
  const keys = i % 3 === 0 ? ['k', 'term'] : ['k'];
  const make = side => Array.from({ length: Math.floor(random() * 32) }, () => {
    const row = { k: pick([null, '', 0, 1, 2, 3, '0', '1', '2', '003', '3', ' x ', 'x', 'X', `${side}-only`]) };
    if (keys.length > 1) row.term = pick([null, 'A', 'B', 1, '1']);
    return row;
  });
  cases.push({ id: i, keys, left: make('left'), right: make('right') });
}
cases.push(
  { id: 60, keys: ['k'], left: [], right: [] },
  { id: 61, keys: ['k'], left: [{ k: null }, { k: null }, { k: 'a' }], right: [{ k: null }, { k: 'b' }] },
  { id: 62, keys: ['k'], left: [{ k: 1 }, { k: '1' }, { k: '01' }], right: [{ k: '1' }, { k: 1 }, { k: 1 }] },
  { id: 63, keys: ['k', 'term'], left: [{ k: 'x|y', term: 'z' }, { k: 'x', term: 'y|z' }], right: [{ k: 'x', term: 'y|z' }] }
);
await mkdir(new URL('../results/', import.meta.url), { recursive: true });
await writeFile(new URL('../results/oracle-cases.json', import.meta.url), JSON.stringify({ seed, cases }, null, 2));
const python = process.env.PYTHON ?? 'python3';
const reference = spawnSync(python, [fileURLToPath(new URL('./pandas_oracle.py', import.meta.url))], {
  input: JSON.stringify({ cases }), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024
});
if (reference.error || reference.status !== 0) {
  console.error(JSON.stringify({ status: 'failed', command: `${python} test/pandas_oracle.py`,
    error: reference.error?.message ?? reference.stderr, remedy: 'Set PYTHON to an existing Python interpreter with pandas. Application installation needs npm only.' }, null, 2));
  process.exit(1);
}
const oracle = JSON.parse(reference.stdout);
await writeFile(new URL('../results/oracle-reference.json', import.meta.url), JSON.stringify(oracle, null, 2));
let countMatches = 0, provenanceMatches = 0, groupMatches = 0, groupsCompared = 0, unmatchedMatches = 0;
const failures = [];
const sorted = pairs => pairs.sort((a, b) => a[0] - b[0] || (a[1] ?? -1) - (b[1] ?? -1));
for (const reference of oracle.answers) {
  const c = cases[reference.id];
  const { result, explanation } = analyze(table(c.left, c.keys), table(c.right, c.keys), { keys: c.keys, how: reference.how });
  const check = (name, run) => { try { run(); return true; } catch (e) { failures.push({ id: c.id, how: reference.how, name, message: e.message }); return false; } };
  if (check('count', () => assert.equal(result.rows.length, reference.count))) countMatches++;
  if (check('provenance', () => assert.deepEqual(sorted(result.rows.map(r => [r.provenance.leftRow, r.provenance.rightRow, r.indicator])), sorted(reference.pairs)))) provenanceMatches++;
  const independentGroups = new Map();
  for (const side of ['left', 'right']) for (const g of reference[`${side}Groups`]) {
    const id = JSON.stringify(g.key);
    if (!independentGroups.has(id)) independentGroups.set(id, { key: g.key, leftCount: 0, rightCount: 0, leftRows: [], rightRows: [] });
    Object.assign(independentGroups.get(id), { [`${side}Count`]: g.count, [`${side}Rows`]: g.rows });
  }
  const outputGroups = new Map(reference.outputGroups.map(g => [JSON.stringify(g.key), g.count]));
  for (const [id, g] of independentGroups) g.outputCount = outputGroups.get(id) ?? 0;
  groupsCompared += independentGroups.size;
  const ordered = array => array.sort((a, b) => JSON.stringify(a.key).localeCompare(JSON.stringify(b.key)));
  if (check('groupby counts and rows', () => assert.deepEqual(
    ordered(explanation.groups.map(({ key, leftCount, rightCount, outputCount, leftRows, rightRows }) => ({ key, leftCount, rightCount, leftRows, rightRows, outputCount }))),
    ordered([...independentGroups.values()])))) groupMatches++;
  if (check('unmatched', () => {
    for (const side of ['left', 'right']) {
      const expected = [...independentGroups.values()].filter(g => g[`${side === 'left' ? 'right' : 'left'}Count`] === 0).flatMap(g => g[`${side}Rows`]).sort((a, b) => a - b);
      assert.deepEqual(explanation.unmatched[side].map(r => r.sourceRow).sort((a, b) => a - b), expected);
    }
  })) unmatchedMatches++;
}
const summary = { status: failures.length ? 'failed' : 'passed', seed, generatedTablePairs: cases.length,
  modes: ['inner', 'left'], totalComparisons: oracle.answers.length,
  rowCountMatches: countMatches, provenanceAndIndicatorMatches: provenanceMatches,
  groupbyMatches: groupMatches, distinctKeyGroupsCompared: groupsCompared, unmatchedMatches,
  python: oracle.python, pandas: oracle.pandas, failures };
await writeFile(new URL('../results/oracle-summary.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;
