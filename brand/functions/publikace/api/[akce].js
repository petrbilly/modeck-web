/* API Publikace na sítě (jen po přihlášení, hlídá functions/_middleware.js). Vlastní systém, bez Bufferu. */
import { json, zMeho } from '../../../lib/spolecne.js';
import { nahratZacit, nahratCast, nahratHotovo, nahratZrusit } from '../../../lib/pub/zaklad.js';
import { ucty, odpojit } from '../../../lib/pub/ucty.js';
import { zalozit, seznam, zrusit, presunout, znovu, zdroje } from '../../../lib/pub/prispevky.js';
import * as rek from '../../../lib/reklama.js';
import * as gads from '../../../lib/gads-reklama.js';
import * as sprava from '../../../lib/sprava.js';
import { beh } from '../../../lib/pub/site.js';
import { doporuceni } from '../../../lib/pub/doporuceni.js';
import * as ig from '../../../lib/pub/instagram.js';

const chyba = (e) => json({ chyba: e.name === 'TimeoutError' ? 'Služba neodpověděla, zkus to znovu.' : /D1_|SQLITE/.test(e.message) ? 'Databáze neodpověděla, zkus to znovu.' : e.message }, 400);

export async function onRequest({ request: req, env, params }) {
  const u = new URL(req.url), akce = params.akce;
  try {
    if (req.method === 'GET') {
      if (akce === 'ucty') return json(await ucty(env));
      if (akce === 'reklama-moznosti') return json(await rek.moznosti(env));
      if (akce === 'gads-moznosti') return json(await gads.moznosti(env, u.origin));
      if (akce === 'kampane-seznam') return json(await sprava.seznam(env, +u.searchParams.get('dni') || 28));
      if (akce === 'reklama-video-stav') return json(await rek.stavVidea(env, u.searchParams.get('id')));
      if (akce === 'zdroje') return json(await zdroje(env));
      if (akce === 'ig-prehled') return json(await ig.prehledIg(env));
      if (akce === 'ig-komentare') return json(await ig.komentareIg(env, u.searchParams.has('obnovit')));
      if (akce === 'prispevky') return json(await seznam(env, u.origin));
      if (akce === 'doporuceni') return json(await doporuceni(env, { typ: u.searchParams.get('typ') || 'reel', site: (u.searchParams.get('site') || '').split(',').filter(Boolean) }));
      /* Stav jednoho příspěvku; zároveň posune jeho zveřejňování (funguje i bez plánovače, dokud je stránka otevřená). */
      if (akce === 'stav') { const id = +u.searchParams.get('id'); if (!id) throw new Error('Neplatný požadavek'); await beh(env, { prispevek: id, origin: u.origin }); return json((await seznam(env, u.origin, { jen: id }))[0] || null); }
      return json({ chyba: 'Neplatný požadavek' }, 404);
    }
    if (req.method !== 'POST' || !zMeho(req)) return json({ chyba: 'Neplatný požadavek' }, 403);
    if (akce === 'nahrat-cast') return json(await nahratCast(req, env, u));
    const t = await req.text();
    if (t.length > 200000) return json({ chyba: 'Příliš mnoho textu' }, 413);
    const d = JSON.parse(t || '{}');
    if (akce === 'nahrat-zacit') return json(await nahratZacit(env, d));
    if (akce === 'nahrat-hotovo') return json(await nahratHotovo(env, d));
    if (akce === 'nahrat-zrusit') return json(await nahratZrusit(env, d));
    if (akce === 'zalozit') {
      const p = await zalozit(env, d);
      if (Date.parse(p.kdy) <= Date.now() + 5000) await beh(env, { prispevek: p.id, origin: u.origin });
      return json((await seznam(env, u.origin, { jen: p.id }))[0]);
    }
    if (akce === 'reklama-video') return json(await rek.video(env, d, u.origin));
    if (akce === 'reklama-zalozit') return json(await rek.zalozit(env, d, u.origin));
    if (akce === 'gads-zalozit') return json(await gads.zalozit(env, d, u.origin));
    if (akce === 'kampane-akce') return json(await sprava.akce(env, d));
    if (akce === 'gads-prohlasit') return json(await gads.prohlasit(env));
    if (akce === 'ig-ucet-pridat') return json(await ig.ucetPridat(env, d));
    if (akce === 'ig-ucet-obnovit') return json(await ig.ucetObnovit(env, d));
    if (akce === 'ig-ucet-poznamka') return json(await ig.ucetPoznamka(env, d));
    if (akce === 'ig-ucet-smazat') return json(await ig.ucetSmazat(env, d));
    if (akce === 'ig-namet-ulozit') return json(await ig.nametUlozit(env, d));
    if (akce === 'ig-namet-smazat') return json(await ig.nametSmazat(env, d));
    if (akce === 'ig-strategie') return json(await ig.strategieUlozit(env, d));
    if (akce === 'ig-odpovedet') return json(await ig.odpovedet(env, d));
    if (akce === 'zrusit') return json(await zrusit(env, d));
    if (akce === 'presunout') return json(await presunout(env, d));
    if (akce === 'znovu') { const r = await znovu(env, d); await beh(env, { prispevek: r.prispevek, origin: u.origin }); return json((await seznam(env, u.origin, { jen: r.prispevek }))[0]); }
    if (akce === 'odpojit') return json(await odpojit(env, d.sit));
  } catch (e) { return chyba(e); }
  return json({ chyba: 'Neplatný požadavek' }, 404);
}
