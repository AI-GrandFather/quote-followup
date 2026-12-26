import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readQuotes, toEml, toMailto, toSms, totals, writeEmail, writeText } from '../src/core.js';

const now = Date.UTC(2027, 0, 15), file = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url)), me = { name: 'Ana Ruiz', company: 'Ruiz Roofing', phone: '(512) 555-0100' };
const read = (csv, o) => readQuotes(csv, { now, ...o }), names = (r) => r.customers.map((c) => c.customer);
const one = (row, head = 'Customer,Email,Title,Total,Status,Sent date,Valid until') => read(`${head}\n${row}`);
const run = (...args) => new Promise((ok) => { execFile(process.execPath, [file('bin/quote-followup.js'), ...args], (e, out, err) => ok({ code: e?.code ?? 0, out, err })); });

test('the example: who gets a message, who does not, and why', () => {
  const r = read(readFileSync(file('examples/quotes.csv'), 'utf8'));
  assert.deepEqual(r.customers.map((c) => [c.customer, c.total, c.stage]), [['Dana Whitfield', 14850, 0], ['Oak Street Bakery', 8150, 2], ['Leo Hartman', 3475, 3], ['Marcus Bell', 2340, 1]]);
  assert.deepEqual(r.skipped.map((s) => [s.row, s.why.slice(0, 24)]), [[7, 'They said yes to another'], [10, 'Status is "Changes reque'], [11, 'This quote is still a dr']]);
  assert.deepEqual([r.fresh, r.won, r.lost], [1, 1, 1]);
  assert.deepEqual(totals(r.customers), [{ currency: 'USD', total: 28815, count: 5 }]);
});

test('reads a QuickBooks style report with customer names above their estimates', () => {
  const r = read(readFileSync(file('examples/quickbooks-estimates.csv'), 'utf8'));
  assert.deepEqual(r.customers.map((c) => [c.customer, c.total, c.days]), [['Dana Whitfield', 14850, 9], ['Marcus Bell', 2340, 18]]);
  assert.equal(r.won, 1);
  assert.deepEqual(r.skipped, []);
});

test('a yes to one price stops the follow-up for the other, but not for a later job', () => {
  const csv = (yes, open) => `Customer,Total,Status,Sent date,Approved date\nPriya,100,Approved,2026-12-01,${yes}\nPriya,200,Sent,${open},`;
  assert.deepEqual(names(read(csv('2026-12-08', '2026-12-01'))), []);
  assert.deepEqual(names(read(csv('2026-12-08', '2026-12-20'))), [], 'a second price a few days later');
  assert.deepEqual(names(read(csv('2026-12-01', '2027-01-05'))), ['Priya'], 'a new job a month later');
});

test('only open quotes get a message', () => {
  for (const s of ['Sent', 'Awaiting response', 'Pending', 'Open', 'Viewed', 'Expired', '']) assert.equal(one(`Al,a@x.example,Deck,500,${s},2027-01-01,`).customers.length, 1, s);
  for (const s of ['Approved', 'Accepted', 'Won', 'Converted', 'Declined', 'Lost', 'Archived', 'Closed', 'Draft', 'On hold']) assert.equal(one(`Al,a@x.example,Deck,500,${s},2027-01-01,`).customers.length, 0, s);
});

test('dates: too new, too old, unreadable, day first and recently contacted', () => {
  assert.equal(one('Al,,Deck,500,Sent,2027-01-13,').fresh, 1);
  assert.match(one('Al,,Deck,500,Sent,2025-01-01,').skipped[0].why, /days old/);
  assert.match(one('Al,,Deck,500,Sent,soon,').skipped[0].why, /could not be read/);
  assert.match(one('Al,,Deck,500,Sent,2027-02-01,').skipped[0].why, /future/);
  assert.equal(read('Customer,Total,Sent date\nAl,5,25/12/2026\nBo,5,02/01/2027').customers.find((c) => c.customer === 'Bo').days, 13);
  assert.match(read('Customer,Total,Sent date,Last contacted\nAl,5,2026-12-25,2027-01-13').skipped[0].why, /in touch/);
});

test('one message per customer, with every quote and the right grammar', () => {
  const [c] = read('Customer,Quote #,Title,Total,Sent date\nAl,1,Deck,100,2026-12-01\nAL,2,Fence,50.50,2026-12-02\nAl,2,Fence,50.50,2026-12-02').customers, mail = writeEmail(c, me);
  assert.equal(c.total, 150.5);
  assert.match(mail.body, /Quote 2, Fence: \$50\.50, sent December 2\n- Quote 1, Deck: \$100\.00/);
  assert.match(mail.body, /Should I keep them open, or close them\?/);
  assert.match(writeText(c, me), /^Hi Al, this is Ana from Ruiz Roofing\. Should I keep the quotes I sent you open, or close them\?/);
});

test('greets people by first name only when it is certain', () => {
  const hi = (customer, email, more = '') => writeEmail(read(`Customer,Email,First name,Total,Sent date\n${customer},${email},${more},5,2027-01-01`).customers[0]).body.split('\n')[0];
  assert.equal(hi('Dana Whitfield', 'dana.whitfield@x.example'), 'Hi Dana,');
  assert.equal(hi('Dana Whitfield', 'dw77@x.example'), 'Hi Dana Whitfield,');
  assert.equal(hi('Summit Air', 'office@summit.example'), 'Hi Summit Air,');
  assert.equal(hi('Summit Air', '', 'Jo Lee'), 'Hi Jo,');
});

test('says how long the price is good, and is honest when it has passed', () => {
  assert.match(writeEmail(one('Al,,Deck,500,Sent,2027-01-05,2027-02-05').customers[0]).body, /The price is good until February 5\./);
  assert.match(writeEmail(one('Al,,Deck,500,Sent,2026-12-20,2027-01-10').customers[0]).body, /was good until January 10\. If you are still interested, I will check it/);
  const noPrice = writeEmail(one('Al,,Deck,,Sent,2027-01-05,').customers[0]).body;
  assert.ok(noPrice.includes('- Deck, sent January 5') && !/\$|NaN|undefined/.test(noPrice));
});

test('drafts and links are safe with any text', () => {
  const [c] = one('"Zoë ""Zed"" O\'Neil",z@x.example,"Déck & stairs\r\nBcc: evil@x.example",500,Sent,2027-01-05,').customers, mail = writeEmail(c, me), eml = toEml(mail);
  assert.ok(!/^Bcc:/m.test(eml.split('\r\n\r\n')[0]));
  assert.ok(Buffer.from(eml.split('\r\n\r\n')[1], 'base64').toString().includes('Déck & stairs'));
  assert.equal(new URL(toMailto(mail)).searchParams.get('body'), mail.body.replace(/\n/g, '\r\n'));
  assert.equal(toSms('+1 (512) 555-0142', 'Yes & no'), 'sms:+15125550142?&body=Yes%20%26%20no');
});

test('explains files it cannot use, and stays fast on big ones', () => {
  assert.throws(() => read('a,b\n1,2'), /date of the quote/);
  assert.throws(() => read('Customer,"Total'), /never closed/);
  const big = `Customer,Total,Sent date\n${Array.from({ length: 50000 }, (_, i) => `Person ${i},${i},2026-12-01`).join('\n')}`, start = performance.now();
  assert.equal(read(big).customers.length, 50000);
  assert.ok(performance.now() - start < 4000);
});

test('the command saves drafts, keeps unsent ones and does not nag', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'quotes-')), 'drafts'), example = file('examples/quotes.csv'), args = [example, '--out', out, '--name', 'Ana Ruiz', '--company', 'Ruiz Roofing'];
  const first = await run(...args, '--today', '2027-01-15', '--text');
  assert.equal(first.code, 0, first.err);
  assert.match(first.out, /\$14,850\.00\s+9 days\s+Dana Whitfield[\s\S]*Text: Hi Dana, this is Ana[\s\S]*Waiting for an answer: \$28,815\.00 in 5 quotes[\s\S]*4 new drafts saved/);
  assert.deepEqual(readdirSync(out).sort(), ['dana-whitfield.eml', 'history.json', 'leo-hartman.eml', 'marcus-bell.eml', 'oak-street-bakery.eml']);
  rmSync(join(out, 'dana-whitfield.eml')); // sent, so the owner deleted it
  assert.match((await run(...args, '--today', '2027-01-17')).out, /still in the folder[\s\S]*marcus-bell\.eml, from 2 days ago[\s\S]*Dana Whitfield: got a draft 2 days ago/);
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.eml')).sort(), ['grace-kim.eml', 'leo-hartman.eml', 'marcus-bell.eml', 'oak-street-bakery.eml'], 'Dana stays away, and Grace is old enough now');
  const [json, none, help] = await Promise.all([run(example, '--json', '--today', '2027-01-15'), run('nope.csv'), run()]);
  assert.equal(JSON.parse(json.out).customers.length, 4);
  assert.deepEqual([none.code, help.code], [1, 2]);
});
