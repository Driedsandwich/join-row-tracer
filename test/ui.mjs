import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from '../server.mjs';
import { parseCSV } from '../src/index.mjs';
import { sample } from '../web/sample.mjs';

const server=createServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const evidence=new URL('../files/screens/',import.meta.url);
await mkdir(evidence,{recursive:true});
const passed=[], external=[], uploads=[], errors=[], consoleErrors=[], requests=[];
let browser;
const check=async(name,fn)=>{ await fn(); passed.push(name); console.log(`PASS ${name}`); };
const screenshot=async(page,name)=>{ await page.evaluate(()=>document.fonts.ready); await page.screenshot({path:new URL(name,evidence).pathname}); };
// Reach controls by actual Tab presses. Never use locator.click/focus in keyboard flows.
async function tabTo(page, selector) {
  for(let i=0;i<150;i++) {
    if(await page.evaluate(selector=>document.activeElement?.matches(selector),selector)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab could not reach ${selector}`);
}
async function activate(page,selector,key='Enter') { await tabTo(page,selector); await page.keyboard.press(key); }
async function noOverflow(page) { assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'No horizontal page overflow'); }
async function disabledReason(page, selector, message) {
  const control = page.locator(selector);
  assert.equal(await control.isDisabled(), true);
  const reason = page.locator(`#${await control.getAttribute('aria-describedby')}`);
  assert.equal(await reason.isVisible(), true);
  assert.match(await reason.textContent(), message);
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { nodes: [node] } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
    assert.equal(node.properties.find(property => property.name === 'disabled').value.value, true);
    assert.match(node.description.value, message);
  } finally {
    await cdp.detach();
  }
}
async function upload(page,side,text,filename=`${side}.csv`) {
  await page.locator(`#${side}-file`).setInputFiles({name:filename,mimeType:'text/csv',buffer:Buffer.from(text)});
  await page.waitForFunction(side=>!document.getElementById(`${side}-key`).disabled,side);
}
async function loadPair(page,left,right,lkey='code',rkey='code') {
  await page.goto(origin); await upload(page,'left',left); await upload(page,'right',right);
  await page.locator('#left-key').selectOption(lkey); await page.locator('#right-key').selectOption(rkey);
  await activate(page,'#run');
}
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  const context=await browser.newContext({acceptDownloads:true,reducedMotion:'reduce'});
  await context.route('**/*',async route=>{
    const request=route.request(); const url=new URL(request.url());
    if(url.origin!==origin){external.push(request.url());await route.abort();}
    else {requests.push({path:url.pathname,method:request.method()});if(!['GET','HEAD'].includes(request.method())) uploads.push(request.url());await route.continue();}
  });
  context.on('page',page=>{
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
  });
  await check('Bundled sample is exactly the supplied CSV fixtures',async()=>{
    for(const [side,name] of [['left','equipment'],['right','usage']]) assert.equal(sample[side],await readFile(new URL(`../fixtures/${name}.csv`,import.meta.url),'utf8'));
  });
  for(const [width,height] of [[1440,900],[390,844]]) {
    const page=await context.newPage(); await page.setViewportSize({width,height});
    await check(`${width}: initial guidance, names, locks, privacy, no invented count`,async()=>{
      await page.goto(origin);
      assert.equal(await page.locator('#result').isVisible(),false);
      for(const selector of ['#left-key','#right-key','#run','#download']) assert.equal(await page.locator(selector).isDisabled(),true);
      assert.match(await page.locator('.trust').textContent(),/Free to use. No uploads. No sign-up./);
      assert.match(await page.locator('#join-hint').textContent(),/Load both CSVs/);
      assert.match(await page.locator('#export-hint').textContent(),/Join your files and make a repair/);
      assert.ok(await page.locator('#status').getAttribute('aria-live'));
      await tabTo(page,'#sample');
      assert.equal(await page.locator('#sample').evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
      await noOverflow(page); await screenshot(page,`01-initial-${width}x${height}.png`);
    });
    await check(`${width}: keyboard-only sample → count → key → pair → source → repair → download`,async()=>{
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#input-count').textContent(),'12');
      assert.equal(await page.locator('#output-count').textContent(),'15');
      assert.match(await page.locator('#delta').textContent(),/\+3 extra rows/);
      assert.equal(await page.locator('#cause').isVisible(),false);
      if (width === 1440) await page.evaluate(()=>scrollTo(0,0));
      await screenshot(page,`02-joined-${width}x${height}.png`);
      // Focus moved to the banner as the result appeared. Space opens it.
      assert.equal(await page.locator('#count-banner').evaluate(e=>e===document.activeElement),true);
      await page.keyboard.press('Space');
      assert.equal(await page.locator('#count-banner').getAttribute('aria-expanded'),'true');
      assert.match(await page.locator('.tree-root').textContent(),/2 × 3 = 6 joined rows/);
      assert.equal(await page.locator('.matrix [data-pair]').count(),6);
      assert.deepEqual(await page.locator('.tree-branches [data-side="left"]').allTextContents(),['E3EQ-03','E4EQ-03']);
      assert.deepEqual(await page.locator('.tree-branches [data-side="right"]').allTextContents(),['U7EQ-03','U8EQ-03','U9EQ-03']);
      await noOverflow(page);
      await page.locator('#result').scrollIntoViewIfNeeded();
      if(width===390) await page.locator('#cause').scrollIntoViewIfNeeded();
      await screenshot(page,`03-cause-${width}x${height}.png`);
      await page.screenshot({path:new URL(`03-cause-full-${width}.png`,evidence).pathname,fullPage:true});
      await activate(page,'[aria-label="Inspect pair E4 / U8"]');
      assert.match(await page.locator('#record-detail').textContent(),/Projector duplicate/);
      assert.match(await page.locator('#record-detail').textContent(),/Workshop B/);
      await noOverflow(page);
      await screenshot(page,`04-source-${width}x${height}.png`);
      await activate(page,'#close-record');
      await activate(page,'#repair');
      assert.equal(await page.locator('#output-count').textContent(),'12');
      assert.match(await page.locator('#repair-status').textContent(),/15 → 12/);
      assert.match(await page.locator('#audit-text').textContent(),/Removed E4/);
      assert.equal(await page.locator('#download').isEnabled(),true);
      await noOverflow(page);
      await page.locator('#repair-done').scrollIntoViewIfNeeded();
      await screenshot(page,`05-fixed-${width}x${height}.png`);
      const downloadEvent=page.waitForEvent('download');
      await activate(page,'#download');
      const download=await downloadEvent;
      assert.equal(download.suggestedFilename(),'joined-fixed.csv');
      const csv=await readFile(await download.path(),'utf8');
      const table=parseCSV(csv);
      assert.equal(table.rows.length,12);
      assert.equal(table.rows.filter(r=>r.values['left.code']==='EQ-03').length,3);
      assert.ok(table.columns.includes('__left_row')&&table.columns.includes('__right_row'));
      assert.ok(!table.rows.some(r=>r.values.__left_row==='4'));
      await writeFile(new URL(`../results/ui-export-${width}.csv`,import.meta.url),csv);
    });
    await check(`${width}: keyboard undo and offline sample recompute`,async()=>{
      await activate(page,'#undo');
      assert.equal(await page.locator('#output-count').textContent(),'15');
      assert.equal(await page.locator('#download').isDisabled(),true);
      await context.setOffline(true); await activate(page,'#sample');
      assert.equal(await page.locator('#output-count').textContent(),'15');
      await context.setOffline(false);
    });
    await page.close();
  }
  const page=await context.newPage(); await page.setViewportSize({width:390,height:844});
  await check('Disabled setup controls identify the missing file or key, then clear their reasons',async()=>{
    await page.goto(origin);
    await disabledReason(page, '#left-key', /^Load the equipment CSV first\.$/);
    await disabledReason(page, '#right-key', /^Load the usage CSV first\.$/);
    await disabledReason(page, '#run', /^Load both CSVs\.$/);
    await disabledReason(page, '#download', /Join your files and make a repair/);
    await upload(page, 'left', sample.left);
    assert.equal(await page.locator('#left-key-reason').isHidden(), true);
    await disabledReason(page, '#run', /^Load the usage CSV first\.$/);
    await upload(page, 'right', sample.right);
    await disabledReason(page, '#run', /^Choose both keys first\.$/);
    await page.locator('#right-key').selectOption('code');
    await disabledReason(page, '#run', /^Choose the equipment key first\.$/);
    await page.locator('#left-key').selectOption('code');
    assert.equal(await page.locator('#run').isEnabled(), true);
    assert.equal(await page.locator('#run-reason').isHidden(), true);
  });
  await check('Empty results explain disabled inspection, repair and export',async()=>{
    await loadPair(page, 'code\n', 'code\n');
    await activate(page, '#count-banner');
    await disabledReason(page, '#group-key', /Load CSVs with data rows/);
    await disabledReason(page, '#keep', /No duplicate equipment keys to remove/);
    await disabledReason(page, '#repair', /No duplicate equipment keys to remove/);
    await disabledReason(page, '#download', /Join CSVs with data rows/);
    await noOverflow(page);
  });
  await check('Own files: separate key choices, correct readiness, no stale export',async()=>{
    await page.goto(origin); await upload(page,'left',sample.left,'equipment.csv');
    assert.equal(await page.locator('#right-key').isDisabled(),true);
    assert.equal(await page.locator('#run').isDisabled(),true);
    await upload(page,'right',sample.right,'usage.csv');
    assert.equal(await page.locator('#run').isDisabled(),true);
    assert.equal(await page.locator('#result').isVisible(),false);
    await tabTo(page,'#left-key'); await page.keyboard.press('c'); await page.keyboard.press('Enter');
    await tabTo(page,'#right-key'); await page.keyboard.press('c'); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#run').isEnabled(),true);
    await screenshot(page,'06-own-files-390x844.png');
    await activate(page,'#run'); assert.equal(await page.locator('#output-count').textContent(),'15');
    await page.locator('#left-key').selectOption('name');
    assert.equal(await page.locator('#result').isVisible(),false);
    assert.equal(await page.locator('#download').isDisabled(),true);
  });
  await check('Change keys reduces rows, enables real export, and Undo restores old keys',async()=>{
    await loadPair(page,'code,unique\nx,1\nx,2\n','code,id\nx,1\nx,2\n');
    assert.equal(await page.locator('#output-count').textContent(),'4');
    await activate(page,'#change-key');
    await page.locator('#left-key').selectOption('unique'); await page.locator('#right-key').selectOption('id');
    await activate(page,'#run'); assert.equal(await page.locator('#output-count').textContent(),'2');
    assert.equal(await page.locator('#download').isEnabled(),true);
    await activate(page,'#undo'); assert.equal(await page.locator('#output-count').textContent(),'4');
    assert.equal(await page.locator('#left-key').inputValue(),'code'); assert.equal(await page.locator('#right-key').inputValue(),'code');
  });
  await check('Joining twice with the same settings preserves the repaired result and export',async()=>{
    await loadPair(page,'code,unique\nx,1\nx,2\n','code,id\nx,1\nx,2\n');
    await activate(page,'#change-key');
    await page.locator('#left-key').selectOption('unique');
    await page.locator('#right-key').selectOption('id');
    await page.locator('#run').click();
    assert.equal(await page.locator('#download').isEnabled(),true);
    await page.locator('#run').click();
    assert.equal(await page.locator('#output-count').textContent(),'2');
    assert.equal(await page.locator('#download').isEnabled(),true,'Repeat join keeps the key repair export');
    await activate(page,'#undo');
    assert.equal(await page.locator('#output-count').textContent(),'4');

    await page.goto(origin); await activate(page,'#sample');
    await activate(page,'#repair');
    await page.locator('#run').click();
    assert.equal(await page.locator('#output-count').textContent(),'12','Repeat join keeps deduplicated equipment');
    assert.equal(await page.locator('#download').isEnabled(),true);
    await activate(page,'#undo');
    assert.equal(await page.locator('#output-count').textContent(),'15');
  });
  await check('Joining again after exporting announces the current join result',async()=>{
    await page.goto(origin); await activate(page,'#sample');
    await activate(page,'#repair');
    const download=page.waitForEvent('download');
    await activate(page,'#download'); await download;
    const status=page.locator('#status');
    assert.match(await status.innerText(),/^Exported 12 joined rows/);
    await activate(page,'#run');
    const count=await page.locator('#output-count').innerText();
    const message=await status.innerText();
    assert.ok(message.includes(` → ${count} joined rows`),message);
  });
  await check('Lost rows: leading zeros, surrounding spaces and case point to source records',async()=>{
    await loadPair(page,'code,name\n001,Zero\n x ,Space\nabc,Case\n','code,event\n1,One\nx,Two\nABC,Three\n');
    assert.equal(await page.locator('#output-count').textContent(),'0');
    assert.match(await page.locator('#delta').textContent(),/3 fewer rows/);
    await activate(page,'#count-banner');
    for(const [value,reason] of [['0','Leading zeros'],['1','Spaces before or after'],['2','Uppercase and lowercase']]) {
      await page.locator('#group-key').selectOption(value);
      assert.match(await page.locator('#suspicions').textContent(),new RegExp(reason));
      assert.match(await page.locator('#suspicions').textContent(),/Values have not been changed/);
    }
    await noOverflow(page); await page.locator('#cause').scrollIntoViewIfNeeded();
    await screenshot(page,'07-formatting-390x844.png');
  });
  await check('Changing the keys and join mode reports the previous actual output count',async()=>{
    const equipment='code,serial\nx,1\nx,2\ny,3\n';
    const usage='code,serial\nx,1\nz,4\n';
    for (const [previous, next, before, after] of [['inner','left','2','3'],['left','inner','3','1']]) {
      await loadPair(page,equipment,usage);
      if (previous==='left') {
        await page.locator('#how').selectOption(previous);
        await activate(page,'#run');
      }
      assert.equal(await page.locator('#output-count').textContent(),before);
      await activate(page,'#change-key');
      await page.locator('#left-key').selectOption('serial');
      await page.locator('#right-key').selectOption('serial');
      await page.locator('#how').selectOption(next);
      await activate(page,'#run');
      assert.equal(await page.locator('#output-count').textContent(),after);
      assert.equal(await page.locator('#repair-status').textContent(),`After repair: ${before} → ${after} joined rows`);
      await activate(page,'#undo');
      assert.equal(await page.locator('#output-count').textContent(),before);
      assert.equal(await page.locator('#how').inputValue(),previous);
    }
  });
  await check('Net-zero changes still reveal added and lost rows separately',async()=>{
    await loadPair(page,'code\nx\nx\n','code\nx\ny\n');
    assert.equal(await page.locator('#output-count').textContent(),'2');
    assert.match(await page.locator('#delta').textContent(),/Same total, changed rows/);
    assert.match(await page.locator('#count-context').textContent(),/1 extra match. 1 usage row missing/);
    assert.equal(await page.locator('#key-chips button').count(),2);
  });
  await check('Keep-all-equipment mode retains unmatched records and labels them',async()=>{
    await loadPair(page,'code\nx\ny\n','code\nx\n');
    await page.locator('#how').selectOption('left'); await activate(page,'#run');
    assert.equal(await page.locator('#output-count').textContent(),'2');
    assert.match(await page.locator('#count-context').textContent(),/1 equipment-only row kept/);
    await activate(page,'#count-banner'); assert.match(await page.locator('#trace-content').textContent(),/1 equipment-only row kept/);
  });
  await check('Malformed input clears old results; header-only and blank files explain next steps',async()=>{
    await page.locator('#left-file').setInputFiles({name:'broken.csv',mimeType:'text/csv',buffer:Buffer.from('code,name\nx\n')});
    await page.waitForFunction(()=>!document.getElementById('error').hidden);
    assert.match(await page.locator('#error').textContent(),/Choose a CSV with one header row/);
    assert.equal(await page.locator('#result').isVisible(),false); assert.equal(await page.locator('#run').isDisabled(),true);
    await loadPair(page,'code\n','code\n'); await activate(page,'#count-banner');
    assert.equal(await page.locator('#output-count').textContent(),'0');
    assert.match(await page.locator('#tree-content').textContent(),/Both CSVs contain headers only/);
    await page.locator('#right-file').setInputFiles({name:'empty.csv',mimeType:'text/csv',buffer:Buffer.from('')});
    await page.waitForFunction(()=>!document.getElementById('error').hidden);
    assert.match(await page.locator('#error').textContent(),/nonempty, unique headers/);
  });
  await check('Imported markup stays text and long keys do not overflow',async()=>{
    const key='<img src=x onerror=alert(1)>'+ 'Long'.repeat(35);
    await loadPair(page,`code,name\n${key},<script>\n`,`code,event\n${key},Test\n`);
    await activate(page,'#count-banner');
    assert.equal(await page.locator('#tree-content img').count(),0);
    assert.match(await page.locator('.tree-root').textContent(),/<img/);
    await noOverflow(page);
  });
  await check('Large key groups paginate real source records and pairs',async()=>{
    await loadPair(page,'code\nx\nx\n','code\n'+'x\n'.repeat(35));
    assert.equal(await page.locator('#output-count').textContent(),'70');
    await activate(page,'#count-banner');
    assert.equal(await page.locator('.tree-branches [data-side="right"]').count(),30);
    await disabledReason(page, '[data-branch="right"][data-step="-1"]', /^First page of records\.$/);
    await disabledReason(page, '#previous-pairs', /^First page of pairs\.$/);
    await activate(page,'[data-branch="right"][data-step="1"]');
    assert.match(await page.locator('.tree-branches').textContent(),/U35/);
    await disabledReason(page, '[data-branch="right"][data-step="1"]', /^Last page of records\.$/);
    await activate(page,'#next-pairs');
    assert.match(await page.locator('#trace-content').textContent(),/Pairs 31–60 of 70/);
    await activate(page,'#next-pairs');
    await disabledReason(page, '#next-pairs', /^Last page of pairs\.$/);
    await activate(page,'[aria-label="Inspect pair E2 / U35"]');
    assert.match(await page.locator('#record-detail').textContent(),/U35/);
    await noOverflow(page);
  });
  await check('Deduplication keeps the remaining source and pairs visible after paging',async()=>{
    await loadPair(page,'code\n'+'x\n'.repeat(31),'code\n'+'x\n'.repeat(9));
    await activate(page,'#count-banner');
    await activate(page,'[data-branch="left"][data-step="1"]');
    await activate(page,'#next-pairs');
    await page.locator('#keep').selectOption('last');
    await activate(page,'#repair');
    assert.equal(await page.locator('#output-count').textContent(),'9');
    assert.equal(await page.locator('.tree-branches [data-side="left"][data-row="31"]').count(),1);
    assert.deepEqual(await page.locator('#trace-content [data-pair]').allTextContents(),
      Array.from({length:9},(_,i)=>'E31/U'+(i+1)));
  });
  await check('Deduplication resets only trace pages that ran out of records',async()=>{
    const equipment = 'code,description\nspare,unmatched\n' +
      Array.from({length:34}, (_, i) => `north,equipment ${i + 1}\n`).join('');
    const usage = 'code,description\n' +
      Array.from({length:36}, (_, i) => `north,usage ${i + 1}\n`).join('');
    await loadPair(page,equipment,usage);
    await page.locator('#count-banner').click();
    const advanceLeft = page.locator('[data-branch="left"][data-step="1"]');
    const advanceRight = page.locator('[data-branch="right"][data-step="1"]');
    await advanceLeft.click();
    await advanceRight.click();
    await page.locator('#next-pairs').click();
    await page.locator('#next-pairs').click();
    await page.locator('#keep').selectOption('first');
    await page.locator('#repair').click();
    assert.equal(await page.locator('#output-count').textContent(),'36');
    assert.equal(await page.locator('.tree-branches [data-side="left"][data-row="2"]').count(),1);
    assert.equal(await page.locator('.tree-branches [data-side="right"][data-row="31"]').count(),1);
    assert.equal(await page.locator('#trace-content [data-pair]').first().textContent(),'E2/U1');
    await page.locator('#trace-content [data-pair]').first().click();
    assert.match(await page.locator('#record-detail').textContent(),/equipment 1.*usage 1/);
    await page.locator('#close-record').click();
    await page.locator('#undo').click();
    assert.equal(await page.locator('#output-count').textContent(),'1224');
  });
  await check('Last-record repair preserves the selected source identity',async()=>{
    await page.goto(origin); await activate(page,'#sample');
    await page.locator('#keep').selectOption('last'); await activate(page,'#repair');
    assert.match(await page.locator('#audit-text').textContent(),/Removed E3/);
    await activate(page,'[aria-label="Inspect pair E4 / U7"]');
    assert.match(await page.locator('#record-detail').textContent(),/Projector duplicate/);
  });
  await check('Keyboard key shortcut opens its cause and source record',async()=>{
    await page.goto(origin); await activate(page,'#sample');
    await activate(page,'#key-chips button');
    assert.equal(await page.locator('#cause').isVisible(),true);
    assert.equal(await page.locator('#group-key').evaluate(e=>e===document.activeElement),true);
    await activate(page,'.tree-branches [data-side="left"][data-row="3"]');
    assert.match(await page.locator('#record-detail').textContent(),/Projector/);
    assert.match(await page.locator('#record-detail').textContent(),/Room A/);
  });
  await check('CSV drop loads local records and invalidates the old join',async()=>{
    await page.evaluate(text=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([text],'dropped.csv',{type:'text/csv'}));
      document.getElementById('left-drop').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));
    },'code,name\nx,Dropped\n');
    await page.waitForFunction(()=>document.getElementById('left-info').textContent.includes('dropped.csv — 1 row'));
    assert.equal(await page.locator('#result').isVisible(),false);
    assert.equal(await page.locator('#left-key').inputValue(),'');
    assert.equal(await page.locator('#run').isDisabled(),true);
  });
  await check('100,000-row result fits both supported viewports',async()=>{
    await loadPair(page,'code\n'+'x\n'.repeat(5),'code\n'+'x\n'.repeat(20000));
    assert.equal(await page.locator('#output-count').textContent(),'100000');
    for(const [width,height] of [[390,844],[1440,900]]) {
      await page.setViewportSize({width,height}); await noOverflow(page);
      const bounds=await page.locator('#count-banner').boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);
    }
  });
  await check('Delimiter controls keep the auto guess and recover missing keys or a failed import', async()=>{
    await page.goto(origin);
    await upload(page, 'left', 'code,note;region;unit\n東京,投影;東;台\n大阪,点検;西;台\n');
    assert.deepEqual(await page.locator('#left-key option').allTextContents(), ['Choose key', 'code,note', 'region', 'unit']);
    assert.match(await page.locator('#left-delimiter-warning').textContent({timeout: 1000}), /used semicolon.*delimiter/i);
    await upload(page, 'right', 'code\tevent\n東京\t貸出\n大阪\t返却');
    await page.locator('#right-delimiter').selectOption('tab');
    await page.waitForFunction(()=>!document.getElementById('right-key').disabled);
    await page.locator('#right-key').selectOption('code');
    await page.locator('#left-delimiter').selectOption('comma');
    await page.waitForFunction(()=>[...document.getElementById('left-key').options].some(option=>option.value==='code'));
    assert.equal(await page.locator('#left-delimiter-warning').textContent(), '');
    assert.equal(await page.locator('#right-key').inputValue(), 'code');
    await page.locator('#left-key').selectOption('code');
    await page.locator('#run').click();
    assert.equal(await page.locator('#output-count').textContent(), '2');

    await page.locator('#left-delimiter').selectOption('');
    const source = 'code,note|region|unit\n' + '東京,投影|東|台\n'.repeat(10) + '大阪,点検\n';
    await page.evaluate(text=>{
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], 'pipe.csv', {type: 'text/csv'}));
      document.getElementById('left-drop').dispatchEvent(new DragEvent('drop', {bubbles: true, dataTransfer: transfer}));
    }, source);
    await page.waitForFunction(()=>document.getElementById('error').textContent.includes('record 11'));
    assert.equal(await page.locator('#download').isDisabled(), true);
    await page.locator('#left-delimiter').selectOption('comma');
    await page.waitForFunction(()=>!document.getElementById('left-key').disabled);
    assert.equal(await page.locator('#error').isHidden(), true);
    await page.locator('#left-key').selectOption('code');
    await page.locator('#run').click();
    assert.equal(await page.locator('#output-count').textContent(), '11');
    await noOverflow(page);

    await page.locator('#sample').click();
    for (const side of ['left', 'right']) {
      assert.equal(await page.locator(`#${side}-delimiter`).inputValue(), '');
      assert.equal(await page.locator(`#${side}-delimiter-warning`).textContent(), '');
    }
    assert.equal(await page.locator('#output-count').textContent(), '15');
  });
  await check('No external requests, uploads, page errors or console errors',async()=>{
    assert.deepEqual(external,[]); assert.deepEqual(uploads,[]); assert.deepEqual(errors,[]); assert.deepEqual(consoleErrors,[]);
  });
  const summary={status:'passed',checks:passed.length,passed,chromium:browser.version(),viewports:[{width:1440,height:900},{width:390,height:844}],externalRequestCount:external.length,uploadRequestCount:uploads.length,pageErrors:errors,consoleErrors,localRequestCount:requests.length,uniqueLocalPaths:[...new Set(requests.map(r=>r.path))],keyboardMethod:'Tab / Enter / Space / native select keys; no click or programmatic focus in sample flow',reducedMotion:true};
  await writeFile(new URL('../results/ui.json',import.meta.url),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
} catch(error) {
  console.error(error);process.exitCode=1;
  await writeFile(new URL('../results/ui.json',import.meta.url),JSON.stringify({status:'failed',passed,error:error.stack,external,uploads,errors,consoleErrors},null,2)+'\n');
} finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
