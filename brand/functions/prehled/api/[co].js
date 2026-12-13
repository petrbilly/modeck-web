/* API Přehledu webu (jen po přihlášení, hlídá functions/_middleware.js). */
import { json, zMeho } from '../../../lib/spolecne.js';
import { navstevnost } from '../../../lib/ga.js';
import { sledujici } from '../../../lib/socialni.js';
import { reklamy } from '../../../lib/reklamy.js';
import { bezici } from '../../../lib/bezici.js';
import { objednavky } from '../../../lib/shopify.js';
import { komunikace, vyrizeno as komVyrizeno } from '../../../lib/komunikace.js';
import { prehled as seoPrehled, navrhy as seoNavrhy, kolo as seoKolo, krok as seoKrok, ulozPlan as seoPlan, tabulky as seoTabulky, znovu as seoZnovu, ukolySync as seoUkoly, ulozText as seoText } from '../../../lib/seo.js';
import { zapsat as seoZapsat } from '../../../lib/seo-zapis.js';
import { navstevy, firmyWeb, webFirma, formulare, vyrizeno } from '../../../lib/prehled.js';

const chyba = (e) => json({ chyba: e.name === 'TimeoutError' ? 'Služba neodpověděla, zkus to znovu.' : /D1_|SQLITE/.test(e.message) ? 'Databáze neodpověděla, zkus to znovu.' : e.message }, 400);

export async function onRequestGet({ request, env, params }) {
  const u = new URL(request.url), dni = +u.searchParams.get('dni') || 28;
  try {
    if (params.co === 'ga') return json(await navstevnost(env, dni));
    if (params.co === 'socialni') return json(await sledujici(env, dni));
    if (params.co === 'reklamy') return json(await reklamy(env, dni));
    if (params.co === 'bezi') return json(await bezici(env, dni));
    if (params.co === 'shopify') return json(await objednavky(env, dni));
    if (params.co === 'weby') return json(await navstevy(env, dni));
    if (params.co === 'firmy') return json(await firmyWeb(env, dni, u.searchParams.get('web') || ''));
    if (params.co === 'komunikace') return json(await komunikace(env, { obnovit: u.searchParams.has('obnovit') }));
    if (params.co === 'formulare') return json(await formulare(env, dni));
    if (params.co === 'seo') { await seoTabulky(env.DB); if (u.searchParams.has('ukoly')) await seoUkoly(env.DB); return json({ ...(await seoPrehled(env)), spravce: true }); }
    if (params.co === 'seo-navrhy') { await seoTabulky(env.DB); return json({ navrhy: await seoNavrhy(env.DB), wp: false, spravce: true }); }
  } catch (e) { return chyba(e); }
  return json({ chyba: 'Neplatný požadavek' }, 404);
}

export async function onRequestPost({ request, env, params }) {
  if (!zMeho(request)) return json({ chyba: 'Neplatný požadavek' }, 403);
  try {
    const d = JSON.parse((await request.text()).slice(0, 20000) || '{}');
    if (params.co === 'firma') return json(await webFirma(env, d));
    if (params.co === 'kom-vyrizeno') return json(await komVyrizeno(env, d));
    if (params.co === 'vyrizeno') return json(await vyrizeno(env, d));
    if (params.co === 'seo-kolo') return json(await seoKolo(env));
    if (params.co === 'seo-text') { await seoTabulky(env.DB); return json(await seoText(env.DB, d)); }
    if (params.co === 'seo-znovu') return json(await seoZnovu(env, d.url));
    if (params.co === 'seo-zapsat') { try { return json(await seoZapsat(env, d)); } catch (e) { return json({ chyba: e.message, propojit: !!e.propojit }, 400); } }
    if (params.co === 'seo-krok') return json(await seoKrok(env, 4));
    if (params.co === 'seo-plan') { await seoTabulky(env.DB); await seoPlan(env.DB, d); return json({ ok: true }); }
  } catch (e) { return chyba(e); }
  return json({ chyba: 'Neplatný požadavek' }, 404);
}
