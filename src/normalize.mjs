export const normalizationRules = ['trim', 'caseFold', 'stripLeadingZeros', 'stringify'];

export function normalizeValue(value, rules) {
  for (const rule of rules) {
    if (!normalizationRules.includes(rule)) throw new Error(`Unknown normalization: ${rule}`);
    if (value === null) continue;
    if (rule === 'stringify') value = String(value);
    if (typeof value !== 'string') continue;
    if (rule === 'trim') value = value.trim();
    if (rule === 'caseFold') value = value.toLowerCase();
    if (rule === 'stripLeadingZeros' && /^\d+$/.test(value)) value = value.replace(/^0+(?=\d)/, '');
  }
  return value;
}
