import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { basename, dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { parseCSV } from '../src/index.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const prefix = '/' + encodeURIComponent(basename(root)) + '/';
const server = spawn(process.env.PYTHON || 'python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], {
  cwd: dirname(root), stdio: ['ignore', 'pipe', 'pipe']
});
const closed = once(server, 'close');
closed.catch(() => {}); // Let the startup race report a spawn failure.
let serverLog = '';
server.stderr.setEncoding('utf8').on('data', chunk => { serverLog += chunk; });
const startup = createInterface({ input: server.stdout });
let browser;

function watchRequests(context) {
  const requests = new Map();
  context.on('request', request => {
    requests.set(request, { method: request.method(), url: request.url() });
  });
  context.on('response', response => { requests.get(response.request()).status = response.status(); });
  context.on('requestfailed', request => { requests.get(request).failure = request.failure()?.errorText; });
  return requests;
}

function verifyRequests(requests, origin) {
  assert.ok(requests.size);
  return [...requests.values()].map(({ method, url, status, failure }) => {
    const { origin: requestOrigin, pathname } = new URL(url);
    assert.equal(requestOrigin, origin, url);
    assert.ok(pathname.startsWith(prefix), url);
    assert.equal(method, 'GET', url);
    assert.equal(status, 200, url);
    assert.equal(failure, undefined, url);
    return { method, path: pathname, status };
  });
}

function watchErrors(page) {
  const consoleErrors = [], pageErrors = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

async function tabTo(page, selector) {
  for (let attempts = 0; attempts < 80; attempts++) {
    if (await page.evaluate(s => document.activeElement.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab could not reach ' + selector);
}

async function sampleFlow(origin, input) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const requests = watchRequests(context);
    const { consoleErrors, pageErrors } = watchErrors(page);
    const activate = async selector => {
      if (input === 'mouse') await page.locator(selector).click();
      else {
        await tabTo(page, selector);
        await page.keyboard.press('Enter');
      }
    };

    await page.goto(origin + prefix);
    assert.equal(await page.locator('#result').isVisible(), false);
    assert.ok((await page.title()).startsWith(await page.locator('h1').textContent()));
    await page.locator('#sample').evaluate(button => {
      button.addEventListener('click', () => {
        performance.mark('sample-activated');
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const banner = document.getElementById('count-banner');
          if (banner.getBoundingClientRect().height > 0 &&
              document.getElementById('input-count').textContent === '12' &&
              document.getElementById('output-count').textContent === '15') {
            performance.mark('sample-result');
          }
        }));
      }, { capture: true, once: true });
    });
    await activate('#sample');
    await page.waitForFunction(() => performance.getEntriesByName('sample-result').length > 0);
    const timings = await page.evaluate(() => {
      const activated = performance.getEntriesByName('sample-activated')[0].startTime;
      const result = performance.getEntriesByName('sample-result')[0].startTime;
      return { navigationToResultMs: Math.round(result), sampleToResultMs: Math.round(result - activated) };
    });
    assert.match(await page.locator('#delta').textContent(), /\+3 extra rows/);

    const key = '#key-chips button';
    assert.match(await page.locator(key).textContent(), /EQ-03/);
    await activate(key);
    assert.match(await page.locator('.tree-root').textContent(), /2 × 3 = 6 joined rows/);
    await activate('[aria-label="Inspect pair E4 / U8"]');
    assert.match(await page.locator('#record-detail').textContent(), /Projector duplicate/);
    assert.match(await page.locator('#record-detail').textContent(), /Workshop B/);
    await activate('#close-record');
    await activate('#repair');
    assert.equal(await page.locator('#output-count').textContent(), '12');
    assert.match(await page.locator('#audit-text').textContent(), /Removed E4/);

    const downloadPromise = page.waitForEvent('download');
    await activate('#download');
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'joined-fixed.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const { columns, rows } = parseCSV(Buffer.concat(chunks).toString('utf8'));
    assert.equal(rows.length, 12);
    assert.equal(rows.filter(row => row.values['left.code'] === 'EQ-03').length, 3);
    assert.ok(columns.includes('__left_row') && columns.includes('__right_row'));
    assert.ok(rows.every(row => row.values.__left_row !== '4'));

    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
    return {
      input,
      ...timings,
      outputBefore: 15,
      outputAfter: 12,
      inspectedPair: 'E4 / U8',
      exportedRows: rows.length,
      consoleErrors,
      pageErrors,
      requests: verifyRequests(requests, origin)
    };
  } finally {
    await context.close();
  }
}

async function checkLegacyEntry(origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const requests = watchRequests(context);
    const { consoleErrors, pageErrors } = watchErrors(page);
    await page.goto(origin + prefix + 'web/');
    await page.waitForURL(origin + prefix, { waitUntil: 'load', timeout: 10_000 });
    assert.equal(await page.locator('#sample').isVisible(), true);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
    return { requests: verifyRequests(requests, origin), consoleErrors, pageErrors };
  } finally {
    await context.close();
  }
}

try {
  const [line] = await Promise.race([
    once(startup, 'line'),
    closed.then(([code]) => { throw new Error('Static server exited with ' + code + '\n' + serverLog); })
  ]);
  const port = / port (\d+) /.exec(line)?.[1];
  assert.ok(port, line);
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  const mouse = await sampleFlow(origin, 'mouse');
  const keyboard = await sampleFlow(origin, 'keyboard');
  const legacyEntry = await checkLegacyEntry(origin);
  await browser.close();
  const serverRequests = serverLog.trim().split('\n').map(line => {
    const [, method, path, status] = /"(\w+) (\S+) HTTP\/[^"]+" (\d+)/.exec(line) ?? [];
    return { method, path, status: Number(status) };
  });
  assert.deepEqual(
    serverRequests.map(request => JSON.stringify(request)).sort(),
    [...mouse.requests, ...keyboard.requests, ...legacyEntry.requests].map(request => JSON.stringify(request)).sort()
  );
  console.log(JSON.stringify({ checks: 3, chromium: browser.version(), prefix, mouse, keyboard, legacyEntry }, null, 2));
} finally {
  await browser?.close();
  startup.close();
  server.kill();
  await closed.catch(() => {});
}
