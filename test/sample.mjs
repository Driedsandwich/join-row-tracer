import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseCSV, analyze, previewRepair, exportRepair } from '../src/index.mjs';

const load = async name => parseCSV(await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const [left, right, zeroLeft, zeroRight] = await Promise.all(['equipment.csv', 'usage.csv', 'leading-zero-left.csv', 'leading-zero-right.csv'].map(load));
const options = { keys: 'code', how: 'inner', metrics: [{ side: 'right', operation: 'sum', column: 'uses' }] };
const { result, explanation } = analyze(left, right, options);
const repair = previewRepair(left, right, { ...options, actions: [{ type: 'deduplicate', side: 'left', keep: 'first' }] });
const zeros = previewRepair(zeroLeft, zeroRight, { keys: 'code', actions: [{ type: 'normalize', side: 'both', rules: ['stripLeadingZeros'] }] });
const eq03 = explanation.groups.find(g => g.key[0] === 'EQ-03');
const fixedEq03 = repair.after.explanation.groups.find(g => g.key[0] === 'EQ-03');
assert.equal(result.rows.length, 15);
assert.deepEqual([eq03.aggregates.at(-1).before, eq03.aggregates.at(-1).after], [3, 6]);
assert.equal(repair.after.result.rows.length, 12); assert.equal(fixedEq03.aggregates.at(-1).after, 3);
assert.deepEqual([zeros.impact.outputBefore, zeros.impact.outputAfter], [0, 2]);
const csv = exportRepair(repair);
await writeFile(new URL('../results/equipment-repaired.csv', import.meta.url), csv.left);
await writeFile(new URL('../results/usage-repaired.csv', import.meta.url), csv.right);
await writeFile(new URL('../results/joined-repaired.csv', import.meta.url), csv.joined);
await writeFile(new URL('../results/repair-audit.json', import.meta.url), JSON.stringify(repair.audit, null, 2) + '\n');
const summary = { status: 'passed', inputRows: [left.rows.length, right.rows.length], outputRows: result.rows.length,
  perKey: explanation.groups.map(({ key, leftCount, rightCount, outputCount }) => ({ key, leftCount, rightCount, outputCount })),
  eq03: { before: eq03.aggregates.at(-1).before, after: eq03.aggregates.at(-1).after, factor: eq03.aggregates.at(-1).factor,
    leftSourceRows: eq03.leftRows, rightSourceRows: eq03.rightRows, sentence: eq03.aggregates.at(-1).sentence },
  deduplication: { outputBefore: repair.impact.outputBefore, outputAfter: repair.impact.outputAfter, eq03UsesAfter: fixedEq03.aggregates.at(-1).after, removedLeftRows: repair.audit[0].removedRows },
  leadingZeros: { outputBefore: zeros.impact.outputBefore, outputAfter: zeros.impact.outputAfter, suspects: zeros.before.suspicions.items.length } };
await writeFile(new URL('../results/sample.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
