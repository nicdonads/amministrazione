import { eb, guard, fail } from './_eb.js';

// Chiude l'autorizzazione con il code ricevuto da BPER e crea la sessione.
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const code = req.body && req.body.code;
    if (!code) return res.status(400).json({ error: 'Manca il codice di autorizzazione' });
    const s = await eb('/sessions', { method: 'POST', body: JSON.stringify({ code }) });
    res.status(200).json({
      session_id: s.session_id,
      valid_until: s.access && s.access.valid_until,
      conti: (s.accounts || []).map((a) => {
        const iban = (a.account_id && a.account_id.iban) || '';
        return { nome: a.name || a.product || 'Conto', fine: iban.slice(-4) };
      }),
    });
  } catch (e) { fail(res, e); }
}
