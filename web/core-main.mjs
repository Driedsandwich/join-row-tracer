import { parseCSV, analyze, previewRepair, exportRepair } from '../src/index.mjs';

const get = id => document.getElementById(id);
let current = null, repair = null, version = 0;
function setReason(id, message) {
  get(id).disabled = Boolean(message);
  const reason = get(`${id}-reason`);
  reason.hidden = !message;
  reason.textContent = message;
}
function clear() {
  version++;
  current = null; repair = null;
  setReason('repair', 'Explain a join first.');
  setReason('download', 'Preview deduplication first.');
  get('output-count').textContent = '—'; get('eq03-count').textContent = '—';
  get('repair-status').textContent = ''; get('report').textContent = '';
  get('left-delimiter-warning').textContent = ''; get('right-delimiter-warning').textContent = '';
  get('status').textContent = 'Ready to explain.';
}
for (const id of ['left-file', 'right-file', 'left-delimiter', 'right-delimiter', 'keys', 'how']) get(id).addEventListener('change', clear);
get('keys').addEventListener('input', clear);

get('run').addEventListener('click', async () => {
  clear(); setReason('run', 'Wait for the CSVs to load.');
  const loadVersion = version;
  try {
    const leftFile = get('left-file').files[0], rightFile = get('right-file').files[0];
    if (!leftFile || !rightFile) throw new Error('Choose both CSV files.');
    const options = { keys: get('keys').value.split(',').map(x => x.trim()), how: get('how').value };
    const [l, r] = await Promise.all([leftFile.text(), rightFile.text()]);
    if (version !== loadVersion) return;
    const [left, right] = [['left', l], ['right', r]].map(([side, text]) => parseCSV(text, {
      delimiter: get(`${side}-delimiter`).value || undefined,
      onAmbiguousDelimiter: name => { get(`${side}-delimiter-warning`).textContent = `Ambiguous CSV. Used ${name}. Change delimiter.`; }
    }));
    const analysis = analyze(left, right, options);
    current = { left, right, options };
    get('output-count').textContent = String(analysis.result.rows.length);
    const eq = analysis.explanation.groups.find(g => g.key.length === 1 && g.key[0] === 'EQ-03');
    get('eq03-count').textContent = eq ? String(eq.aggregates.find(a => a.side === 'right').after) : 'n/a';
    get('report').textContent = JSON.stringify(analysis.explanation, null, 2);
    get('status').textContent = 'Complete. Files were read locally.';
    setReason('repair', '');
  } catch (error) { if (version === loadVersion) get('status').textContent = `Error: ${error.message}`; }
  finally { setReason('run', ''); }
});

get('repair').addEventListener('click', () => {
  try {
    repair = previewRepair(current.left, current.right, { ...current.options,
      actions: [{ type: 'deduplicate', side: 'left', keep: get('keep').value }] });
    get('repair-status').textContent = `Output rows: ${repair.impact.outputBefore} → ${repair.impact.outputAfter}`;
    get('report').textContent = JSON.stringify({ impact: repair.impact, audit: repair.audit, after: repair.after.explanation }, null, 2);
    setReason('download', '');
  } catch (error) { get('repair-status').textContent = `Error: ${error.message}`; }
});
get('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([exportRepair(repair).left], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'equipment-repaired.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
