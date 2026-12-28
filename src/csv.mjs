import Papa from 'papaparse';
import { table, asTable } from './table.mjs';

export function parseCSV(text) {
  if (typeof text !== 'string') throw new Error('CSV input must be text');
  const source = text.replace(/^\uFEFF/, ''), recordsWithHeader = [], parseErrors = [];
  let previousCursor = 0;
  // Preserve a quoted empty record (""), which skipEmptyLines would silently remove.
  // Only physically empty lines and the parser's final trailing-newline record are skipped.
  const parsed = Papa.parse(source, { header: false, dynamicTyping: false, skipEmptyLines: false,
    // The parser's sampled guess can end inside a long quoted cell and count its line breaks.
    newline: firstRecordEnding(source),
    step({ data, errors, meta }) {
      const raw = source.slice(previousCursor, meta.cursor);
      previousCursor = meta.cursor;
      parseErrors.push(...errors);
      if (raw.replace(/[\r\n]/g, '') !== '') recordsWithHeader.push(data);
    }
  });
  const errors = [...parseErrors, ...parsed.errors].filter(e => e.code !== 'UndetectableDelimiter');
  if (errors.length) throw new Error(`Invalid CSV: ${errors.map(e => e.message).join('; ')}`);
  const [columns, ...records] = recordsWithHeader;
  if (!columns?.length || columns.some(c => !c) || new Set(columns).size !== columns.length) throw new Error('CSV requires nonempty, unique headers');
  for (const [i, record] of records.entries()) if (record.length !== columns.length) throw new Error(`CSV record ${i + 1}: expected ${columns.length} fields, got ${record.length}`);
  return table(records.map(record => Object.fromEntries(columns.map((c, i) => [c, record[i]]))), columns);
}

export function tableToCSV(input, { escapeFormulae = false } = {}) {
  const t = asTable(input);
  return Papa.unparse({ fields: t.columns, data: t.rows.map(r => t.columns.map(c => r.values[c] ?? '')) }, { newline: '\r\n', quotes: true, escapeFormulae });
}

export function joinedToCSV(result, leftColumns, rightColumns, { escapeFormulae = false } = {}) {
  const fields = ['__left_row', '__right_row', '__indicator', ...leftColumns.map(c => `left.${c}`), ...rightColumns.map(c => `right.${c}`)];
  const data = result.rows.map(r => [r.provenance.leftRow, r.provenance.rightRow, r.indicator,
    ...leftColumns.map(c => r.left[c]), ...rightColumns.map(c => r.right?.[c] ?? null)]);
  return Papa.unparse({ fields, data }, { newline: '\r\n', quotes: true, escapeFormulae });
}

export function exportRepair(preview, options = {}) {
  const { left, right } = preview.after.tables;
  return { left: tableToCSV(left, options), right: tableToCSV(right, options),
    joined: joinedToCSV(preview.after.result, left.columns, right.columns, options) };
}

function firstRecordEnding(source) {
  let quoted = false, fieldStart = true;
  // Papa's auto-detected separators can all introduce a quoted field.
  const separators = [',', '\t', '|', ';', Papa.RECORD_SEP, Papa.UNIT_SEP];
  for (let i = 0; i < source.length; i++) {
    const character = source[i];
    if (quoted) {
      if (character === '"') {
        if (source[i + 1] === '"') i++;
        else quoted = false;
      }
      continue;
    }
    if (character === '\n') return '\n';
    if (character === '\r') return source[i + 1] === '\n' ? '\r\n' : '\r';
    if (fieldStart && character === '"') quoted = true;
    fieldStart = separators.includes(character);
  }
  return undefined;
}
