#!/usr/bin/env node
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { STAGES, money, parseDate, readQuotes, toEml, today, totals, writeEmail, writeText } from '../src/core.js';

const HELP = `quote-followup: polite follow-ups for quotes that never got an answer

  quote-followup <quotes.csv> --name "Ana Ruiz" --company "Ruiz Roofing"

Takes the quote or estimate list from Jobber, Housecall Pro, QuickBooks or any CSV.
Saves one email draft per customer. Open a draft, read it, press send. Nothing is sent for you.

Options
  --name, --company, --phone   how you sign the messages
  --out <folder>       where to save the drafts (default: follow-ups)
  --min-days <n>       leave newer quotes alone (default: 3)
  --max-days <n>       leave older quotes out (default: 365)
  --again-after <n>    leave out customers who got a draft in the last n days (default: 7, use 0 for never)
  --text               show a short text message for each customer too
  --today <date>       count from another day, such as 2027-01-15
  --json               print the results as JSON and save nothing
  -h, --help           show this help
  -v, --version        show the version`;

const whole = (value, name) => { if (!/^\d+$/.test(value)) throw new Error(`--${name} needs a whole number, not "${value}".`); return Number(value); };

async function main() {
  const text = { type: 'string' };
  const { values: opt, positionals: [file, ...rest] } = parseArgs({ allowPositionals: true, options: { name: text, company: text, phone: text, out: { type: 'string', default: 'follow-ups' }, 'min-days': { type: 'string', default: '3' }, 'max-days': { type: 'string', default: '365' }, text: { type: 'boolean' }, 'again-after': { type: 'string', default: '7' }, today: text, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } });
  if (opt.version) return console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
  if (opt.help || !file) { console.log(HELP); process.exitCode = opt.help ? 0 : 2; return; }
  if (rest.length) throw new Error('Give one file at a time.');
  const now = opt.today ? parseDate(opt.today) : today(), again = whole(opt['again-after'], 'again-after');
  if (Number.isNaN(now)) throw new Error(`--today needs a date such as 2027-01-15, not "${opt.today}".`);
  const csv = await readFile(file, 'utf8').catch((e) => { throw new Error(e.code === 'ENOENT' ? `File not found: ${file}` : e.message); });
  if (csv.startsWith('PK')) throw new Error('This is an Excel file. Open it and save it as CSV, then try again.');
  const result = readQuotes(csv, { now, minDays: whole(opt['min-days'], 'min-days'), maxDays: whole(opt['max-days'], 'max-days') });
  const emails = result.customers.map((c) => ({ ...c, email: writeEmail(c, opt), text: writeText(c, opt), advice: STAGES[c.stage].advice }));
  if (opt.json) return console.log(JSON.stringify({ ...result, customers: emails }, null, 2));

  const folder = resolve(opt.out), memory = join(folder, 'history.json');
  const history = await readFile(memory, 'utf8').then(JSON.parse).catch(() => ({ drafts: {}, files: {} }));
  await mkdir(folder, { recursive: true });
  // One file per customer. It goes when they have answered, so nobody gets an email about something that is settled.
  const files = new Map(Array.isArray(history.files) ? history.files.map((name) => [Symbol(name), name]) : Object.entries(history.files)), keyOf = (c) => c.customer.toLowerCase(), open = new Set(emails.map(keyOf));
  for (const [key, name] of files) {
    if (/^[^/\\]+\.eml$/.test(name) && open.has(key)) continue;
    if (/^[^/\\]+\.eml$/.test(name)) await rm(join(folder, name), { force: true });
    files.delete(key);
  }
  const used = new Set([...files.values()].map((name) => name.slice(0, -4))), waiting = [], kept = [];
  let saved = 0;
  console.log('');
  for (const c of emails) {
    const key = keyOf(c), days = Math.round((now - history.drafts[key]) / 86400000);
    const ago = `${days} day${days === 1 ? '' : 's'} ago`, wait = again && days > 0 && days < again;
    if (wait && !(files.has(key) && await access(join(folder, files.get(key))).then(() => true, () => false))) { files.delete(key); waiting.push(`${c.customer}: got a draft ${ago}`); continue; }
    if (wait) { await writeFile(join(folder, files.get(key)), toEml(c.email)); kept.push(`${files.get(key)}, from ${ago}`); continue; }
    if (!files.has(key)) {
      const base = c.customer.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 50) || 'customer';
      let name = base;
      for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
      used.add(name);
      files.set(key, `${name}.eml`);
    }
    await writeFile(join(folder, files.get(key)), toEml(c.email));
    saved++;
    history.drafts[key] = now;
    console.log(`${(c.total ? money(c.total, c.currency) : 'no price').padStart(13)}  ${String(c.days).padStart(3)} days  ${c.customer}`);
    for (const note of [c.advice, !c.email.to && 'No email address in the file. Add one before you send.', opt.text && `Text: ${c.text}`].filter(Boolean)) console.log(`${' '.repeat(25)}${note}`);
  }
  history.files = Object.fromEntries(files);
  await writeFile(memory, `${JSON.stringify(history, null, 2)}\n`);
  for (const t of totals(result.customers)) console.log(`\nWaiting for an answer: ${money(t.total, t.currency)} in ${t.count} quote${t.count === 1 ? '' : 's'}`);
  if (result.fresh) console.log(`${result.fresh} newer quote${result.fresh === 1 ? '' : 's'} left alone for now.`);
  if (kept.length) console.log(`\nNot sent yet? These drafts are still in the folder, with today's numbers. Delete a file once you have sent it:\n  ${kept.join('\n  ')}`);
  if (waiting.length) console.log(`\nNot written to again yet (add --again-after 0 to do it anyway):\n  ${waiting.join('\n  ')}`);
  if (result.skipped.length) console.log(`\nLeft out:\n${result.skipped.map((s) => `  Row ${s.row}, ${s.what}: ${s.why}`).join('\n')}`);
  console.log(saved ? `\n${saved} new draft${saved === 1 ? '' : 's'} saved in ${folder}\nOpen each one, read it, and press send.` : '\nNo new drafts today.');
}

main().catch((error) => { console.error(`quote-followup: ${error.message}`); process.exitCode = 1; });
