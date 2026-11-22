import { asTable, keyColumns, keyValues, keyId } from './table.mjs';

export function planJoin(a, b, options = {}) {
  const left = asTable(a), right = asTable(b);
  const keys = keyColumns(left, right, options.keys);
  const how = options.how ?? 'inner';
  if (!['inner', 'left'].includes(how)) throw new Error('how must be inner or left');
  const groups = new Map();
  for (const [side, t] of [['left', left], ['right', right]]) {
    for (const row of t.rows) {
      const values = keyValues(row, keys[side]), id = keyId(values);
      if (!groups.has(id)) groups.set(id, { id, key: values, left: [], right: [] });
      groups.get(id)[side].push(row);
    }
  }
  let output = 0, leftMatched = 0, rightMatched = 0;
  for (const g of groups.values()) {
    g.outputCount = g.left.length * (g.right.length || (how === 'left' ? 1 : 0));
    output += g.outputCount;
    if (g.left.length && g.right.length) { leftMatched += g.left.length; rightMatched += g.right.length; }
  }
  if (!Number.isSafeInteger(output)) throw new Error('Output count exceeds safe integer range');
  return { left, right, keys, how, groups, counts: {
    leftInput: left.rows.length, rightInput: right.rows.length, output,
    leftMatched, rightMatched,
    leftUnmatched: left.rows.length - leftMatched, rightUnmatched: right.rows.length - rightMatched,
    outputMinusLeft: output - left.rows.length,
    outputPerLeft: left.rows.length ? output / left.rows.length : null
  } };
}

export function materialize(plan, { maxOutputRows = 1_000_000 } = {}) {
  if (!Number.isSafeInteger(maxOutputRows) || maxOutputRows < 0) throw new Error('Invalid maxOutputRows');
  if (plan.counts.output > maxOutputRows) throw new Error(`Join would produce ${plan.counts.output} rows; limit is ${maxOutputRows}`);
  const rows = [];
  // Preserve left input order, then right input order, even for interleaved keys.
  for (const l of plan.left.rows) {
    const g = plan.groups.get(keyId(keyValues(l, plan.keys.left)));
    if (g.right.length) {
      for (const r of g.right) rows.push({ left: l.values, right: r.values,
        provenance: { leftRow: l.sourceRow, rightRow: r.sourceRow }, indicator: 'both' });
    } else if (plan.how === 'left') {
      rows.push({ left: l.values, right: null,
        provenance: { leftRow: l.sourceRow, rightRow: null }, indicator: 'left_only' });
    }
  }
  return { how: plan.how, keys: plan.keys, counts: plan.counts, rows };
}

export function join(left, right, options = {}) { return materialize(planJoin(left, right, options), options); }
