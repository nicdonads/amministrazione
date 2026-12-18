import crypto from 'node:crypto';
import { eb, guard, fail, psu } from './_eb.js';

// Legge i movimenti contabilizzati di tutti i conti della sessione da date_from in poi.
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const { session_id, date_from } = req.body || {};
    if (!session_id) return res.status(400).json({ error: 'Manca la sessione' });
    const s = await eb('/sessions/' + encodeURIComponent(session_id));
    if (s.status && s.status !== 'AUTHORIZED') return res.status(200).json({ stato: s.status, tx: [] });
    const from = /^\d{4}-\d{2}-\d{2}$/.test(date_from || '') ? date_from : new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const out = [], attesa = [];
    let attesaErr = null;
    for (const uid of s.accounts || []) for (const stFiltro of [null, 'PDNG']) {
      let key = null, giri = 0;
      do {
        const q = new URLSearchParams({ date_from: from });
        if (stFiltro) q.set('transaction_status', stFiltro);
        if (key) q.set('continuation_key', key);
        let r;
        try { r = await eb('/accounts/' + encodeURIComponent(uid) + '/transactions?' + q, { headers: psu(req) }); }
        catch (e) { if (stFiltro) { attesaErr = String((e && e.message) || e).slice(0, 160); break; } throw e; }
        for (const t of r.transactions || []) {
          const amt = parseFloat((t.transaction_amount && t.transaction_amount.amount) || '0');
          const segno = t.credit_debit_indicator === 'DBIT' ? -1 : 1;
          const contro = segno > 0 ? t.debtor && t.debtor.name : t.creditor && t.creditor.name;
          const desc = [contro, ...(t.remittance_information || [])].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          // La data vera dell'operazione, non quella in cui la banca la contabilizza.
          const data = t.transaction_date || t.value_date || t.booking_date;
          const id = t.entry_reference || t.transaction_id ||
            crypto.createHash('sha1').update([uid, data, amt, desc].join('|')).digest('hex').slice(0, 16);
          const rec = { id, data, importo: Math.round(segno * Math.abs(amt) * 100) / 100, desc };
          if (stFiltro || (t.status && t.status !== 'BOOK')) { if (!attesa.some((x) => x.id === id) && !out.some((x) => x.id === id)) attesa.push({ ...rec, stato: t.status || stFiltro }); } else out.push(rec);
        }
        key = r.continuation_key || null;
      } while (key && ++giri < 20);
    }
    res.status(200).json({ stato: 'AUTHORIZED', valid_until: s.access && s.access.valid_until, tx: out, inAttesa: attesa, attesaErr });
  } catch (e) { fail(res, e); }
}
