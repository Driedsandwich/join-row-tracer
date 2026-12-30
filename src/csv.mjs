import Papa from 'papaparse';
import { table, asTable } from './table.mjs';

const delimiterNames = new Map([
  [',', 'comma'], ['\t', 'tab'], ['|', 'pipe'], [';', 'semicolon'],
  [Papa.RECORD_SEP, 'record-separator'], [Papa.UNIT_SEP, 'unit-separator']
]);
const autoSeparators = [...delimiterNames.keys()];

/**
 * @param {unknown} text
 * @param {{ delimiter?: string, onAmbiguousDelimiter?: (name: string) => void }} [options]
 */
export function parseCSV(text, {
  delimiter, onAmbiguousDelimiter = name => console.warn(`Ambiguous CSV. Used ${name}. Set the delimiter option.`)
} = {}) {
  if (typeof text !== 'string') throw new Error('CSV input must be text');
  const separator = delimiterNames.has(delimiter) ? delimiter : autoSeparators.find(c => delimiterNames.get(c) === delimiter);
  if (delimiter !== undefined && separator === undefined) {
    throw new Error(`CSV delimiter must be one of ${[...delimiterNames.values()].join(', ')}`);
  }
  // Papa strips a leading BOM too. Its cursors must index the same text we inspect.
  const source = text.replace(/^\uFEFF+/, '');
  const dialect = csvDialect(source, separator);
  let parsed = collectRecords(dialect);
  let usedOriginal = false;
  if (dialect.source !== source) {
    const original = collectRecords({ source, delimiter: separator, newline: undefined });
    const changedDelimiter = original.records.length > 0 && original.meta.delimiter !== parsed.meta.delimiter;
    if (validHeader(original.columns) && !original.errors.length && original.badRecord === -1 &&
        (changedDelimiter || !validHeader(parsed.columns) || parsed.errors.length || parsed.badRecord !== -1 ||
          splitsSingleColumnText(original, parsed))) {
      // An alternate line ending can be cell text or padding accepted by Papa.
      parsed = original;
      usedOriginal = true;
    }
  }
  const { columns, records, errors, badRecord, meta } = parsed;
  if (separator === undefined && columns && (errors.length || badRecord !== -1) &&
      source.includes('\r') && source.includes('\n')) {
    // The wrong separator can hide a quote and make a cell's newline look like a record boundary.
    for (const alternative of autoSeparators) {
      if (alternative === meta.delimiter || !source.includes(alternative + '"')) continue;
      if (csvDialect(source, alternative).newline === meta.linebreak) continue;
      const fields = candidateColumns(source, alternative);
      if (fields && !isAmbiguous(source, alternative, fields)) return parseCSV(text, { delimiter: alternative });
    }
  }
  if (errors.length) throw new Error(`Invalid CSV: ${errors.map(e => e.message).join('; ')}`);
  if (!validHeader(columns)) throw new Error('CSV requires nonempty, unique headers');
  if (badRecord !== -1) throw new Error(`CSV record ${badRecord + 1}: expected ${columns.length} fields, got ${records[badRecord].length}`);
  if (separator === undefined && isAmbiguous(source, meta.delimiter, columns, usedOriginal)) {
    onAmbiguousDelimiter(delimiterNames.get(meta.delimiter));
  }
  return table(records.map(record => Object.fromEntries(columns.map((c, i) => [c, record[i]]))), columns);
}

function collectRecords(dialect) {
  const rows = [], parseErrors = [];
  const parsed = readRecords(dialect, (data, errors, hasContent) => {
    parseErrors.push(...errors);
    if (hasContent) rows.push(data);
  });
  const [columns, ...records] = rows;
  return {
    columns,
    records,
    errors: [...parseErrors, ...parsed.errors].filter(e => e.code !== 'UndetectableDelimiter'),
    badRecord: columns ? records.findIndex(row => row.length !== columns.length) : -1,
    meta: parsed.meta
  };
}

function splitsSingleColumnText(original, normalized) {
  return original.columns.length === 1 && normalized.columns.length === 1 &&
    original.columns[0] === normalized.columns[0] && normalized.records.length > original.records.length &&
    original.records.some(([value]) => /[^\r\n][\r\n]+[^\r\n]/.test(value));
}

function readRecords({ source, delimiter, newline }, onRecord) {
  let previousCursor = 0;
  // Preserve a quoted empty record (""), which skipEmptyLines would silently remove.
  // Only physically empty lines and the parser's final trailing-newline record are skipped.
  return Papa.parse(source, { delimiter, newline, header: false, dynamicTyping: false, skipEmptyLines: false,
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

function isAmbiguous(source, chosen, columns, usedOriginal = false) {
  // A delimiter must actually split the header to count as a candidate.
  let first = columns.length > 1 ? columns : undefined;
  for (const delimiter of autoSeparators) {
    if (delimiter === chosen || !source.includes(delimiter)) continue;
    const alternative = candidateColumns(source, delimiter, usedOriginal);
    if (!alternative) continue;
    if (first && (first.length !== alternative.length || first.some((c, i) => c !== alternative[i]))) return true;
    first = alternative;
  }
  return false;
}

/** @returns {string[] | undefined} */
function candidateColumns(source, delimiter, usedOriginal = false) {
  let columns;
  // Validate the whole input without retaining another copy of its records.
  const dialect = usedOriginal ? { source, delimiter, newline: undefined } : csvDialect(source, delimiter);
  const parsed = readRecords(dialect, (record, errors, hasContent, parser) => {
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
  if (!source.includes('\r')) return { source, delimiter: requested, newline: '\n' };
  if (!source.includes('\n')) return { source, delimiter: requested, newline: '\r' };
  if (requested !== undefined || !source.includes('"')) {
    return { delimiter: requested, ...recordEnding(source, requested) };
  }
  const { meta: { delimiter, linebreak } } = Papa.parse(source, { preview: 1 });
  const input = recordEnding(source, delimiter);
  if (input.source === source && input.newline === linebreak) return { delimiter, ...input };
  // A corrected record boundary can change the auto guess. Always scan the original
  // text with the final delimiter so a quoted cell never inherits a rewritten newline.
  const { meta } = Papa.parse(input.source, { newline: input.newline, preview: 1 });
  if (meta.delimiter !== delimiter) return { delimiter: meta.delimiter, ...recordEnding(source, meta.delimiter) };
  return { delimiter, ...input };
}

function recordEnding(source, delimiter) {
  // Papa accepts one record ending. Convert only differing, unquoted boundaries
  // to the first one, leaving uniform inputs and all cell text intact.
  const parts = [];
  let quoted = false, fieldStart = true, newline, start = 0;
  for (let i = 0; i < source.length; i++) {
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
      newline ??= ending;
      if (ending !== newline) {
        parts.push(source.slice(start, i), newline);
        start = i + ending.length;
      }
      i += ending.length - 1;
    }
    if (fieldStart && character === '"') quoted = true;
    fieldStart = character === delimiter || character === '\r' || character === '\n';
  }
  if (parts.length) {
    parts.push(source.slice(start));
    source = parts.join('');
  }
  return { source, newline };
}
