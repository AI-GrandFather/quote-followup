// Turns a written email into a draft file or a link that opens the mail program.

const base64 = (s) => { let out = ''; for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b); return btoa(out); };
const header = (s) => { s = String(s).replace(/[\r\n]+/g, ' ').trim(); return /^[\x20-\x7e]*$/.test(s) ? s : s.match(/[\s\S]{1,14}/gu).map((p) => `=?UTF-8?B?${base64(p)}?=`).join('\r\n '); };

/** A draft that opens in Outlook, Apple Mail or Thunderbird, ready to send. */
export function toEml({ to, subject, body }) {
  return [...(to ? [`To: ${header(to)}`] : []), `Subject: ${header(subject)}`, 'X-Unsent: 1', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', base64(body.replace(/\r?\n/g, '\r\n')).replace(/.{76}/g, '$&\r\n'), ''].join('\r\n');
}
export const toMailto = ({ to, subject, body }) => `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
/** Opens the messages app on a phone or a Mac. */
export const toSms = (phone, text) => `sms:${phone.replace(/(?!^\+)\D/g, '')}?&body=${encodeURIComponent(text)}`;
