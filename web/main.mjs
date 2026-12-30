import { parseCSV, analyze, previewRepair, exportRepair } from '../src/index.mjs';
import { sample } from './sample.mjs';

const $ = id => document.getElementById(id);
document.title = `${$('product-name').textContent} — follow every row`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const label = key => key.map(v => v === null ? '(empty)' : String(v) === '' ? '(blank)' : String(v)).join(' / ');
const id = (side, row) => `${side === 'left' ? 'E' : 'U'}${row}`;
const name = side => side === 'left' ? 'equipment' : 'usage';
const plural = (count, singular, multiple = singular + 's') => count === 1 ? singular : multiple;
const inputs = { left: null, right: null };
const files = { left: null, right: null };
const versions = { left: 0, right: 0 };
const loading = new Set();
let current = null, repair = null, lastJoin = null, selected = 0, isSample = false, pairPage = 0, branchPages = { left: 0, right: 0 }, repairUndoOptions = null;
const options = () => ({ keys: { left: [$('left-key').value], right: [$('right-key').value] }, how: $('how').value, maxOutputRows: 100_000 });
const say = message => { $('status').textContent = message; };
const fail = message => { $('error').hidden = false; $('error').textContent = message; };
const clearError = () => { $('error').hidden = true; $('error').textContent = ''; };
const sameOptions = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function syncReady() {
  const both = inputs.left && inputs.right;
  const ready = both && $('left-key').value && $('right-key').value;
  for (const side of ['left', 'right']) {
    const reason = $(`${side}-key-reason`);
    reason.hidden = Boolean(inputs[side]);
    reason.textContent = inputs[side] ? '' : loading.has(side) ? 'Wait for this CSV to load.' : `Load the ${name(side)} CSV first.`;
  }
  $('run').disabled = !ready;
  const reason = $('run-reason');
  reason.hidden = Boolean(ready);
  if (ready) reason.textContent = '';
  else if (loading.size) reason.textContent = 'Wait for the CSV to load.';
  else if (!inputs.left && !inputs.right) reason.textContent = 'Load both CSVs.';
  else if (!both) reason.textContent = `Load the ${inputs.left ? 'usage' : 'equipment'} CSV first.`;
  else {
    const missing = ['left', 'right'].filter(side => !$(`${side}-key`).value);
    reason.textContent = `Choose ${missing.length === 2 ? 'both keys' : `the ${name(missing[0])} key`} first.`;
  }
  $('join-hint').textContent = !both ? 'Load both CSVs, then choose the columns that identify the same item.' : !ready ? 'Choose an equipment key and a usage key to enable Join CSVs.' : 'Ready. Join CSVs to count the matches and trace each source row.';
  $('before-title').textContent = ready ? 'Your files are ready to join.' : 'Your row count starts with a join.';
  $('before-text').textContent = ready ? 'Press Join CSVs. Your current result will appear here.' : both ? 'Choose the key columns above, then press Join CSVs.' : 'Try the sample to see a complete join, or load your own CSVs above.';
  $('mode-hint').textContent = $('how').value === 'left' ? 'Keep equipment rows even when no usage row matches.' : 'Only exact key matches are joined.';
}
function invalidate({ forget = false } = {}) {
  current = null; repair = null;
  if (forget) lastJoin = null;
  $('before').hidden = false;
  $('result').hidden = true; $('cause').hidden = true;
  $('record-detail').hidden = true;
  $('repair-controls').hidden = true; $('repair-done').hidden = true;
  $('download').disabled = true;
  $('export-hint').textContent = 'Join your files and make a repair to enable export.';
  document.body.classList.remove('has-result');
  syncReady();
}
function setInput(side, table, filename, key = '') {
  loading.delete(side);
  inputs[side] = { table, filename };
  $(`${side}-info`).textContent = `${filename} — ${table.rows.length} ${plural(table.rows.length, 'row')}`;
  const select = $(`${side}-key`);
  select.replaceChildren(new Option('Choose key', ''));
  for (const column of table.columns) select.add(new Option(column, column));
  select.disabled = false; select.value = key;
}
async function loadFile(side, file) {
  if (!file) return;
  files[side] = file;
  const version = ++versions[side];
  clearError(); isSample = false;
  const notice = $(`${side}-delimiter-warning`);
  notice.textContent = '';
  loading.add(side);
  inputs[side] = null;
  $(`${side}-key`).disabled = true;
  $(`${side}-key`).replaceChildren(new Option('Reading CSV…', ''));
  $(`${side}-info`).textContent = `Reading ${file.name}…`;
  invalidate({ forget: true });
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('This file is larger than 5 MB. Choose a smaller CSV.');
    const text = await file.text();
    if (versions[side] !== version) return;
    let warning = '';
    const table = parseCSV(text, {
      delimiter: $(`${side}-delimiter`).value || undefined,
      onAmbiguousDelimiter: name => { warning = `Used ${name}. Change Delimiter.`; }
    });
    if (table.rows.length > 20_000) throw new Error('This file has more than 20,000 rows. Choose a smaller CSV.');
    setInput(side, table, file.name);
    notice.textContent = warning;
    invalidate({ forget: true });
    say(table.rows.length ? `${file.name} loaded: ${table.rows.length} ${plural(table.rows.length, 'row')}. Choose its key column.` : `${file.name} has headers but no data rows. You can inspect an empty join or choose another CSV.`);
  } catch (error) {
    if (versions[side] !== version) return;
    loading.delete(side);
    inputs[side] = null;
    $(`${side}-key`).replaceChildren(new Option('Choose key', ''));
    $(`${side}-info`).textContent = 'File not loaded.';
    syncReady();
    fail(`${file.name} could not be loaded. ${error.message} Check the delimiter. Choose a CSV with one header row and the same number of cells in each record.`);
  }
}
for (const side of ['left', 'right']) {
  $(`${side}-file`).addEventListener('change', event => loadFile(side, event.target.files[0]));
  $(`${side}-delimiter`).addEventListener('change', () => loadFile(side, files[side]));
  const zone = $(`${side}-drop`);
  zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('dragging'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragging'));
  zone.addEventListener('drop', event => { event.preventDefault(); zone.classList.remove('dragging'); const file = event.dataTransfer.files[0]; $(`${side}-file`).value = ''; loadFile(side, file); });
  $(`${side}-key`).addEventListener('change', () => { clearError(); invalidate(); say('Key changed. Press Join CSVs to calculate the new result.'); });
}
$('how').addEventListener('change', () => { clearError(); invalidate(); say('Row selection changed. Press Join CSVs to calculate the result.'); });

function runJoin({ fromSample = false } = {}) {
  clearError();
  if (!inputs.left || !inputs.right || !$('left-key').value || !$('right-key').value) return;
  const opts = options();
  if (repair && current && sameOptions(current.options, opts)) {
    const { rightInput, output } = current.analysis.explanation.counts;
    say(`${rightInput} usage rows → ${output} joined rows. The repair is still applied. Export fixed CSV is ready.`);
    $('count-banner').focus();
    return;
  }
  try {
    repair = null;
    repairUndoOptions = null;
    if (lastJoin && !sameOptions(lastJoin.options.keys, opts.keys)) {
      repairUndoOptions = lastJoin.options;
      repair = previewRepair(inputs.left.table, inputs.right.table, { ...opts, keys: lastJoin.options.keys, actions: [{ type: 'keys', keys: opts.keys }] });
      repair.previousOutput = lastJoin.output;
    }
    current = { left: inputs.left.table, right: inputs.right.table, options: opts, analysis: repair?.after ?? analyze(inputs.left.table, inputs.right.table, opts) };
    chooseDefault();
    render();
    setExpanded(false);
    const c = current.analysis.explanation.counts;
    lastJoin = { options: opts, output: c.output };
    say(`${fromSample ? 'Sample loaded and joined. ' : ''}${c.rightInput} usage rows → ${c.output} joined rows. Press the result to inspect the causes.`);
    $('count-banner').focus();
  } catch (error) { invalidate(); fail(`Join could not finish. ${error.message}. Check the key columns or choose smaller CSVs, then join again.`); }
}
$('run').addEventListener('click', () => runJoin());
$('sample').addEventListener('click', () => {
  versions.left++; versions.right++;
  invalidate({ forget: true }); clearError(); isSample = true;
  for (const side of ['left', 'right']) {
    files[side] = null;
    $(`${side}-file`).value = '';
    $(`${side}-delimiter`).value = '';
    $(`${side}-delimiter-warning`).textContent = '';
    setInput(side, parseCSV(sample[side]), `${name(side)}.csv`, 'code');
  }
  $('how').value = 'inner'; syncReady(); runJoin({ fromSample: true });
});
function chooseDefault() {
  const groups = current.analysis.explanation.groups;
  selected = groups.findIndex(g => g.leftCount > 1 && g.rightCount > 0);
  if (selected < 0) selected = groups.findIndex(g => !g.leftCount || !g.rightCount);
  if (selected < 0) selected = 0;
  pairPage = 0; branchPages = { left: 0, right: 0 };
}
function setExpanded(open, focus = false) {
  $('cause').hidden = !open;
  $('count-banner').setAttribute('aria-expanded', String(open));
  $('expand-hint').textContent = open ? 'Hide the cause tree ↑' : 'Show the cause tree ↓';
  if (open && focus) { $('group-key').focus(); }
}
$('count-banner').addEventListener('click', () => setExpanded($('cause').hidden));
$('collapse').addEventListener('click', () => { setExpanded(false); $('count-banner').focus(); });
$('group-key').addEventListener('change', event => { selected = Number(event.target.value); pairPage = 0; branchPages = { left: 0, right: 0 }; renderTree(); say(`Showing source rows for key ${label(current.analysis.explanation.groups[selected].key)}.`); });

function render() {
  const report = current.analysis.explanation, c = report.counts;
  $('before').hidden = true; $('result').hidden = false;
  document.body.classList.add('has-result');
  $('result-origin').textContent = repair ? 'After repair' : isSample ? 'Sample data, joined now' : 'Current data';
  $('input-count').textContent = c.rightInput;
  $('output-count').textContent = c.output;
  const delta = c.output - c.rightInput;
  const added = report.groups.reduce((sum, g) => sum + (g.rightCount ? Math.max(0, g.outputCount - g.rightCount) : 0), 0);
  const lost = c.rightUnmatched, retained = current.options.how === 'left' ? c.leftUnmatched : 0;
  $('delta').textContent = delta > 0 ? `⚠ +${delta} extra rows` : delta < 0 ? `⚠ ${-delta} fewer rows` : added || lost ? '⚠ Same total, changed rows' : '✓ No extra rows';
  $('count-banner').classList.toggle('balanced', !delta && !added && !lost);
  $('count-banner').classList.toggle('large-count', c.output >= 1000 || c.rightInput >= 1000);
  $('count-context').textContent = `${added} extra ${plural(added, 'match', 'matches')}. ${lost} usage ${plural(lost, 'row')} missing.${retained ? ` ${retained} equipment-only ${plural(retained, 'row')} kept.` : ''}${c.leftUnmatched ? ` ${c.leftUnmatched} equipment ${plural(c.leftUnmatched, 'row')} ${plural(c.leftUnmatched, 'has', 'have')} no usage match.` : ''}`;
  const interesting = report.groups.map((g,i) => ({g,i})).filter(({g}) => g.leftCount > 1 && g.rightCount || !g.leftCount || !g.rightCount);
  $('key-chips').replaceChildren();
  for (const {g,i} of interesting.slice(0, 8)) {
    const button = document.createElement('button'); button.type = 'button';
    button.textContent = `${label(g.key)}: ${g.rightCount && !g.leftCount ? `${g.rightCount} missing` : g.rightCount ? `+${g.outputCount - g.rightCount} rows` : 'no usage match'} ↓`;
    button.addEventListener('click', () => { selected = i; pairPage = 0; branchPages = { left: 0, right: 0 }; renderTree(); setExpanded(true, true); });
    $('key-chips').append(button);
  }
  if (interesting.length > 8) { const p = document.createElement('span'); p.textContent = `${interesting.length - 8} more keys in the tree`; $('key-chips').append(p); }
  $('group-key').replaceChildren(...report.groups.map((g,i) => new Option(label(g.key), i)));
  $('group-key').disabled = !report.groups.length;
  $('group-key').value = String(selected);
  renderTree(); renderRepair();
}
function sourceButton(side, row, key) {
  return `<button type="button" class="source-button" data-side="${side}" data-row="${row}" aria-label="Inspect ${name(side)} record ${id(side,row)}"><b>${id(side,row)}</b>${esc(label(key))}</button>`;
}
function bindSourceButtons(container) {
  container.querySelectorAll('[data-row]').forEach(button => button.addEventListener('click', () => showRecords([{ side: button.dataset.side, row: Number(button.dataset.row) }])));
}
function pageButton(attributes, text, reasonId, reason) {
  return `<div><button type="button" ${attributes}${reason ? ` disabled aria-describedby="${reasonId}"` : ''}>${text}</button>${reason ? `<p class="control-reason" id="${reasonId}">${reason}</p>` : ''}</div>`;
}
function renderBranch(g, side) {
  const rows = g[`${side}Rows`];
  if (branchPages[side] * 30 >= rows.length) branchPages[side] = 0;
  const start = branchPages[side] * 30;
  const end = Math.min(start + 30, rows.length);
  const records = `${name(side)} records`;
  const attributes = `class="source-button" data-branch="${side}"`;
  return `<div class="branch">
    <h3>${g[`${side}Count`]} ${name(side)} ${plural(g[`${side}Count`], 'row')}</h3>
    <div class="source-buttons">${rows.slice(start, end).map(row => sourceButton(side,row,g.key)).join('') || '<p>No matching records</p>'}</div>
    ${rows.length > 30 ? `<p>Records ${start + 1}–${end} of ${rows.length}</p><div class="pager">
      ${pageButton(`${attributes} data-step="-1"`, `Previous ${records}`, `previous-${side}-reason`, start === 0 ? 'First page of records.' : '')}
      ${pageButton(`${attributes} data-step="1"`, `Next ${records}`, `next-${side}-reason`, end === rows.length ? 'Last page of records.' : '')}
    </div>` : ''}
  </div>`;
}
function renderTree() {
  const report = current.analysis.explanation, g = report.groups[selected];
  $('group-key').value = String(selected);
  $('record-detail').hidden = true;
  if (!g) {
    $('tree-content').innerHTML = '<div class="no-match"><h3>No source records to match.</h3><p>Both CSVs contain headers only. Load CSVs with data rows, then join again.</p></div>';
    $('group-note').textContent = 'Load CSVs with data rows to inspect keys.';
    $('suspicions').hidden = true; return;
  }
  const extra = g.rightCount ? Math.max(g.outputCount - g.rightCount, 0) : 0;
  $('group-note').textContent = `${selected + 1} of ${report.groups.length} keys`;
  const status = extra ? `⚠ +${extra} extra rows from this key` : !g.leftCount ? `⚠ ${g.rightCount} usage rows have no equipment match` : !g.rightCount ? '⚠ No matching usage key' : '✓ One equipment match per usage row';
  const leftRows = new Set(g.leftRows);
  const pairs = current.analysis.result.rows.filter(row => leftRows.has(row.provenance.leftRow));
  $('tree-content').innerHTML = `
    <div class="tree-root"><p class="root-delta">${esc(status)}</p><h3><span class="mono">${esc(label(g.key))}</span> <span aria-hidden="true">→</span> ${g.outputCount} joined rows</h3><p>${g.leftCount} × ${g.rightCount || (current.options.how === 'left' && g.leftCount ? 1 : 0)} = ${g.outputCount} joined rows. ${g.rightCount} original usage rows.</p></div>
    <div class="tree-branches">${['left','right'].map(side => renderBranch(g, side)).join('')}</div>
    <div id="trace-content"></div>`;
  bindSourceButtons($('tree-content'));
  $('tree-content').querySelectorAll('[data-branch]').forEach(button=>button.addEventListener('click',()=>{ branchPages[button.dataset.branch]+=Number(button.dataset.step); renderTree(); $('tree-content').querySelector(`[data-side="${button.dataset.branch}"]`)?.focus(); }));
  renderPairs(g, pairs);
  renderSuspicions(g);
}
function renderPairs(g, pairs) {
  const matching = pairs.filter(p => p.provenance.rightRow !== null);
  const region = $('trace-content');
  if (!pairs.length) {
    region.innerHTML = '<div class="no-match"><h3>0 matching pairs</h3><p>These rows are left out of the joined CSV. Inspect the source keys above, or choose another key.</p></div>'; return;
  }
  if (!matching.length) {
    region.innerHTML = `<div class="no-match"><h3>${pairs.length} equipment-only ${plural(pairs.length, 'row')} kept</h3><p>All equipment rows is selected. These rows have empty usage cells.</p></div>`; return;
  }
  const small = matching.length <= 36 && g.leftCount <= 6 && g.rightCount <= 8;
  const pageSize = 30;
  if (pairPage * pageSize >= matching.length) pairPage = 0;
  const start = pairPage * pageSize;
  const visible = small ? matching : matching.slice(start, start + pageSize);
  const pairButton = (p, index) => `<button type="button" data-pair="${index}" aria-label="Inspect pair ${id('left',p.provenance.leftRow)} / ${id('right',p.provenance.rightRow)}">${id('left',p.provenance.leftRow)}/${id('right',p.provenance.rightRow)}</button>`;
  region.innerHTML = `<div class="trace"><div><h3>Trace all ${matching.length} matching pairs</h3><p>Every pair becomes a row in the joined CSV.</p><p>Select a pair to read its two original records.</p><p class="matching-pairs">${visible.map(p=>`${id('left',p.provenance.leftRow)}/${id('right',p.provenance.rightRow)}`).join(', ')}</p></div><div class="matrix-region" tabindex="0" role="region" aria-label="Matching pairs">${small ? `<table class="matrix"><caption class="sr-only">Equipment records by usage records</caption><thead><tr><th scope="col">E / U</th>${g.rightRows.map(r=>`<th scope="col">U${r}</th>`).join('')}</tr></thead><tbody>${g.leftRows.map(l=>`<tr><th scope="row">E${l}</th>${g.rightRows.map(r=>{ const index=matching.findIndex(p=>p.provenance.leftRow===l && p.provenance.rightRow===r); return `<td>${pairButton(matching[index],index)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>` : `<div class="source-buttons">${visible.map((p,i)=>pairButton(p,start+i)).join('')}</div><p>Pairs ${start+1}–${Math.min(start+pageSize,matching.length)} of ${matching.length}</p><div class="pager">
      ${pageButton('id="previous-pairs"', 'Previous pairs', 'previous-pairs-reason', start === 0 ? 'First page of pairs.' : '')}
      ${pageButton('id="next-pairs"', 'Next pairs', 'next-pairs-reason', start + pageSize >= matching.length ? 'Last page of pairs.' : '')}
    </div>`}</div></div>`;
  region.querySelectorAll('[data-pair]').forEach(button => button.addEventListener('click', () => { const p=matching[Number(button.dataset.pair)].provenance; showRecords([{ side:'left', row:p.leftRow },{ side:'right', row:p.rightRow }]); }));
  for (const [button,increment] of [['previous-pairs',-1],['next-pairs',1]]) if ($(button)) $(button).addEventListener('click',()=>{ pairPage+=increment; renderPairs(g,pairs); $('trace-content').querySelector('[data-pair]').focus(); });
}
function renderSuspicions(g) {
  const report = current.analysis.explanation;
  const suspects = report.suspicions.items.filter(s=>JSON.stringify(s.leftKey)===JSON.stringify(g.key) || JSON.stringify(s.rightKey)===JSON.stringify(g.key));
  const target = $('suspicions');
  target.hidden = !suspects.length && !report.suspicions.truncated;
  if (target.hidden) return;
  const reasons = { 'whitespace':'Spaces before or after the key', 'case':'Uppercase and lowercase letters', 'leading-zeros':'Leading zeros', 'type':'Different value types' };
  target.innerHTML = `<h3>⚠ Possible formatting differences</h3><p>These keys look similar. Check the records before changing your CSV.</p>${suspects.map(s=>`<div class="suspicion"><p><span class="mono">${esc(JSON.stringify(s.leftKey[0]))}</span> and <span class="mono">${esc(JSON.stringify(s.rightKey[0]))}</span></p><p>${s.reasons.map(r=>reasons[r]||r).map(esc).join('. ')}. Values have not been changed.</p><div class="source-buttons">${s.leftRows.slice(0,30).map(row=>sourceButton('left',row,s.leftKey)).join('')}${s.rightRows.slice(0,30).map(row=>sourceButton('right',row,s.rightKey)).join('')}</div>${s.leftRows.length>30 || s.rightRows.length>30 ? '<p>First 30 candidate records per file shown. Choose either key above to inspect all its records.</p>' : ''}</div>`).join('')}${report.suspicions.truncated ? '<p>Only the first 200 possible key pairs are shown here. Use a smaller CSV to inspect more.</p>' : ''}`;
  bindSourceButtons(target);
}
function showRecords(refs) {
  const target = $('record-detail');
  const columns = refs.map(({side,row})=> {
    const table = current[side];
    const source = table.rows.find(r=>r.sourceRow===row);
    return `<div class="record-column"><h4>${esc(inputs[side].filename)} / ${id(side,row)}</h4><dl class="cell-list">${table.columns.map(c=>`<dt>${esc(c)}</dt><dd>${source.values[c] === '' ? '(empty cell)' : esc(source.values[c])}</dd>`).join('')}</dl></div>`;
  }).join('');
  target.innerHTML = `<div class="detail-heading"><h3>Original source ${refs.length===1?'record':'records'}</h3><button id="close-record" class="quiet" type="button">Close records</button></div><div class="record-columns ${refs.length===1?'single':''}">${columns}</div>`;
  const previous = document.activeElement;
  target.hidden = false; target.focus();
  $('close-record').addEventListener('click',()=>{ target.hidden = true; if (previous?.isConnected) previous.focus(); });
  say(`Showing original ${refs.map(r=>id(r.side,r.row)).join(' and ')} records.`);
}
function repairPreview() {
  return previewRepair(inputs.left.table, inputs.right.table, { ...current.options, actions:[{type:'deduplicate',side:'left',keep:$('keep').value}] });
}
function renderRepair() {
  const groups = current.analysis.explanation.groups;
  const duplicates = groups.some(g=>g.leftCount>1);
  $('repair-controls').hidden = !!repair;
  $('repair-done').hidden = !repair;
  if (!repair) {
    $('repair').disabled = !duplicates;
    $('keep').disabled = !duplicates;
    if (duplicates) {
      const preview = repairPreview(), removed = preview.audit[0].removedRows;
      $('repair-plan').textContent = `Removes ${removed.length} equipment record${removed.length===1?'':'s'}: ${removed.slice(0,20).map(r=>`E${r}`).join(', ')}${removed.length>20?'…':''}. ${preview.impact.outputBefore} → ${preview.impact.outputAfter} joined rows. Review records: other cells may differ.`;
    } else $('repair-plan').textContent = 'No duplicate equipment keys to remove. Change keys to review a different join.';
  } else {
    const before = repair.previousOutput ?? repair.impact.outputBefore;
    $('repair-status').textContent = `After repair: ${before} → ${repair.impact.outputAfter} joined rows`;
    const dedup = repair.audit.find(a=>a.type==='deduplicate');
    $('audit-text').textContent = dedup ? `Removed ${dedup.removedRows.map(r=>`E${r}`).join(', ')}. Kept the ${dedup.keep} record for each equipment key. Original files are unchanged.` : 'Joined again with your new key or row selection. Original files are unchanged.';
  }
  $('download').disabled = !repair;
  const exportHint = $('export-hint');
  if (repair) exportHint.textContent = `Downloads ${repair.after.result.rows.length} joined rows with original record references.`;
  else if (duplicates) exportHint.textContent = 'Remove duplicate equipment keys or change keys and join again to enable export.';
  else if (inputs.left.table.columns.length > 1 || inputs.right.table.columns.length > 1) {
    exportHint.textContent = 'Change keys and join again to enable export.';
  } else if (!groups.length) exportHint.textContent = 'Join CSVs with data rows, then make a repair.';
  else exportHint.textContent = 'Export requires duplicate keys to remove or another key to join on.';
}
$('keep').addEventListener('change', renderRepair);
$('repair').addEventListener('click', () => {
  clearError();
  try {
    repair = repairPreview();
    repairUndoOptions = current.options;
    const key = current.analysis.explanation.groups[selected]?.key;
    current = { ...current, left: repair.after.tables.left, right: repair.after.tables.right, analysis: repair.after };
    selected = Math.max(0,current.analysis.explanation.groups.findIndex(g=>JSON.stringify(g.key)===JSON.stringify(key)));
    render(); setExpanded(true);
    say(`${$('repair-status').textContent}. ${$('audit-text').textContent} Export fixed CSV is ready.`);
    $('download').focus({preventScroll:true});
  } catch(error) { fail(`Repair could not finish. ${error.message}. Change the key or the record to keep, then try again.`); }
});
$('change-key').addEventListener('click', () => { invalidate(); say('Choose a different key, then press Join CSVs.'); $('left-key').focus(); });
$('undo').addEventListener('click', () => {
  const restored = repairUndoOptions ?? current.options;
  repair = null; repairUndoOptions = null;
  $('left-key').value = restored.keys.left[0]; $('right-key').value = restored.keys.right[0]; $('how').value = restored.how;
  syncReady();
  current = { ...current, options:restored, left:inputs.left.table, right:inputs.right.table, analysis:analyze(inputs.left.table,inputs.right.table,restored) };
  lastJoin = { options: restored, output: current.analysis.explanation.counts.output };
  chooseDefault(); render(); setExpanded(true); say('Repair undone. The loaded source rows are restored.'); $('count-banner').focus();
});
$('download').addEventListener('click', () => {
  if (!repair) return;
  const url = URL.createObjectURL(new Blob([exportRepair(repair).joined], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a'); link.href = url; link.download='joined-fixed.csv'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  say(`Exported ${repair.after.result.rows.length} joined rows as joined-fixed.csv. No data was uploaded.`);
});
syncReady();
