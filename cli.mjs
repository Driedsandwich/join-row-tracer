#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { parseCSV, explain } from './src/index.mjs';

const usage = 'Usage: node cli.mjs explain --json (reads JSON from stdin) or node cli.mjs explain <a.csv> <b.csv> --key <column[,column]> [--how inner|left] [--sum left:column|right:column] [--left-delimiter <name>] [--right-delimiter <name>] --json';

// The same text as JSON.stringify(value, null, 2) plus a newline, in pieces: a report about a million keys is longer
// than the longest string Node can hold.
function* jsonParts(value, indent = '') {
  const inner = indent + '  ';
  if (Array.isArray(value) && value.length) {
    for (let i = 0; i < value.length; i++) {
      // A line break inside JSON text is always layout, never part of a value.
      yield (i ? ',\n' : '[\n') + inner + JSON.stringify(value[i], null, 2).replaceAll('\n', '\n' + inner);
    }
    yield '\n' + indent + ']';
  } else if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
    let first = true;
    for (const [key, item] of Object.entries(value)) {
      yield (first ? '{\n' : ',\n') + inner + JSON.stringify(key) + ': ';
      yield* jsonParts(item, inner);
      first = false;
    }
    yield '\n' + indent + '}';
  } else yield JSON.stringify(value);
}

function* blocks(parts) {
  let block = '';
  for (const part of parts) {
    block += part;
    if (block.length >= 65536) { yield block; block = ''; }
  }
  yield block + '\n';
}

async function readJsonInput() {
  const source = await text(process.stdin);
  let input;
  try { input = JSON.parse(source); }
  catch { throw new Error('Standard input must contain valid JSON'); }
  if (typeof input?.leftCsv !== 'string' || typeof input?.rightCsv !== 'string' ||
      !input.options || typeof input.options !== 'object' || Array.isArray(input.options)) {
    throw new Error('JSON input requires leftCsv and rightCsv strings and an options object');
  }
  return input;
}

async function readFileInput([a, b, ...args]) {
  if (!a || !b) throw new Error(usage);
  const options = {}, keys = []; let json = false;
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (option === '--json') json = true;
    else if (['--key', '--how', '--sum', '--left-delimiter', '--right-delimiter'].includes(option)) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error('Missing option value');
      if (option === '--key') keys.push(...value.split(','));
      else if (option === '--sum') {
        const separator = value.indexOf(':');
        if (separator < 1) throw new Error('--sum requires left:column or right:column');
        options.metrics ??= [];
        options.metrics.push({ side: value.slice(0, separator), column: value.slice(separator + 1), operation: 'sum' });
      } else if (option === '--left-delimiter') options.leftDelimiter = value;
      else if (option === '--right-delimiter') options.rightDelimiter = value;
      else options.how = value;
    } else throw new Error(`Unknown argument: ${option}`);
  }
  if (!json || !keys.length) throw new Error('--key and --json are required');
  options.keys = keys;
  const [leftCsv, rightCsv] = await Promise.all([readFile(a, 'utf8'), readFile(b, 'utf8')]);
  return { leftCsv, rightCsv, options };
}

const warnings = [];
try {
  const [command, ...args] = process.argv.slice(2);
  if (command !== 'explain') throw new Error(usage);
  const fromStdin = args.length === 1 && args[0] === '--json';
  const { leftCsv, rightCsv, options } = fromStdin ? await readJsonInput() : await readFileInput(args);
  const left = parseCSV(leftCsv, {
    delimiter: options.leftDelimiter,
    onAmbiguousDelimiter: name => warnings.push(`Left CSV: Ambiguous CSV. Used ${name}. Set ${fromStdin ? 'options.leftDelimiter' : '--left-delimiter'}.`)
  });
  const right = parseCSV(rightCsv, {
    delimiter: options.rightDelimiter,
    onAmbiguousDelimiter: name => warnings.push(`Right CSV: Ambiguous CSV. Used ${name}. Set ${fromStdin ? 'options.rightDelimiter' : '--right-delimiter'}.`)
  });
  const report = explain(left, right, options);
  await pipeline(Readable.from(blocks(jsonParts(report))), process.stdout, { end: false });
  if (warnings.length) process.stderr.write(warnings.join('\n') + '\n');
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error.message, ...(warnings.length ? { warnings } : {}) }) + '\n');
  process.exitCode = 1;
}
