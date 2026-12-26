// Reads a list of quotes and writes one follow-up per customer who never answered. Runs in Node and in the browser. No network.
import { DAY, SYMBOLS, isDayFirst, money, parseCsv, parseDate, parseMoney, today, words } from './table.js';

const COLUMNS = {
  number: ['quote number', 'quote no', 'quote #', 'quote', 'quote id', 'estimate number', 'estimate no', 'estimate #', 'estimate', 'estimate id', 'proposal number', 'proposal #', 'proposal', 'bid number', 'num', 'no', 'number', 'doc number', 'reference', 'ref', 'id'],
  customer: ['customer', 'customer name', 'customer full name', 'client', 'client name', 'company', 'company name', 'contact', 'contact name', 'name', 'account name', 'lead', 'lead name', 'homeowner'],
  person: ['contact person', 'person', 'first name', 'customer first name', 'client first name', 'attention', 'primary contact'],
  email: ['email', 'e mail', 'customer email', 'client email', 'contact email', 'email address'],
  phone: ['phone', 'mobile', 'cell', 'mobile number', 'phone number', 'customer phone', 'client phone', 'mobile phone', 'cell phone'],
  job: ['title', 'quote title', 'job title', 'job', 'job name', 'project', 'project name', 'service', 'description', 'job description', 'work', 'subject', 'memo', 'memo description'],
  amount: ['total', 'quote total', 'estimate total', 'total amount', 'amount', 'quote amount', 'estimate amount', 'price', 'value', 'open amount', 'subtotal'],
  sent: ['sent date', 'date sent', 'sent', 'sent on', 'sent at', 'quote date', 'estimate date', 'issued date', 'issue date', 'date issued', 'date', 'created date', 'date created', 'created', 'created at', 'drafted date', 'transaction date'],
  expires: ['expiration date', 'expiry date', 'expires', 'valid until', 'good until', 'expiration', 'expires on'],
  answered: ['approved date', 'accepted date', 'converted date', 'date approved', 'date accepted', 'accepted on', 'approved on'],
  contacted: ['last contacted', 'last contact', 'last follow up', 'last followup', 'followed up', 'last activity'],
  status: ['status', 'quote status', 'estimate status', 'state', 'stage', 'outcome'],
  currency: ['currency', 'currency code'],
};
const YES = /^(?:approved|accepted|won|converted|sold|signed|scheduled|in progress|complete[d]?|invoiced|paid|closed won|deposit)/i;
const NO = /^(?:declined|rejected|lost|archived|cancell?ed|void(?:ed)?|deleted|closed|closed lost|not interested|dead)/i;

/** Finds the row with the column names. Reports often have a title and dates above it. */
function findColumns(rows) {
  let best = { score: 0 };
  rows.slice(0, 30).forEach((row, at) => {
    const heads = row.map((h) => words(h).replace(/ \$$/, '')), found = {};
    for (const [field, names] of Object.entries(COLUMNS)) for (const name of names) { const i = heads.indexOf(name); if (i >= 0 && !Object.values(found).includes(i)) { found[field] = i; break; } }
    const score = Object.keys(found).length;
    if (score > best.score) best = { score, at, found };
  });
  const { found = {} } = best;
  if (found.sent === undefined) throw new Error('No column with the date of the quote was found. The first row needs names such as Customer, Sent date, Total and Status.');
  if (found.amount === undefined && found.customer === undefined) throw new Error('No column with the customer was found. Add a column named "Customer".');
  return best;
}

/** How long the newest quote has been waiting decides the words. */
export const STAGES = [
  { until: 9, name: 'Asks if it arrived', advice: '' },
  { until: 29, name: 'Asks what holds them back', advice: 'A call works better than a message now, if the job is big.' },
  { until: 89, name: 'Asks for a yes or no', advice: '' },
  { until: Infinity, name: 'Asks if they still want it', advice: 'Check that your price still works before you send this.' },
];

/**
 * @returns {{customers: object[], skipped: {row: number, what: string, why: string}[], fresh: number, won: number, lost: number}}
 */
export function readQuotes(text, { now = today(), minDays = 3, maxDays = 365 } = {}) {
  const rows = parseCsv(text), { at, found } = findColumns(rows), skipped = [], people = new Map(), seen = new Map();
  const get = (row, field) => (found[field] === undefined ? '' : row[found[field]] ?? '').trim();
  const dayFirst = isDayFirst(rows.slice(at + 1).flatMap((r) => [get(r, 'sent'), get(r, 'expires')])), date = (row, field) => parseDate(get(row, field), dayFirst);
  let group = '', fresh = 0, won = 0, lost = 0;
  rows.slice(at + 1).forEach((row, i) => {
    const line = at + i + 2, filled = row.filter(Boolean);
    if (!filled.length || /^(?:grand )?total\b/i.test(filled[0])) return;
    if (filled.length === 1 && row[0]) { group = row[0]; return; } // a customer name above their quotes
    const number = get(row, 'number'), customer = get(row, 'customer') || group, what = [number, customer].filter(Boolean).join(', ') || filled.slice(0, 3).join(', ');
    const skip = (why) => { skipped.push({ row: line, what, why }); }, status = get(row, 'status');
    if (!customer) return skip('There is no customer name.');
    const email = get(row, 'email').split(/[;,\s]+/).find((e) => /^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$/i.test(e)) || '';
    const amount = parseMoney(get(row, 'amount')), code = get(row, 'currency').toUpperCase(), currency = /^[A-Z]{3}$/.test(code) ? code : SYMBOLS[get(row, 'amount').match(/[$£€]/)?.[0]] || 'USD';
    const key = customer.toLowerCase(), person = people.get(key) || { customer, person: '', email: '', phone: '', quotes: [], yes: NaN };
    people.set(key, person);
    person.person ||= get(row, 'person'); person.email ||= email; person.phone ||= get(row, 'phone');
    const sent = date(row, 'sent'), contacted = date(row, 'contacted');
    if (YES.test(status) || (get(row, 'answered') && !NO.test(status))) { won++; const yes = date(row, 'answered'); person.yes = Math.max(...[person.yes, Number.isNaN(yes) ? sent : yes].filter((d) => !Number.isNaN(d)), -Infinity); return; }
    if (NO.test(status)) { lost++; return; }
    if (/^draft|not sent|unsent/i.test(status)) return skip('This quote is still a draft. The customer never got it.');
    if (/change|revis/i.test(status)) return skip(`Status is "${status}". They already answered, so send the new version.`);
    if (/hold|do not contact|disput/i.test(status)) return skip(`Status is "${status}". Handle this one yourself.`);
    if (Number.isNaN(sent)) return skip(get(row, 'sent') ? `The date "${get(row, 'sent')}" could not be read.` : 'There is no date.');
    const days = Math.round((now - sent) / DAY), twin = number && `${key}|${number.toLowerCase()}`;
    if (twin && seen.has(twin)) return skip(`Quote ${number} is in the file twice. The first one, on row ${seen.get(twin)}, is used.`);
    if (twin) seen.set(twin, line);
    if (days < 0) return skip('The date is in the future.');
    if (days < minDays) { fresh++; return; }
    if (days > maxDays) return skip(`It is ${days} days old.`);
    if (now - contacted < 5 * DAY) return skip('You were in touch with them in the last few days.');
    person.quotes.push({ row: line, number, job: get(row, 'job').replace(/\s+/g, ' ').slice(0, 80), amount: amount > 0 ? amount : 0, currency, days, sent, expires: date(row, 'expires') });
  });
  const customers = [];
  for (const p of people.values()) {
    // Two prices for one job are common. After a yes to one of them, the other must not be chased.
    const settled = p.quotes.filter((q) => p.yes >= q.sent - 14 * DAY);
    for (const q of settled) skipped.push({ row: q.row, what: [q.number, p.customer].filter(Boolean).join(', '), why: 'They said yes to another quote around the same time. Check if this one is still open.' });
    const quotes = p.quotes.filter((q) => !settled.includes(q)).sort((a, b) => a.days - b.days);
    if (!quotes.length) continue;
    const { yes, ...rest } = p, days = quotes[0].days;
    customers.push({ ...rest, quotes, days, currency: quotes[0].currency, total: Math.round(quotes.filter((q) => q.currency === quotes[0].currency).reduce((s, q) => s + q.amount, 0) * 100) / 100, stage: STAGES.findIndex((s) => days <= s.until), expires: quotes[0].expires, now });
  }
  customers.sort((a, b) => b.total - a.total || a.days - b.days);
  skipped.sort((a, b) => a.row - b.row);
  return { customers, skipped, fresh, won, lost, dayFirst };
}

const longDate = (t) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
/** A first name only when it is certain: from its own column, or because the email address has it too. "Summit Air" is not a person. */
const hello = (c) => { if (c.person) return c.person.split(/\s+/)[0]; const first = c.customer.match(/^(\p{Lu}[\p{Ll}'’-]{2,}) \S+$/u)?.[1]; return first && c.email.split('@')[0].toLowerCase().split(/[^a-z]+/).includes(first.toLowerCase()) ? first : c.customer; };
const about = (c) => { const q = c.quotes[0]; return c.quotes.length > 1 ? 'the quotes I sent you' : q.job ? `the quote for ${/^[A-Z][a-z]/.test(q.job) ? q.job[0].toLowerCase() + q.job.slice(1) : q.job}` : 'the quote I sent you'; };
/** One line about the price, if the quote has an end date. */
const until = (c) => { if (c.quotes.length > 1 || Number.isNaN(c.expires)) return ''; return c.expires >= c.now ? `The price is good until ${longDate(c.expires)}.` : `The price was good until ${longDate(c.expires)}. If you are still interested, I will check it for you.`; };

const TEXTS = [
  (it) => [`I wanted to make sure ${it} reached you.`, 'Do you have any questions about it? Just reply here, or call me if that is easier.'],
  (it) => [`I am checking in about ${it}.`, 'If something is holding you back, such as the price, the timing or a part of the work, tell me. There is often a way to change it so it fits. If you are ready, reply "yes" and I will find you a date.'],
  (it, them) => [`I have not heard back about ${it}, and I don’t want to keep bothering you.`, `Should I keep ${them} open, or close ${them}? A one-word answer is fine, and there are no hard feelings if you went another way.`],
  (it) => [`A while ago you asked me about some work, and I sent you ${it === 'the quotes I sent you' ? 'these quotes' : it}.`, 'Is it still something you would like to do? If so, I will check the price and send you an up-to-date one.'],
];
const SHORT = [
  (it) => `I wanted to make sure ${it} reached you. Any questions?`,
  (it) => `I'm checking in about ${it}. Is anything holding you back? If you're ready, reply yes and I'll find you a date.`,
  (it, them) => `should I keep ${it} open, or close ${them}? Either is fine.`,
  (it) => `a while ago you asked about ${it}. Is it still something you'd like to do? If so, I'll check the price for you.`,
];

/** Writes the email for one customer. */
export function writeEmail(c, { name = '', company = '', phone = '' } = {}) {
  const [open, ask] = TEXTS[c.stage](about(c), c.quotes.length > 1 ? 'them' : 'it'), q = c.quotes[0], many = c.quotes.length > 1;
  const list = c.quotes.map((x) => `- ${[x.number && `Quote ${x.number}`, x.job].filter(Boolean).join(', ') || 'Quote'}${x.amount ? `: ${money(x.amount, x.currency)}` : ''}, sent ${longDate(x.sent)}`).join('\n');
  const subject = many ? 'Your quotes' : q.job ? `Your quote: ${q.job}` : q.number ? `Your quote ${q.number}` : 'Your quote';
  return { to: c.email, subject: company ? `${subject} (${company})` : subject, body: [`Hi ${hello(c)},`, open, list, [c.stage < 3 && until(c), ask].filter(Boolean).join(' '), ['Thank you,', name, company, phone].filter(Boolean).join('\n')].join('\n\n') };
}
/** The same message, short enough for a text. */
export function writeText(c, { name = '', company = '' } = {}) {
  const from = name && company ? `${name.split(/\s+/)[0]} from ${company}` : name || company, words = SHORT[c.stage](about(c), c.quotes.length > 1 ? 'them' : 'it');
  return `Hi ${hello(c)}, ${from ? `this is ${from}. ${words[0].toUpperCase()}${words.slice(1)}` : words}`;
}

/** Money still waiting for an answer. One line per currency. */
export function totals(customers) {
  const out = new Map();
  for (const q of customers.flatMap((c) => c.quotes)) { const t = out.get(q.currency) || { currency: q.currency, total: 0, count: 0 }; t.total += q.amount; t.count++; out.set(q.currency, t); }
  return [...out.values()].sort((a, b) => b.total - a.total);
}
export * from './mail.js';
export { money, parseDate, today };
