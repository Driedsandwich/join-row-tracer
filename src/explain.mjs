import { planJoin, materialize } from './join.mjs';
import { keyId } from './table.mjs';
import { normalizeValue } from './normalize.mjs';

const rules = ['stringify', 'trim', 'caseFold', 'stripLeadingZeros'];
const canonical = key => keyId(key.map(v => normalizeValue(v, rules)));

function suspicionReasons(a, b) {
  const reasons = new Set();
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    let l = a[i], r = b[i];
    if (typeof l !== typeof r) reasons.add('type');
    l = normalizeValue(l, ['stringify']); r = normalizeValue(r, ['stringify']);
    if (l?.trim() !== l || r?.trim() !== r) reasons.add('whitespace');
    l = normalizeValue(l, ['trim']); r = normalizeValue(r, ['trim']);
    if (l !== r && normalizeValue(l, ['caseFold']) === normalizeValue(r, ['caseFold'])) reasons.add('case');
    l = normalizeValue(l, ['caseFold']); r = normalizeValue(r, ['caseFold']);
    if (l !== r && normalizeValue(l, ['stripLeadingZeros']) === normalizeValue(r, ['stripLeadingZeros'])) reasons.add('leading-zeros');
  }
  return [...reasons];
}

function suspicions(plan, limit) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('Invalid maxSuspicions');
  const index = new Map();
  for (const g of plan.groups.values()) {
    const id = canonical(g.key);
    if (!index.has(id)) index.set(id, { left: [], right: [] });
    if (g.left.length) index.get(id).left.push(g);
    if (g.right.length) index.get(id).right.push(g);
  }
  const items = [], seen = new Set();
  let truncated = false;
  outer: for (const g of plan.groups.values()) {
    if (g.left.length && g.right.length) continue;
    const side = g.left.length ? 'left' : 'right';
    for (const candidate of index.get(canonical(g.key))[side === 'left' ? 'right' : 'left']) {
      const l = side === 'left' ? g : candidate, r = side === 'right' ? g : candidate;
      if (l.id === r.id || !l.left.length || !r.right.length) continue;
      const pairId = JSON.stringify([l.id, r.id]);
      if (seen.has(pairId)) continue;
      seen.add(pairId);
      if (items.length >= limit) { truncated = true; break outer; }
      items.push({ leftKey: l.key, rightKey: r.key,
        leftRows: l.left.map(x => x.sourceRow), rightRows: r.right.map(x => x.sourceRow),
        reasons: suspicionReasons(l.key, r.key),
        message: 'Possible formatting mismatch; review before normalizing. No values were changed.' });
    }
  }
  return { items, truncated, limit };
}

function numeric(value, side, column, sourceRow) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value))) return Number(value);
  throw new Error(`Invalid sum value at ${side} row ${sourceRow}, column ${column}`);
}

function aggregate(g, how, metric) {
  const { side, column = null, operation = 'count' } = metric;
  const rows = g[side], sourceRows = rows.map(r => r.sourceRow);
  const before = operation === 'count' ? rows.length : rows.reduce((s, r) => s + numeric(r.values[column], side, column, r.sourceRow), 0);
  const multiplier = side === 'left' ? (g.right.length || (how === 'left' ? 1 : 0)) : g.left.length;
  const after = before * multiplier || 0;
  if (!Number.isFinite(before) || !Number.isFinite(after)) throw new Error('Aggregate exceeds numeric range');
  const factor = before === 0 ? null : (after / before || 0);
  const label = operation === 'count' ? 'row count' : `sum of ${JSON.stringify(column)}`;
  const factorText = factor === null ? 'ratio undefined because the original total is zero' : `${Number(factor.toPrecision(12))}x the original`;
  return { side, operation, column, before, after, factor, sourceRows,
    sentence: `Key ${JSON.stringify(g.key)}: ${side} ${label} changes from ${before} to ${after} (${factorText}); source ${side} rows [${sourceRows.join(', ')}], opposite rows [${g[side === 'left' ? 'right' : 'left'].map(r => r.sourceRow).join(', ')}].` };
}

export function explainPlan(plan, options = {}) {
  const metrics = [{ side: 'left', operation: 'count' }, { side: 'right', operation: 'count' }, ...(options.metrics ?? [])];
  for (const m of metrics) {
    if (!['left', 'right'].includes(m.side) || !['count', 'sum'].includes(m.operation ?? 'count') ||
      (m.operation === 'sum' && !plan[m.side].columns.includes(m.column))) throw new Error('Invalid aggregate metric');
  }
  const groups = [], unmatched = { left: [], right: [] };
  for (const g of plan.groups.values()) {
    const l = g.left.length, r = g.right.length;
    const relationship = !l ? 'right-only' : !r ? 'left-only' : l === 1 && r === 1 ? 'one-to-one' :
      l === 1 ? 'one-to-many' : r === 1 ? 'many-to-one' : 'many-to-many';
    const multiplication = l > 0 && r > 0 && (l > 1 || r > 1);
    const retained = l > 0 && r === 0 && plan.how === 'left';
    const formula = `${l} * ${retained ? 1 : r} = ${g.outputCount}`;
    const retention = retained ? ' The left join keeps each left row once.' : '';
    groups.push({ key: g.key, leftCount: l, rightCount: r, outputCount: g.outputCount,
      leftRows: g.left.map(x => x.sourceRow), rightRows: g.right.map(x => x.sourceRow),
      relationship, multiplication, oneToMany: l === 1 && r > 1, manyToOne: l > 1 && r === 1, manyToMany: l > 1 && r > 1,
      formula, sentence: `Key ${JSON.stringify(g.key)}: ${l} left rows and ${r} right rows produce ${g.outputCount} rows (${formula}; ${relationship}).${retention}`,
      aggregates: metrics.map(m => aggregate(g, plan.how, m)) });
    for (const side of ['left', 'right']) {
      if (g[side === 'left' ? 'right' : 'left'].length) continue;
      for (const row of g[side]) unmatched[side].push({ sourceRow: row.sourceRow, key: g.key, values: row.values,
        disposition: side === 'left' && plan.how === 'left' ? 'retained-with-null-right' : 'excluded' });
    }
  }
  return { schemaVersion: 1, how: plan.how, keys: plan.keys, counts: plan.counts,
    rowNumberConvention: '1-based logical data record, excluding header; preserved through repairs',
    equality: 'Exact typed tuple equality; null matches null; CSV cells are strings',
    groups, unmatched, suspicions: suspicions(plan, options.maxSuspicions ?? 200) };
}

/** Counts and explanations without allocating joined output rows. */
export function explain(left, right, options = {}) { return explainPlan(planJoin(left, right, options), options); }

export function analyze(left, right, options = {}) {
  const plan = planJoin(left, right, options);
  return { result: materialize(plan, options), explanation: explainPlan(plan, options) };
}
