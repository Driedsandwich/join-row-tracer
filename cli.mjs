#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { parseCSV, explain } from './src/index.mjs';

const usage = 'Usage: node cli.mjs explain --json (reads JSON from stdin) or node cli.mjs explain <a.csv> <b.csv> --key <column[,column]> [--how inner|left] [--sum left:column|right:column] --json';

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
    if (args[i] === '--json') json = true;
    else if (['--key', '--how', '--sum'].includes(args[i])) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error('Missing option value');
      if (args[i - 1] === '--key') keys.push(...value.split(','));
      else if (args[i - 1] === '--sum') {
        const separator = value.indexOf(':');
        if (separator < 1) throw new Error('--sum requires left:column or right:column');
        options.metrics ??= [];
        options.metrics.push({ side: value.slice(0, separator), column: value.slice(separator + 1), operation: 'sum' });
      } else options.how = value;
    } else throw new Error(`Unknown argument: ${args[i]}`);
  }
  if (!json || !keys.length) throw new Error('--key and --json are required');
  options.keys = keys;
  const [leftCsv, rightCsv] = await Promise.all([readFile(a, 'utf8'), readFile(b, 'utf8')]);
  return { leftCsv, rightCsv, options };
}

try {
  const [command, ...args] = process.argv.slice(2);
  if (command !== 'explain') throw new Error(usage);
  const { leftCsv, rightCsv, options } = args.length === 1 && args[0] === '--json'
    ? await readJsonInput()
    : await readFileInput(args);
  process.stdout.write(JSON.stringify(explain(parseCSV(leftCsv), parseCSV(rightCsv), options), null, 2) + '\n');
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error.message }) + '\n');
  process.exitCode = 1;
}
