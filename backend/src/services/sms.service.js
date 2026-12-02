import { env } from '../config/env.js';

const BASE_URL = 'https://app.multitexter.com/v2/app';

export const smsConfigured = () => Boolean(env.multitexter.apiKey && env.multitexter.senderName);

// Nigerian numbers to the 234xxxxxxxxxx form MultiTexter expects.
export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('234')) return digits;
  if (digits.startsWith('0')) return `234${digits.slice(1)}`;
  return digits;
}

// MultiTexter takes many recipients in one request (comma separated): one call and one fee line for a whole batch.
export const SMS_BATCH_MAX = 100;
const SENDER_MAX = 11; // MultiTexter: "your sender name must not be more than 11 characters"

// MultiTexter answers that mean the account, the sender name or the balance is the problem (not one of the numbers): sending the
// same text again one number at a time would fail the same way.
const ACCOUNT_CODES = new Set([-3, -4, -7, 401]);
export const isAccountProblem = (res) => ACCOUNT_CODES.has(Number(res?.code));

// `to` is one number or a list. Returns { ok, count?, msgid? } or { ok: false, error, code? }; never throws, like sendMail.
// A list goes in a single request, so every recipient gets the same `message`.
export async function sendSms({ to, message }) {
  if (!smsConfigured()) return { ok: false, error: 'SMS is not set up on the server (MULTITEXTER_API_KEY / MULTITEXTER_SENDER_NAME).' };
  if (env.multitexter.senderName.length > SENDER_MAX) return { ok: false, code: -4, error: `The SMS sender name “${env.multitexter.senderName}” is longer than ${SENDER_MAX} characters.` };
  const list = [...new Set((Array.isArray(to) ? to : String(to ?? '').split(',')).map(normalizePhone).filter(Boolean))].slice(0, SMS_BATCH_MAX);
  if (!list.length) return { ok: false, code: -6, error: 'No phone number to send to.' };
  try {
    // The live endpoint wants lowercase field names, whatever the docs say.
    const res = await fetch(`${BASE_URL}/sendsms`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.multitexter.apiKey}`, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ message, sender_name: env.multitexter.senderName, recipients: list.join(',') }),
    });
    const data = await res.json().catch(() => ({}));
    if (Number(data.status) === 1) return { ok: true, count: list.length, msgid: data.msgid };
    return { ok: false, code: res.status === 401 ? 401 : Number(data.status) || undefined, error: data.msg || 'Failed to send SMS' };
  } catch (err) {
    console.error('[sms] failed', err.message);
    return { ok: false, error: err.message };
  }
}
