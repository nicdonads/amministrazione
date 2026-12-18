import { eb, guard, fail, psu } from './_eb.js';

// Saldo contabilizzato dei conti della sessione (somma dei conti collegati).
// Prima il saldo disponibile, poi (se la banca non lo manda) quello contabilizzato.
const ORDINE = ['ITAV', 'CLAV', 'XPCD', 'FWAV', 'OPAV', 'ITBD', 'CLBD', 'OPBD', 'PRCD'];

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const { session_id } = req.body || {};
    if (!session_id) return res.status(400).json({ error: 'Manca la sessione' });
    const s = await eb('/sessions/' + encodeURIComponent(session_id));
    if (s.status && s.status !== 'AUTHORIZED') return res.status(200).json({ stato: s.status });
    let saldo = 0, trovati = 0, cont = 0, contOk = 0;
    const tipi = [];
    const conti = [];
    for (const uid of s.accounts || []) {
      const r = await eb('/accounts/' + encodeURIComponent(uid) + '/balances', { headers: psu(req) });
      const lista = (r.balances || []).filter((b) => b.balance_amount && b.balance_amount.amount != null);
      if (!lista.length) continue;
      const rank = (b) => { const i = ORDINE.indexOf(String(b.balance_type || '').toUpperCase()); return i < 0 ? 99 : i; };
      lista.sort((a, b) => rank(a) - rank(b));
      const b = lista[0];
      const val = (x) => (x.credit_debit_indicator === 'DBIT' ? -1 : 1) * parseFloat(x.balance_amount.amount);
      lista.forEach((x) => tipi.push(String(x.balance_type || '?') + ':' + (Math.round(val(x) * 100) / 100)));
      // Saldo contabile: solo i movimenti già contabilizzati.
      const bk = ['CLBD', 'ITBD', 'OPBD'].map((t) => lista.find((x) => String(x.balance_type || '').toUpperCase() === t)).find(Boolean);
      if (bk && Number.isFinite(val(bk))) { cont += val(bk); contOk++; }
      const segno = b.credit_debit_indicator === 'DBIT' ? -1 : 1;
      const v = segno * parseFloat(b.balance_amount.amount);
      if (!Number.isFinite(v)) continue;
      saldo += v; trovati++;
      conti.push({ tipo: b.balance_type, importo: Math.round(v * 100) / 100 });
    }
    if (!trovati) return res.status(200).json({ stato: 'AUTHORIZED', saldo: null });
    res.status(200).json({ stato: 'AUTHORIZED', saldo: Math.round(saldo * 100) / 100, conti, tipi, contabile: contOk === trovati ? Math.round(cont * 100) / 100 : null });
  } catch (e) { fail(res, e); }
}
