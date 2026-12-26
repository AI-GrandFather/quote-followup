// Reads CSV files, amounts and dates the way people really write them.

export const words = (s) => String(s ?? '').toLowerCase().replace(/[_\-./()]+/g, ' ').replace(/\s+/g, ' ').trim();

export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split('\n').slice(0, 15).join('\n'), count = (c) => first.split(c).length;
  const mark = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === mark) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  if (quoted) throw new Error('A quote (") in this file is never closed. Export the file again.');
  return rows;
}

export function parseMoney(value) {
  let s = String(value ?? '').trim();
  const negative = /^\(.*\)$/.test(s) || /^[^\d]*-|-$/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return NaN;
  if (/,\d{1,2}$/.test(s) && !/\.\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,50
  const n = Number(s.replace(/,/g, ''));
  return negative ? -n : n;
}

export const DAY = 86400000, MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (y, m, d) => { const t = Date.UTC(y, m - 1, d), x = new Date(t); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t : NaN; };
export function parseDate(value, dayFirst = false) {
  const s = String(value ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return day(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (m) return day(+m[3] < 100 ? 2000 + +m[3] : +m[3], dayFirst ? +m[2] : +m[1], dayFirst ? +m[1] : +m[2]);
  m = s.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*\.?[ ,-]+(\d{4})/i) || s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/i);
  if (!m) return NaN;
  const named = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]], month = MONTHS.indexOf(named[0].toLowerCase());
  return month < 0 ? NaN : day(+m[3], month + 1, +named[1]);
}
export const isDayFirst = (values) => { const pairs = values.map((v) => String(v ?? '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/)).filter(Boolean); return pairs.some((p) => +p[1] > 12) && !pairs.some((p) => +p[2] > 12); };
export const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };

export const SYMBOLS = { $: 'USD', '£': 'GBP', '€': 'EUR' };
export const money = (n, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
