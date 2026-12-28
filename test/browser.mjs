import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from '../server.mjs';
import { parseCSV } from '../src/index.mjs';

const server = createServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  browser = await chromium.launch({ headless: true, executablePath });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const externalRequests = [], dataUploadRequests = [], pageErrors = [], requests = [];
  await context.route('**/*', async route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin) { externalRequests.push(request.url()); await route.abort(); }
    else { requests.push({ path: new URL(request.url()).pathname, method: request.method() });
      if (!['GET', 'HEAD'].includes(request.method())) dataUploadRequests.push(request.url());
      await route.continue(); }
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  const start = performance.now();
  await page.goto(origin + '/web/core.html');
  for (const [buttonId, message] of [['repair', 'Explain a join first.'], ['download', 'Preview deduplication first.']]) {
    const button = page.locator('#' + buttonId);
    assert.equal(await button.isDisabled(), true);
    const reason = page.locator('#' + await button.getAttribute('aria-describedby'));
    assert.equal(await reason.isVisible(), true);
    assert.equal(await reason.textContent(), message);
  }
  await page.locator('#left-file').setInputFiles(fileURLToPath(new URL('../fixtures/equipment.csv', import.meta.url)));
  await page.locator('#right-file').setInputFiles(fileURLToPath(new URL('../fixtures/usage.csv', import.meta.url)));
  const clickStart = performance.now();
  await page.locator('#run').click();
  await page.waitForFunction(() => document.querySelector('#output-count').textContent === '15' && document.querySelector('#eq03-count').textContent === '6', null, { timeout: 15000 });
  const end = performance.now();
  const report = JSON.parse(await page.locator('#report').textContent());
  assert.equal(report.counts.output, 15);
  assert.equal(await page.locator('#repair-reason').isHidden(), true);
  assert.deepEqual(report.groups.find(g => g.key[0] === 'EQ-03').leftRows, [3, 4]);
  await page.locator('#repair').click();
  assert.equal(await page.locator('#repair-status').textContent(), 'Output rows: 15 → 12');
  assert.equal(await page.locator('#download-reason').isHidden(), true);
  const downloadReady = page.waitForEvent('download');
  await page.locator('#download').click();
  const download = await downloadReady;
  const csv = await readFile(await download.path(), 'utf8');
  assert.equal(parseCSV(csv).rows.length, 5);
  assert.equal(parseCSV(csv).rows.filter(r => r.values.code === 'EQ-03').length, 1);
  // A disconnected browser can recompute from the selected files after modules load.
  await context.setOffline(true);
  await page.locator('#run').click();
  await page.waitForFunction(() => document.querySelector('#output-count').textContent === '15');
  const ambiguous = 'code,note;region;unit\n東京,投影;東;台\n大阪,点検;西;台\n';
  await page.locator('#left-file').setInputFiles({ name: 'equipment.csv', mimeType: 'text/csv', buffer: Buffer.from(ambiguous) });
  await page.locator('#right-file').setInputFiles({ name: 'usage.csv', mimeType: 'text/csv', buffer: Buffer.from('code\n東京\n大阪\n') });
  await page.locator('#run').click();
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Unknown key column'));
  assert.match(await page.locator('#left-delimiter-warning').textContent({ timeout: 1000 }), /used semicolon.*delimiter/i);
  await page.locator('#left-delimiter').selectOption('comma');
  await page.locator('#run').click();
  await page.waitForFunction(() => document.getElementById('output-count').textContent === '2');
  assert.equal(await page.locator('#left-delimiter-warning').textContent(), '');
  assert.deepEqual(externalRequests, []); assert.deepEqual(dataUploadRequests, []); assert.deepEqual(pageErrors, []);
  const summary = { status: 'passed', chromium: browser.version(), executablePath: executablePath ?? 'Playwright default',
    outputRows: report.counts.output, eq03UsageAfter: 6,
    navigationToVerifiedResultSeconds: (end - start) / 1000, clickToVerifiedResultSeconds: (end - clickStart) / 1000,
    timingScope: 'Browser launch excluded. Navigation, loading local modules, selecting both files, clicking and verifying 15 / 6 included. Single run.',
    repairOutputRows: 12, exportedLeftRows: 5, offlineRecompute: 'passed', delimiterOverrideRows: 2,
    externalRequests, dataUploadRequests, pageErrors, requests };
  await writeFile(new URL('../results/browser.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'failed', error: error.stack }, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
