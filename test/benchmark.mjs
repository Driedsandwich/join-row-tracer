import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
import { table, join, explain } from '../src/index.mjs';

const n = 10_000, distinctKeys = 2_500;
const left = table(Array.from({ length: n }, (_, i) => ({ code: `K-${i % distinctKeys}`, name: `Equipment ${i}` })));
const right = table(Array.from({ length: n }, (_, i) => ({ code: `K-${i % distinctKeys}`, uses: 1 })));
// Input creation and explicit GC are outside the timed interval; no warmup is hidden.
global.gc?.();
const baseline = process.memoryUsage(), start = performance.now();
const result = join(left, right, { keys: 'code' });
const joinEnd = performance.now(), afterJoin = process.memoryUsage();
const report = explain(left, right, { keys: 'code', metrics: [{ side: 'right', operation: 'sum', column: 'uses' }] });
const explainEnd = performance.now(), afterExplain = process.memoryUsage();
assert.equal(result.rows.length, 40_000); assert.equal(report.counts.output, 40_000);
assert.equal(report.groups.length, distinctKeys);
assert.equal(report.groups[0].aggregates.at(-1).after, 16);
const mib = bytes => Number((bytes / 1024 / 1024).toFixed(3));
const mem = x => ({ heapUsedMiB: mib(x.heapUsed), rssMiB: mib(x.rss), externalMiB: mib(x.external) });
const summary = { status: 'passed', node: process.version, platform: `${process.platform}/${process.arch}`,
  cpu: os.cpus()[0].model, leftRows: n, rightRows: n, distinctKeys, rowsPerKeyPerSide: 4, outputRows: result.rows.length,
  joinSeconds: (joinEnd - start) / 1000, explainSeconds: (explainEnd - joinEnd) / 1000,
  totalSeconds: (explainEnd - start) / 1000, memory: {
    baseline: mem(baseline), afterJoin: mem(afterJoin), afterExplain: mem(afterExplain),
    retainedHeapDeltaMiB: mib(afterExplain.heapUsed - baseline.heapUsed),
    rssDeltaMiB: mib(afterExplain.rss - baseline.rss), processLifetimePeakRssMiB: process.resourceUsage().maxRSS / 1024
  }, method: 'One cold run, inputs already allocated, join and explain measured separately with index construction included in each. Both results remain live. Memory snapshots are not operation-specific peaks; maxRSS covers the whole Node process.' };
await writeFile(new URL('../results/benchmark.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
