/* Propojení účtů pro publikaci.
 *
 * Meta (Facebook stránka + Instagram firemní účet):
 *   proměnná META_APP_ID (wrangler.toml), secret META_APP_SECRET, volitelně META_CONFIG_ID (Facebook Login for Business).
 *   /publikace/meta → souhlas → /publikace/meta/zpet: dlouhodobý token uživatele → token stránky (nevyprší)
 *   a ID propojeného Instagramu. Uloží se do KV `pub:meta`.
 * YouTube:
 *   stejný OAuth klient Google jako u GA (GA_OAUTH_ID + GA_OAUTH_SECRET), rozsah youtube.upload + youtube.readonly.
 *   /publikace/google → /publikace/google/zpet uloží refresh token a kanál do KV `pub:yt`.
 *   Pozor: OAuth aplikace v Google Cloud musí být „In production“, v režimu Testing refresh token po 7 dnech vyprší. */
import { oauthSecret } from '../ga.js';
import { b64 } from '../spolecne.js';

export const GRAPH = 'https://graph.facebook.com/v25.0', VERZE = 'v25.0';
export const META_ROZSAHY = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'business_management', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'ads_read', 'ads_management', 'pages_read_user_content', 'pages_messaging', 'instagram_manage_messages'];
export const YT_ROZSAHY = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl';

const stav = () => b64(crypto.getRandomValues(new Uint8Array(18)));
const cookie = (n, v, cesta) => `__Secure-${n}=${v}; Path=${cesta}; Max-Age=600; HttpOnly; Secure; SameSite=Lax`;
const cti = (req, n) => ((req.headers.get('cookie') || '').match(new RegExp('(?:^|; )__Secure-' + n + '=([\\w-]+)')) || [])[1];

/* Odpověď Graph API; chyba Mety jako čitelná zpráva. */
export async function graph(cesta, { metoda = 'GET', param = {}, token, host = GRAPH, cas = 30000 } = {}) {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(param)) if (v != null) p.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (token) p.set('access_token', token);
  const url = host + cesta + (metoda === 'GET' ? '?' + p : '');
  const r = await fetch(url, { method: metoda, body: metoda === 'GET' ? undefined : p, signal: AbortSignal.timeout(cas) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const e = d.error || {}, z = e.error_user_msg || e.message || 'HTTP ' + r.status;
    const err = new Error('Meta: ' + String(z).slice(0, 300) + (e.code ? ` (kód ${e.code}${e.error_subcode ? '/' + e.error_subcode : ''})` : ''));
    err.kod = e.code; err.podkod = e.error_subcode; err.docasna = !!e.is_transient || [1, 2, 4, 17, 32, 341, 9007].includes(e.code);
    throw err;
  }
  return d;
}

/* ---- Meta ---- */
export const metaPripraveno = (env) => !!(env.META_APP_ID && env.META_APP_SECRET);
export function metaStart(req, env) {
  const u = new URL(req.url), s = stav();
  const q = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: u.origin + '/publikace/meta/zpet', state: s, response_type: 'code' });
  if (env.META_CONFIG_ID) q.set('config_id', env.META_CONFIG_ID); else q.set('scope', META_ROZSAHY.join(','));
  return new Response(null, { status: 302, headers: { location: `https://www.facebook.com/${VERZE}/dialog/oauth?` + q, 'cache-control': 'no-store', 'set-cookie': cookie('modeck_meta', s, '/publikace/meta') } });
}
export async function metaZpet(req, env) {
  const u = new URL(req.url), kod = u.searchParams.get('code');
  if (u.searchParams.get('error')) throw new Error('Facebook přístup nepovolil (' + (u.searchParams.get('error_reason') || u.searchParams.get('error')) + ').');
  if (!kod || !cti(req, 'modeck_meta') || cti(req, 'modeck_meta') !== u.searchParams.get('state')) throw new Error('Odkaz vypršel. Zkus to znovu z Publikace.');
  const kratky = await graph('/oauth/access_token', { param: { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, redirect_uri: u.origin + '/publikace/meta/zpet', code: kod } });
  const dlouhy = await graph('/oauth/access_token', { param: { grant_type: 'fb_exchange_token', client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, fb_exchange_token: kratky.access_token } });
  const st = await graph('/me/accounts', { token: dlouhy.access_token, param: { fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}', limit: 50 } });
  const stranky = (st.data || []).map((s) => ({ id: s.id, nazev: s.name, token: s.access_token, obrazek: s.picture?.data?.url || '', ig: s.instagram_business_account ? { id: s.instagram_business_account.id, nazev: '@' + s.instagram_business_account.username, obrazek: s.instagram_business_account.profile_picture_url || '' } : null }));
  if (!stranky.length) throw new Error('Facebook nevrátil žádnou stránku. Při souhlasu je potřeba vybrat stránku Modeck (a Instagram @modeck.cz).');
  const s = stranky.find((x) => /modeck/i.test(x.nazev)) || stranky[0];
  /* Reklamní účty (oprávnění ads_read) pro widget Reklamy v Přehledu. Uživatelský token platí 60 dní. */
  let reklamy = null;
  try {
    const a = await graph('/me/adaccounts', { token: dlouhy.access_token, param: { fields: 'id,name,currency,account_status', limit: 50 } });
    const ucty = (a.data || []).map((x) => ({ id: x.id, nazev: x.name, mena: x.currency, aktivni: x.account_status === 1 }));
    if (ucty.length) reklamy = { ucty, ucet: (ucty.find((x) => x.aktivni && /modeck/i.test(x.nazev)) || ucty.find((x) => x.aktivni) || ucty[0]).id };
  } catch { /* bez ads_read */ }
  const uzivatel = { token: dlouhy.access_token, vyprsi: dlouhy.expires_in ? new Date(Date.now() + dlouhy.expires_in * 1000).toISOString() : null };
  await env.KV.put('pub:meta', JSON.stringify({ stranka: s, ostatni: stranky.filter((x) => x !== s).map(({ token, ...x }) => x), uzivatel, reklamy, kdy: new Date().toISOString() }));
  return s;
}
export const metaUcet = (env) => env.KV.get('pub:meta', 'json');

/* ---- YouTube ---- */
export const ytPripraveno = (env) => !!(env.GA_OAUTH_ID && oauthSecret(env));
export function ytStart(req, env) {
  const u = new URL(req.url), s = stav();
  const q = new URLSearchParams({ client_id: env.GA_OAUTH_ID, redirect_uri: u.origin + '/publikace/google/zpet', response_type: 'code', scope: YT_ROZSAHY, access_type: 'offline', prompt: 'consent select_account', state: s });
  return new Response(null, { status: 302, headers: { location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'cache-control': 'no-store', 'set-cookie': cookie('modeck_yt', s, '/publikace/google') } });
}
export async function ytZpet(req, env) {
  const u = new URL(req.url), kod = u.searchParams.get('code');
  if (u.searchParams.get('error')) throw new Error('Google přístup nepovolil (' + u.searchParams.get('error') + ').');
  if (!kod || !cti(req, 'modeck_yt') || cti(req, 'modeck_yt') !== u.searchParams.get('state')) throw new Error('Odkaz vypršel. Zkus to znovu z Publikace.');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: kod, client_id: env.GA_OAUTH_ID, client_secret: oauthSecret(env), redirect_uri: u.origin + '/publikace/google/zpet' }) });
  const j = await r.json().catch(() => ({}));
  if (!j.refresh_token) throw new Error('Google nevrátil trvalý přístup (' + (j.error_description || j.error || r.status) + ').');
  const k = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: 'Bearer ' + j.access_token } }).then((x) => x.json());
  const c = k.items?.[0];
  if (!c) throw new Error('Tento Google účet nemá YouTube kanál. Při přihlášení vyber účet (nebo značkový účet) kanálu Modeck.');
  const kanal = { id: c.id, nazev: c.snippet.title, obrazek: c.snippet.thumbnails?.default?.url || '' };
  await env.KV.put('pub:yt', JSON.stringify({ rt: j.refresh_token, kanal, kdy: new Date().toISOString() }));
  return kanal;
}
export const ytUcet = (env) => env.KV.get('pub:yt', 'json');
export async function ytToken(env) {
  const u = await ytUcet(env);
  if (!u) throw new Error('YouTube není propojený.');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: u.rt, client_id: env.GA_OAUTH_ID, client_secret: oauthSecret(env) }) });
  const j = await r.json().catch(() => ({}));
  if (j.error === 'invalid_grant') throw new Error('Přístup k YouTube vypršel nebo byl zrušen. Propoj YouTube znovu.');
  if (!j.access_token) throw new Error('Google nevydal přístup k YouTube (' + (j.error || r.status) + ')');
  return j.access_token;
}

/* Přehled pro aplikaci: co je propojené (bez tokenů). */
export async function ucty(env) {
  const [m, y] = await Promise.all([metaUcet(env), ytUcet(env)]);
  /* Která oprávnění Meta opravdu povolila (živě z tokenu propojení). */
  let opravneni = null;
  if (m?.uzivatel?.token) try {
    const r = await graph('/me/permissions', { token: m.uzivatel.token, cas: 8000 });
    opravneni = (r.data || []).filter((x) => x.status === 'granted').map((x) => x.permission);
  } catch { /* token neplatí nebo síť */ }
  return {
    r2: !!env.MEDIA,
    meta: { pripraveno: metaPripraveno(env), stranka: m?.stranka ? { id: m.stranka.id, nazev: m.stranka.nazev, obrazek: m.stranka.obrazek } : null, ig: m?.stranka?.ig || null, kdy: m?.kdy || null, opravneni, chybi: opravneni ? META_ROZSAHY.filter((x) => !opravneni.includes(x)) : null },
    youtube: { pripraveno: ytPripraveno(env), kanal: y?.kanal || null, kdy: y?.kdy || null, audit: env.YT_AUDIT === '1' }
  };
}
export async function odpojit(env, sit) {
  if (sit === 'meta') await env.KV.delete('pub:meta');
  else if (sit === 'youtube') await env.KV.delete('pub:yt');
  else throw new Error('Neplatný požadavek');
  return { ok: true };
}
