/* Žádosti o přístup pro pomocníky – jen pro Petra (hlavní heslo). Používá zvoneček na úvodu brand manuálu (public/zvonek.js).
 * GET  /prehled/api/pristupy            → { ceka: [...], schvaleni: [...], email: bool }
 * POST /prehled/api/pristupy {id, akce} → akce: schvalit | zamitnout | znovu (nový odkaz na heslo) | zrusit */
import { json, zMeho } from '../../../lib/spolecne.js';
import { seznam, akce } from '../../../lib/pristupy.js';

const jenPetr = () => json({ chyba: 'Přístupy spravuje jen Petr.' }, 403);
const chyba = (e) => json({ chyba: /D1_|SQLITE/.test(e.message) ? 'Databáze neodpověděla, zkus to znovu.' : e.message }, 400);

export async function onRequestGet({ env, data }) {
  if (!data.uzivatel?.spravce) return jenPetr();
  try { return json(await seznam(env)); } catch (e) { return chyba(e); }
}

export async function onRequestPost({ request, env, data }) {
  if (!data.uzivatel?.spravce) return jenPetr();
  if (!zMeho(request)) return json({ chyba: 'Neplatný požadavek' }, 403);
  try {
    const d = JSON.parse((await request.text()).slice(0, 2000) || '{}');
    const r = await akce(env, new URL(request.url).origin, d);
    return json(r, r.chyba ? 400 : 200);
  } catch (e) { return chyba(e); }
}
