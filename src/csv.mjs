import Papa from 'papaparse';
import { table, asTable } from './table.mjs';

const delimiterNames = new Map([
  [',', 'comma'], ['\t', 'tab'], ['|', 'pipe'], [';', 'semicolon'],
  [Papa.RECORD_SEP, 'record-separator'], [Papa.UNIT_SEP, 'unit-separator']
]);
const autoSeparators = [...delimiterNames.keys()];

export function parseCSV(text, {
  delimiter, onAmbiguousDelimiter = name => console.warn(`Ambiguous CSV. Used ${name}. Set the delimiter option.`)
} = {}) {
  if (typeof text !== 'string') throw new Error('CSV input must be text');
  const separator = delimiterNames.has(delimiter) ? delimiter : autoSeparators.find(c => delimiterNames.get(c) === delimiter);
  if (delimiter !== undefined && separator === undefined) {
    throw new Error(`CSV delimiter must be one of ${[...delimiterNames.values()].join(', ')}`);
  }
  const source = text.replace(/^\uFEFF/, ''), recordsWithHeader = [], parseErrors = [];
  const parsed = readRecords(source, separator, (data, errors, hasContent) => {
    parseErrors.push(...errors);
    if (hasContent) recordsWithHeader.push(data);
  });
  const errors = [...parseErrors, ...parsed.errors].filter(e => e.code !== 'UndetectableDelimiter');
  if (errors.length) throw new Error(`Invalid CSV: ${errors.map(e => e.message).join('; ')}`);
  const [columns, ...records] = recordsWithHeader;
  if (!validHeader(columns)) throw new Error('CSV requires nonempty, unique headers');
  for (const [i, record] of records.entries()) if (record.length !== columns.length) throw new Error(`CSV record ${i + 1}: expected ${columns.length} fields, got ${record.length}`);
  if (separator === undefined && isAmbiguous(source, parsed.meta.delimiter, columns)) {
    onAmbiguousDelimiter(delimiterNames.get(parsed.meta.delimiter));
  }
  return table(records.map(record => Object.fromEntries(columns.map((c, i) => [c, record[i]]))), columns);
}

function readRecords(source, delimiter, onRecord) {
  let previousCursor = 0;
  // Preserve a quoted empty record (""), which skipEmptyLines would silently remove.
  // Only physically empty lines and the parser's final trailing-newline record are skipped.
  return Papa.parse(source, { ...csvDialect(source, delimiter), header: false, dynamicTyping: false, skipEmptyLines: false,
    step({ data, errors, meta }, parser) {
      let start = previousCursor;
      while (start < meta.cursor && (source[start] === '\r' || source[start] === '\n')) start++;
      previousCursor = meta.cursor;
      onRecord(data, errors, start < meta.cursor, parser);
    }
  });
}

function validHeader(columns) {
  return columns?.length && columns.every(c => c) && new Set(columns).size === columns.length;
}

function isAmbiguous(source, chosen, columns) {
  // A delimiter must actually split the header to count as a candidate.
  let first = columns.length > 1 ? columns : undefined;
  for (const delimiter of autoSeparators) {
    if (delimiter === chosen || !source.includes(delimiter)) continue;
    const alternative = candidateColumns(source, delimiter);
    if (!alternative) continue;
    if (first && (first.length !== alternative.length || first.some((c, i) => c !== alternative[i]))) return true;
    first = alternative;
  }
  return false;
}

function candidateColumns(source, delimiter) {
  let columns;
  // Validate the whole input without retaining another copy of its records.
  const parsed = readRecords(source, delimiter, (record, errors, hasContent, parser) => {
    if (errors.length) parser.abort();
    else if (hasContent) {
      if (!columns && record.length > 1 && validHeader(record)) columns = record;
      else if (!columns || record.length !== columns.length) parser.abort();
    }
  });
  if (parsed && !parsed.errors.length) return columns;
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

function csvDialect(source, requested) {
  if (!source.includes('"')) return { delimiter: requested };
  const { meta: { delimiter, linebreak } } = Papa.parse(source, { delimiter: requested, preview: 1 });
  const newline = recordEnding(source, delimiter);
  // Guess the delimiter again if the sampled newline was wrong.
  if (newline && newline !== linebreak) return { delimiter: requested, newline };
  return { delimiter, newline: linebreak };
}

function recordEnding(source, delimiter) {
  // Track quoted fields when counting line endings in Papa's sample window.
  const sampleEnd = 1024 * 1024;
  let quoted = false, fieldStart = true, newline;
  for (let i = 0; i < source.length && (i < sampleEnd || !newline); i++) {
    const character = source[i];
    if (quoted) {
      if (character === '"') {
        if (source[i + 1] === '"') i++;
        else quoted = false;
      }
      continue;
    }
    if (character === '\n' || character === '\r') {
      const ending = character === '\r' && source[i + 1] === '\n' ? '\r\n' : character;
      // Keep Papa's existing behavior for mixed records, ignoring a trailing CRLF.
      if (newline && newline !== ending) return ending === '\r\n' && i + 2 === source.length ? newline : undefined;
      newline = ending;
      i += ending.length - 1;
    }
    if (fieldStart && character === '"') quoted = true;
    fieldStart = character === delimiter || character === '\r' || character === '\n';
  }
  return newline;
}
