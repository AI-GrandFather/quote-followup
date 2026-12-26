import { STAGES, money, readQuotes, toEml, toMailto, toSms, totals, writeEmail, writeText } from './lib/core.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter((c) => c !== null && c !== '')); return e; };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(`quote-followup-${k}`)) || {}; } catch { return {}; } }, set: (k, v) => { try { localStorage.setItem(`quote-followup-${k}`, JSON.stringify(v)); } catch { /* private window: nothing is remembered */ } } };
const FIELDS = ['name', 'company', 'phone'], me = () => Object.fromEntries(FIELDS.map((f) => [f, $(f).value.trim()]));
let result = null, isSample = false;

function say(text, bad = false) { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; }

function card(customer) {
  const key = customer.customer.toLowerCase(), email = writeEmail(customer, me()), stage = STAGES[customer.stage], sent = isSample ? null : store.get('sent')[key];
  const to = make('input', { type: 'email', value: email.to, placeholder: 'Their email address' }), subject = make('input', { value: email.subject }), body = make('textarea', { value: email.body, spellcheck: true });
  const now = () => ({ to: to.value.trim(), subject: subject.value, body: body.value });
  const open = make('a', { textContent: 'Open in my email', href: toMailto(email) });
  for (const field of [to, subject, body]) field.addEventListener('input', () => { open.href = toMailto(now()); });
  const copy = make('button', { type: 'button', textContent: 'Copy' }), save = make('button', { type: 'button', textContent: 'Save draft' }), done = make('button', { type: 'button', textContent: sent ? 'Not sent after all' : 'I sent it' });
  copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(now().body); copy.textContent = 'Copied'; } catch { body.select(); copy.textContent = 'Press copy on your keyboard'; } setTimeout(() => { copy.textContent = 'Copy'; }, 2000); });
  save.addEventListener('click', () => { const url = URL.createObjectURL(new Blob([toEml(now())], { type: 'message/rfc822' })), a = make('a', { href: url, download: `${customer.customer.replace(/[^\p{L}\d]+/gu, '-')}.eml` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); });
  const short = make('textarea', { className: 'short', value: writeText(customer, me()), spellcheck: true }), copyText = make('button', { type: 'button', textContent: 'Copy text' }), text = customer.phone ? make('a', { textContent: 'Open in my messages', href: toSms(customer.phone, short.value) }) : null;
  short.addEventListener('input', () => { if (text) text.href = toSms(customer.phone, short.value); });
  copyText.addEventListener('click', async () => { try { await navigator.clipboard.writeText(short.value); copyText.textContent = 'Copied'; } catch { short.select(); copyText.textContent = 'Press copy on your keyboard'; } setTimeout(() => { copyText.textContent = 'Copy text'; }, 2000); });
  const box = make('article', { className: sent ? 'card sent' : 'card' },
    make('div', {}, make('h2', { textContent: customer.customer }), make('p', { className: 'amount', textContent: customer.total ? money(customer.total, customer.currency) : 'No price in the file' }), make('p', { className: 'dim', textContent: `${customer.quotes.length} quote${customer.quotes.length > 1 ? 's' : ''}, no answer for ${customer.days} day${customer.days === 1 ? '' : 's'}` }), make('p', { className: 'dim', textContent: stage.name }),
      stage.advice ? make('p', { className: 'warn', textContent: stage.advice }) : null,
      sent ? make('p', { textContent: `You wrote to them on ${new Date(sent).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.` }) : null),
    make('div', { className: 'write' }, make('label', {}, 'To', to), make('label', {}, 'Subject', subject), make('label', {}, 'Message', body), make('div', { className: 'buttons' }, open, copy, save, done), make('div', { className: 'sms' }, make('label', {}, `Or as a text message${customer.phone ? `, to ${customer.phone}` : ''}`, short), make('div', { className: 'buttons' }, text, copyText))));
  done.addEventListener('click', () => { const all = store.get('sent'); if (all[key]) delete all[key]; else all[key] = Date.now(); store.set('sent', all); if (isSample) box.classList.toggle('sent'); else box.replaceWith(card(customer)); });
  return box;
}

function show() {
  const sums = totals(result.customers), plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  $('total').textContent = sums.length ? `${sums.map((s) => money(s.total, s.currency)).join(' + ')} without an answer` : 'No quotes to follow up on';
  $('counts').replaceChildren(...[sums.length && `${plural(sums.reduce((s, x) => s + x.count, 0), 'open quote')} from ${plural(result.customers.length, 'customer')}`, result.fresh && `${plural(result.fresh, 'newer quote')} left alone for now`, (result.won || result.lost) && `${result.won} accepted, ${result.lost} closed`].filter(Boolean).map((s) => make('li', { textContent: s })));
  $('list').replaceChildren(...result.customers.map(card));
  $('skippedBox').hidden = !result.skipped.length;
  $('skippedBox').open = !result.customers.length;
  $('skippedCount').textContent = `Left out (${result.skipped.length})`;
  $('skipped').replaceChildren(...result.skipped.map((s) => make('li', { textContent: `Row ${s.row}, ${s.what}: ${s.why}` })));
  $('result').hidden = false;
}

function open(text, note, options) {
  try {
    if (text.startsWith('PK')) throw new Error('This is an Excel file. Open it and save it as CSV, then try again.');
    result = readQuotes(text, options);
    say('');
    $('note').textContent = note;
    show();
  } catch (error) { $('result').hidden = true; say(error.message, true); }
}
const use = async (file) => { isSample = false; open(await file.text(), file.name); };

$('file').addEventListener('change', () => { if ($('file').files[0]) use($('file').files[0]); $('file').value = ''; });
$('drop').addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('over'));
$('drop').addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); if (e.dataTransfer.files[0]) use(e.dataTransfer.files[0]); });
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => e.preventDefault());
const saved = store.get('me');
for (const f of FIELDS) { $(f).value = saved[f] || ''; $(f).addEventListener('change', () => { store.set('me', me()); show(); }); }

// Start with a sample, so the page shows what it does. Its dates are counted from one fixed day.
const sample = await fetch('quotes.csv').then((r) => (r.ok ? r.text() : '')).catch(() => '');
if (sample && !result) { isSample = true; open(sample, 'A sample, as of January 15, 2027. Choose your own file above.', { now: Date.UTC(2027, 0, 15) }); }
