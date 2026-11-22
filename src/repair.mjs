import { asTable, keyColumns, keyValues, keyId } from './table.mjs';
import { normalizeValue, normalizationRules } from './normalize.mjs';
import { explain, analyze } from './explain.mjs';

function deduplicate(t, columns, keep) {
  if (!Array.isArray(columns) || !columns.length || columns.some(c => !t.columns.includes(c))) throw new Error('Invalid deduplication columns');
  if (!['first', 'last'].includes(keep) && !Array.isArray(keep)) throw new Error('keep must be first, last, or an array of selected source rows');
  const selected = Array.isArray(keep) ? new Set(keep) : null;
  if (selected && (selected.size !== keep.length || keep.some(n => !t.rows.some(r => r.sourceRow === n)))) throw new Error('Invalid selected source rows');
  const groups = new Map();
  for (const row of t.rows) {
    const id = keyId(keyValues(row, columns));
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  const retained = new Set();
  for (const group of groups.values()) {
    const choice = selected ? group.filter(r => selected.has(r.sourceRow)) : [];
    if (selected && group.length > 1 && choice.length !== 1) throw new Error('Select exactly one source row per duplicate key');
    retained.add((selected ? (choice[0] ?? group[0]) : keep === 'last' ? group.at(-1) : group[0]).sourceRow);
  }
  return { table: { ...t, rows: t.rows.filter(r => retained.has(r.sourceRow)) },
    removedRows: t.rows.filter(r => !retained.has(r.sourceRow)).map(r => r.sourceRow),
    retainedRows: [...retained] };
}

/** Pure preview. Original tables and record numbers are never changed. */
export function previewRepair(a, b, options = {}) {
  let left = asTable(a), right = asTable(b);
  let keys = keyColumns(left, right, options.keys);
  const before = explain(left, right, options), audit = [];
  for (const action of options.actions ?? []) {
    if (action.type === 'keys') {
      keys = keyColumns(left, right, action.keys);
      audit.push({ type: 'keys', keys });
      continue;
    }
    if (!['deduplicate', 'normalize'].includes(action.type)) throw new Error('Unknown repair action');
    if (!['left', 'right', 'both'].includes(action.side)) throw new Error('Repair side must be left, right, or both');
    for (const side of action.side === 'both' ? ['left', 'right'] : [action.side]) {
      let t = side === 'left' ? left : right;
      const columns = typeof action.columns === 'string' ? [action.columns] : action.columns ?? keys[side];
      if (action.type === 'deduplicate') {
        const result = deduplicate(t, columns, action.keep ?? 'first');
        t = result.table;
        audit.push({ type: action.type, side, columns, keep: action.keep ?? 'first', removedRows: result.removedRows, retainedRows: result.retainedRows });
      } else {
        if (!Array.isArray(action.rules) || !action.rules.length || action.rules.some(r => !normalizationRules.includes(r)) ||
          !Array.isArray(columns) || !columns.length || columns.some(c => !t.columns.includes(c))) throw new Error('Invalid normalization columns or rules');
        const changes = [];
        t = { ...t, rows: t.rows.map(row => {
          const values = { ...row.values };
          for (const column of columns) {
            const old = values[column], next = normalizeValue(old, action.rules);
            if (old !== next) changes.push({ sourceRow: row.sourceRow, column, before: old, after: next });
            Object.defineProperty(values, column, { value: next, enumerable: true, writable: true, configurable: true });
          }
          return { ...row, values };
        }) };
        audit.push({ type: action.type, side, columns, rules: action.rules, changes });
      }
      if (side === 'left') left = t; else right = t;
    }
  }
  const after = analyze(left, right, { ...options, keys });
  return { before, after: { ...after, tables: { left, right } }, audit,
    impact: { outputBefore: before.counts.output, outputAfter: after.explanation.counts.output,
      outputDelta: after.explanation.counts.output - before.counts.output,
      leftUnmatchedBefore: before.counts.leftUnmatched, leftUnmatchedAfter: after.explanation.counts.leftUnmatched,
      rightUnmatchedBefore: before.counts.rightUnmatched, rightUnmatchedAfter: after.explanation.counts.rightUnmatched } };
}
