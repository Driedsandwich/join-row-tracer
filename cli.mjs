#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseCSV, explain } from './src/index.mjs';

try {
  const [command, a, b, ...args] = process.argv.slice(2);
  if (command !== 'explain' || !a || !b) throw new Error('Usage: node cli.mjs explain <a.csv> <b.csv> --key <column[,column]> [--how inner|left] [--sum left:column|right:column] --json');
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
  const [l, r] = await Promise.all([readFile(a, 'utf8'), readFile(b, 'utf8')]);
  process.stdout.write(JSON.stringify(explain(parseCSV(l), parseCSV(r), options), null, 2) + '\n');
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error.message }) + '\n');
  process.exitCode = 1;
}
