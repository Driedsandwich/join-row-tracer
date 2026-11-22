/** Source rows are 1-based logical data records, excluding the header. */
export function table(records, columns = records.length ? Object.keys(records[0]) : []) {
  if (!Array.isArray(records) || !Array.isArray(columns) || new Set(columns).size !== columns.length ||
      columns.some(c => typeof c !== 'string' || c.length === 0)) throw new Error('Invalid table or columns');
  return {
    columns: [...columns],
    rows: records.map((values, i) => {
      for (const column of columns) {
        if (!Object.hasOwn(values, column)) throw new Error(`Row ${i + 1}: missing column ${column}`);
        const value = values[column];
        if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) {
          throw new Error(`Row ${i + 1}: ${column} must be a scalar or null`);
        }
        if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Non-finite number');
      }
      return { sourceRow: i + 1, values: Object.fromEntries(columns.map(c => [c, values[c]])) };
    })
  };
}

export function asTable(input) {
  if (Array.isArray(input)) return table(input);
  if (!input || !Array.isArray(input.columns) || !Array.isArray(input.rows)) throw new Error('Expected a table');
  const seen = new Set();
  if (new Set(input.columns).size !== input.columns.length) throw new Error('Duplicate columns');
  for (const row of input.rows) {
    if (!Number.isSafeInteger(row.sourceRow) || row.sourceRow < 1 || seen.has(row.sourceRow)) throw new Error('Invalid source row');
    seen.add(row.sourceRow);
    for (const c of input.columns) if (!Object.hasOwn(row.values, c)) throw new Error(`Missing column ${c}`);
  }
  return input;
}

export function keyColumns(left, right, keys) {
  const list = value => typeof value === 'string' ? [value] : value;
  const l = list(keys?.left ?? keys);
  const r = list(keys?.right ?? keys);
  if (!Array.isArray(l) || !l.length || !Array.isArray(r) || l.length !== r.length ||
      new Set(l).size !== l.length || new Set(r).size !== r.length) throw new Error('Specify one or more distinct key columns on both sides');
  for (const [t, columns] of [[left, l], [right, r]]) {
    for (const c of columns) if (!t.columns.includes(c)) throw new Error(`Unknown key column: ${c}`);
  }
  return { left: [...l], right: [...r] };
}

export function keyValues(row, columns) {
  return columns.map(c => {
    const v = row.values[c];
    if (v !== null && typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) {
      throw new Error(`Key ${c} must be a string, finite number, or null`);
    }
    return v;
  });
}

// JSON tuples preserve types and delimiters. null matches null, like pandas merge.
export function keyId(values) { return JSON.stringify(values); }
