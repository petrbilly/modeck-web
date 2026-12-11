/* Interní část brand manuálu (/prehled/, /publikace/): jen po přihlášení heslem BRAND_HESLO.
 * Funkce běží jen na adresách ze souboru public/_routes.json, zbytek webu je statický a veřejný. */
import { COOKIE, HODIN, HL, html, hmac, stejne, podpis, prihlasen, zMeho, limit, LOGIN, json } from '../lib/spolecne.js';

const KAM = (k) => (/^\/(prehled|publikace)\/$|^\/prehled\/widget\/$/.test(k) ? k : '/prehled/');

export async function onRequest({ request: req, env, next }) {
  const u = new URL(req.url), p = u.pathname;
  /* Veřejné bez hesla: podepsané soubory pro sítě a plánovač (obojí se hlídá samo). */
  if (p.startsWith('/m/') || p === '/planovac') return next();
  if (!env.BRAND_HESLO) return html('<!doctype html><meta charset="utf-8"><p style="font:18px Inter,Arial;margin:40px">Interní část zatím nemá nastavené heslo (secret BRAND_HESLO v Cloudflare → modeck-brand).</p>', 503);
  if (p === '/odhlasit') return new Response(null, { status: 303, headers: { ...HL, location: '/', 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  if (p === '/prihlaseni') {
    if (req.method !== 'POST') return Response.redirect(u.origin + '/prehled/', 302);
    const f = await req.formData(), kam = KAM(String(f.get('kam') || ''));
    if (!zMeho(req)) return html(LOGIN('Zkus to prosím znovu.', kam), 403);
    if (!(await limit(env, 'p:' + (req.headers.get('cf-connecting-ip') || 'x')))) return html(LOGIN('Moc pokusů. Počkej minutu.', kam), 429);
    const [a, b] = await Promise.all([hmac('porovnani', String(f.get('heslo') || '')), hmac('porovnani', env.BRAND_HESLO)]);
    if (!stejne(a, b)) return html(LOGIN('Heslo nesedí.', kam), 401);
    const doKdy = Date.now() + HODIN * 36e5;
    return new Response(null, { status: 303, headers: { ...HL, location: kam, 'set-cookie': `${COOKIE}=${doKdy}.${await podpis(env, String(doKdy))}; Path=/; Max-Age=${HODIN * 3600}; HttpOnly; Secure; SameSite=Lax` } });
  }
  if (p === '/prehled' || p === '/publikace') return Response.redirect(u.origin + p + '/', 302);
  if (!(await prihlasen(req, env))) {
    if (p.includes('/api/')) return json({ chyba: 'Přihlášení vypršelo. Obnov stránku.' }, 401);
    return html(LOGIN('', KAM(p.startsWith('/prehled/widget') ? '/prehled/widget/' : p.replace(/(\/(prehled|publikace)\/).*/, '$1'))), 401);
  }
  const r = await next();
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(HL)) if (k !== 'content-security-policy') h.set(k, v);
  return new Response(r.body, { status: r.status, headers: h });
}
