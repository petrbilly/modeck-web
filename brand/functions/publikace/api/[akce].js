/* API Publikace na sítě (jen po přihlášení, hlídá functions/_middleware.js). */
import { json, zMeho } from '../../../lib/spolecne.js';
import { kanaly, historie, publikovano, fronta, stavSouboru, cast, zalozit, zWebu, publikovat, jeZdroj } from '../../../lib/buffer.js';

export async function onRequest({ request: req, env, params }) {
  const u = new URL(req.url), akce = params.akce;
  if (!env.BUFFER_API_KEY) return json({ chyba: 'Chybí napojení na Buffer (secret BUFFER_API_KEY v Cloudflare → modeck-brand).' }, 503);
  try {
    if (req.method === 'GET') {
      if (akce === 'kanaly') return json(await kanaly(env));
      if (akce === 'historie') return json(await historie(env, u.searchParams.has('obnovit')));
      if (akce === 'publikovano') return json(await publikovano(env));
      if (akce === 'fronta') return json(await fronta(env, u.searchParams.has('obnovit')));
      if (akce === 'stav') { const ids = (u.searchParams.get('ids') || '').split(',').filter((i) => /^[\w-]{6,64}$/.test(i)).slice(0, 10); return json(ids.length ? await stavSouboru(env, ids) : []); }
      return json({ chyba: 'Neplatný požadavek' }, 404);
    }
    if (req.method !== 'POST' || !zMeho(req)) return json({ chyba: 'Neplatný požadavek' }, 403);
    if (akce === 'cast') return json(await cast(req, env, u));
    const t = await req.text();
    if (t.length > 100000) return json({ chyba: 'Příliš mnoho textu' }, 413);
    const d = JSON.parse(t || '{}');
    if (akce === 'zalozit') return json(await zalozit(env, d));
    if (akce === 'zweb') return json(await zWebu(env, u, d));
    if (akce === 'zapomenout') { if (!jeZdroj(d.cesta)) throw new Error('Neplatný požadavek'); await env.KV.delete('pz:' + d.cesta); return json({ ok: true }); }
    if (akce === 'publikovat') return json(await publikovat(env, d));
  } catch (e) { return json({ chyba: e.message }, 400); }
  return json({ chyba: 'Neplatný požadavek' }, 404);
}
