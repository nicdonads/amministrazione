import crypto from 'node:crypto';
import { eb, guard, fail, ASPSP, REDIRECT } from './_eb.js';

// Avvia l'autorizzazione BPER: restituisce il link a cui mandare l'utente.
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    let maxSec = 180 * 86400;
    try {
      const list = await eb('/aspsps?country=IT');
      const b = (list.aspsps || []).find((a) => a.name === ASPSP.name);
      if (b && b.maximum_consent_validity) maxSec = Math.min(maxSec, b.maximum_consent_validity);
    } catch { /* uso il default */ }
    const validUntil = new Date(Date.now() + (maxSec - 3600) * 1000).toISOString();
    const r = await eb('/auth', {
      method: 'POST',
      body: JSON.stringify({
        access: { valid_until: validUntil },
        aspsp: ASPSP,
        state: crypto.randomUUID(),
        redirect_url: REDIRECT,
        psu_type: (req.body && req.body.psu_type) === 'business' ? 'business' : 'personal',
      }),
    });
    res.status(200).json({ url: r.url });
  } catch (e) { fail(res, e); }
}
