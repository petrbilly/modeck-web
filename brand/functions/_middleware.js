/* Interní část brand manuálu (/prehled/, /publikace/): jen po přihlášení.
 * Petr = hlavní heslo BRAND_HESLO (bez e-mailu). Pomocníci = e-mail + vlastní heslo (žádost → Petr schválí, lib/pristupy.js).
 * Funkce běží jen na adresách ze souboru public/_routes.json, zbytek webu je statický a veřejný. */
import { COOKIE, HL, html, hmac, stejne, prihlasen, relace, SPRAVCE, zMeho, limit, LOGIN, ZADOST, ZADOST_OK, HESLO, json } from '../lib/spolecne.js';
import { zadost, podleOdkazu, nastavitHeslo, overit, aktivni, esc } from '../lib/pristupy.js';

const KAM = (k) => (/^\/(prehled|publikace)\/$|^\/prehled\/widget\/$/.test(k) ? k : '/prehled/');
const ip = (req) => req.headers.get('cf-connecting-ip') || 'x';
const presmeruj = (kam, h = new Headers()) => { for (const [k, v] of Object.entries(HL)) h.set(k, v); h.set('location', kam); return new Response(null, { status: 303, headers: h }); };

export async function onRequest({ request: req, env, next, data }) {
  const u = new URL(req.url), p = u.pathname;
  /* Veřejné bez hesla: podepsané soubory pro sítě a plánovač (obojí se hlídá samo). */
  if (p.startsWith('/m/') || p === '/planovac') return next();
  if (!env.BRAND_HESLO) return html('<!doctype html><meta charset="utf-8"><p style="font:18px Inter,Arial;margin:40px">Interní část zatím nemá nastavené heslo (secret BRAND_HESLO v Cloudflare → modeck-brand).</p>', 503);
  if (p === '/odhlasit') {
    const h = new Headers();
    h.append('set-cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
    h.append('set-cookie', `${SPRAVCE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`);
    return presmeruj('/', h);
  }

  /* Žádost o přístup (veřejná) */
  if (p === '/prihlaseni/zadost') {
    if (req.method !== 'POST') return html(ZADOST('', {}, esc));
    const f = await req.formData(), d = { jmeno: f.get('jmeno'), email: f.get('email'), poznamka: f.get('poznamka') };
    if (!zMeho(req)) return html(ZADOST('Zkus to prosím znovu.', d, esc), 403);
    if (f.get('web')) return html(ZADOST_OK('tvůj e-mail')); /* past na roboty */
    if (!(await limit(env, 'z:' + ip(req), 3))) return html(ZADOST('Moc pokusů. Počkej minutu.', d, esc), 429);
    const r = await zadost(env, d).catch((e) => ({ chyba: 'Nepodařilo se uložit, zkus to znovu. (' + e.message + ')' }));
    if (r.chyba) return html(ZADOST(esc(r.chyba), d, esc), 400);
    return html(ZADOST_OK(esc(String(d.email).trim().toLowerCase())));
  }
  /* Nastavení hesla z odkazu v e-mailu (veřejné, hlídá ho jednorázový odkaz) */
  if (p === '/prihlaseni/heslo') {
    if (req.method !== 'POST') {
      const t = u.searchParams.get('t') || '', r = await podleOdkazu(env, t).catch(() => null);
      return r ? html(HESLO('', esc(t), esc(r.jmeno.split(/\s+/)[0]), esc(r.email))) : html(HESLO(), 410);
    }
    const f = await req.formData(), t = String(f.get('t') || ''), h1 = String(f.get('heslo') || ''), h2 = String(f.get('heslo2') || '');
    if (!zMeho(req)) return html(HESLO(), 403);
    if (!(await limit(env, 'h:' + ip(req)))) return html(HESLO(), 429);
    const r0 = await podleOdkazu(env, t);
    if (!r0) return html(HESLO(), 410);
    const znovu = (ch) => html(HESLO(ch, esc(t), esc(r0.jmeno.split(/\s+/)[0]), esc(r0.email)), 400);
    if (h1.length < 10 || h1.length > 200) return znovu('Heslo musí mít aspoň 10 znaků.');
    if (h1 !== h2) return znovu('Hesla se neshodují.');
    const r = await nastavitHeslo(env, t, h1);
    if (!r) return html(HESLO(), 410);
    return presmeruj('/prehled/', await relace(env, 'u' + r.id));
  }
  /* Přihlášení */
  if (p === '/prihlaseni') {
    if (req.method !== 'POST') return Response.redirect(u.origin + '/prehled/', 302);
    const f = await req.formData(), kam = KAM(String(f.get('kam') || ''));
    if (!zMeho(req)) return html(LOGIN('Zkus to prosím znovu.', kam), 403);
    if (!(await limit(env, 'p:' + ip(req)))) return html(LOGIN('Moc pokusů. Počkej minutu.', kam), 429);
    const heslo = String(f.get('heslo') || ''), email = String(f.get('email') || '').trim();
    const [a, b] = await Promise.all([hmac('porovnani', heslo), hmac('porovnani', env.BRAND_HESLO)]);
    if (stejne(a, b)) return presmeruj(kam, await relace(env));
    const r = email && (await overit(env, email, heslo).catch(() => null));
    if (!r) return html(LOGIN(email ? 'E-mail nebo heslo nesedí.' : 'Heslo nesedí. Máš-li vlastní přístup, vyplň i e-mail.', kam), 401);
    return presmeruj(kam, await relace(env, 'u' + r.id));
  }
  if (p === '/prehled' || p === '/publikace') return Response.redirect(u.origin + p + '/', 302);

  let kdo = await prihlasen(req, env);
  /* Pomocník: přístup musí pořád platit (Petr ho mohl zrušit). */
  if (kdo && !kdo.spravce) {
    const r = await aktivni(env, kdo.id).catch(() => null);
    kdo = r ? { ...kdo, jmeno: r.jmeno, email: r.email } : null;
  }
  if (!kdo) {
    if (p.includes('/api/')) return json({ chyba: 'Přihlášení vypršelo. Obnov stránku.' }, 401);
    return html(LOGIN('', KAM(p.startsWith('/prehled/widget') ? '/prehled/widget/' : p.replace(/(\/(prehled|publikace)\/).*/, '$1'))), 401);
  }
  data.uzivatel = kdo;
  const r = await next();
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(HL)) if (k !== 'content-security-policy') h.set(k, v);
  return new Response(r.body, { status: r.status, headers: h });
}
