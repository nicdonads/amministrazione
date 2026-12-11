import crypto from 'node:crypto';

const API = 'https://api.enablebanking.com';
export const REDIRECT = 'https://nicdonads.github.io/amministrazione/';
export const ASPSP = { name: 'BPER Banca', country: 'IT' };

const b64u = (s) => Buffer.from(s).toString('base64url');

function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: process.env.EB_APP_ID }));
  const body = b64u(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 }));
  const key = process.env.EB_PRIVATE_KEY.replace(/\\n/g, '\n');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key).toString('base64url');
  return head + '.' + body + '.' + sig;
}

export async function eb(path, opt = {}) {
  const r = await fetch(API + path, {
    ...opt,
    headers: { Authorization: 'Bearer ' + jwt(), 'Content-Type': 'application/json', ...(opt.headers || {}) },
  });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 300) }; }
  if (!r.ok) {
    const e = new Error(j.message || j.detail || j.error || 'Enable Banking ' + r.status);
    e.status = r.status;
    throw e;
  }
  return j;
}

// CORS, codice dell'app e chiavi presenti. Ritorna false se la richiesta va fermata.
export function guard(req, res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://nicdonads.github.io');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-App-Secret');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return false; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Metodo non ammesso' }); return false; }
  const want = process.env.APP_SECRET || '';
  const got = String(req.headers['x-app-secret'] || '');
  const ok = want.length >= 8 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) { res.status(401).json({ error: 'Codice dell’app non valido' }); return false; }
  if (!process.env.EB_PRIVATE_KEY || !process.env.EB_APP_ID) { res.status(500).json({ error: 'Chiave Enable Banking non configurata su Vercel' }); return false; }
  return true;
}

export function fail(res, e) {
  res.status(e.status && e.status < 500 ? e.status : 502).json({ error: e.message || 'Errore' });
}
