import crypto from 'node:crypto';

const API = 'https://api.enablebanking.com';
export const REDIRECT = 'https://nicdonads.github.io/amministrazione/';
export const ASPSP = { name: 'BPER Banca', country: 'IT' };

// Ricostruisce il PEM anche se incollato su una riga o con spazi al posto degli a capo.
function chiave() {
  const raw = String(process.env.EB_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const m = raw.match(/-----BEGIN ([A-Z ]*PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
  const wrap = (tipo, b) => '-----BEGIN ' + tipo + '-----\n' + b.match(/.{1,64}/g).join('\n') + '\n-----END ' + tipo + '-----\n';
  if (m) return wrap(m[1], m[2].replace(/[^A-Za-z0-9+/=]/g, ''));
  // Incollato senza le righe BEGIN/END: provo i due formati possibili.
  const body = raw.replace(/-----[^-]*-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  for (const tipo of ['PRIVATE KEY', 'RSA PRIVATE KEY']) {
    const pem = wrap(tipo, body || 'x');
    try { crypto.createPrivateKey(pem); return pem; } catch { /* provo il prossimo */ }
  }
  const e = new Error('Chiave privata non riconosciuta (' + raw.length + ' caratteri): incolla tutto il file .pem');
  e.status = 500; throw e;
}

const b64u = (s) => Buffer.from(s).toString('base64url');

function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: process.env.EB_APP_ID }));
  const body = b64u(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 }));
  const key = chiave();
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key).toString('base64url');
  return head + '.' + body + '.' + sig;
}

// Dice alla banca che c'è una persona davanti all'app: evita il limite delle letture "non presidiate".
export function psu(req) {
  if (!req.body || !req.body.presente) return {};
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const h = { 'psu-user-agent': String(req.headers['user-agent'] || 'Mozilla/5.0') };
  if (ip) h['psu-ip-address'] = ip;
  return h;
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
