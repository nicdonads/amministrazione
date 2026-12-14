import crypto from 'node:crypto';
import { eb, guard, fail, ASPSP, REDIRECT } from './_eb.js';

// Avvia l'autorizzazione BPER: restituisce il link a cui mandare l'utente.
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    let maxSec = 180 * 86400;
    let aspsp = ASPSP;
    const rev = req.body && req.body.banca === 'revolut';
    if (rev) {
      // Revolut: la banca è lituana (Revolut Bank UAB), la cerco prima in LT poi in IT.
      let trovata = null;
      for (const paese of ['LT', 'IT']) {
        try {
          const list = await eb('/aspsps?country=' + paese);
          const r = (list.aspsps || []).find((a) => /^revolut/i.test(a.name));
          if (r) { trovata = { name: r.name, country: paese, max: r.maximum_consent_validity }; break; }
        } catch { /* provo il prossimo paese */ }
      }
      if (!trovata) { const e = new Error('Revolut non risulta tra le banche di Enable Banking'); e.status = 404; throw e; }
      aspsp = { name: trovata.name, country: trovata.country };
      if (trovata.max) maxSec = Math.min(maxSec, trovata.max);
    } else {
      try {
        const list = await eb('/aspsps?country=IT');
        const b = (list.aspsps || []).find((a) => a.name === ASPSP.name);
        if (b && b.maximum_consent_validity) maxSec = Math.min(maxSec, b.maximum_consent_validity);
      } catch { /* uso il default */ }
    }
    const validUntil = new Date(Date.now() + (maxSec - 3600) * 1000).toISOString();
    const r = await eb('/auth', {
      method: 'POST',
      body: JSON.stringify({
        access: { valid_until: validUntil },
        aspsp,
        state: crypto.randomUUID(),
        redirect_url: REDIRECT,
        psu_type: (req.body && req.body.psu_type) === 'business' ? 'business' : 'personal',
      }),
    });
    res.status(200).json({ url: r.url });
  } catch (e) { fail(res, e); }
}
