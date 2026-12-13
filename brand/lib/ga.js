/* Návštěvnost e-shopu modeck.cz z Google Analytics 4 (převzato z brand manuálu AMiT).
 * Proměnná GA_SLUZBA = číslo služby GA4. Přístup dvěma způsoby:
 *  a) Google účet Petra (OAuth, jen čtení): proměnná GA_OAUTH_ID + secret GA_OAUTH_SECRET, trvalý refresh token
 *     uloží /prehled/google do KV (ga:oauth). GA účet Modecku servisní účty odmítá, proto je tohle hlavní cesta.
 *  b) servisní účet: secret GA_KLIC = celý JSON klíč s rolí Prohlížející.
 * Výsledek se drží hodinu v KV (ga:<sluzba>:<dni>). */
export const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
/* Propojení Google účtu v Přehledu žádá i Google Ads (čtení kampaní, útraty a konverzí přes Google Ads API). */
export const ADS_SCOPE = 'https://www.googleapis.com/auth/adwords';
export const OAUTH_SCOPE = SCOPE + ' ' + ADS_SCOPE;
/* GA_OAUTH_SECRET může být samotný klíč, nebo celý JSON stažený z Google Cloud ({"web":{"client_secret":…}}). */
export function oauthSecret(env) {
  const s = (env.GA_OAUTH_SECRET || '').trim();
  if (!s.startsWith('{')) return s;
  try { const j = JSON.parse(s); return (j.web || j.installed || j).client_secret || ''; } catch { return ''; }
}
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/* Přihlášení přes Google účet: přístupový token z uloženého refresh tokenu. */
export async function tokenOAuth(env, rt) {
  const r = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: env.GA_OAUTH_ID, client_secret: oauthSecret(env) }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (j.error === 'invalid_grant') { await env.KV.delete('ga:oauth'); throw new Error('Přístup ke Google Analytics vypršel nebo byl zrušen. Propoj Google účet znovu.'); }
  if (!j.access_token) throw new Error('Google nevydal přístup (' + (j.error || r.status) + ')');
  return j.access_token;
}
export const oauthPripraveno = (env) => !!(env.GA_OAUTH_ID && oauthSecret(env));
export const DNI = [7, 28, 90];
const UDAL = ['view_item', 'add_to_cart', 'begin_checkout', 'purchase', 'generate_lead', 'form_sent'];
const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = new TextEncoder();

async function token(k, env) {
  const t = Math.floor(Date.now() / 1000), cast = (o) => b64(enc.encode(JSON.stringify(o))), url = env.GA_URL ? env.GA_URL + '/token' : 'https://oauth2.googleapis.com/token';
  const co = cast({ alg: 'RS256', typ: 'JWT' }) + '.' + cast({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3000 });
  const der = Uint8Array.from(atob(k.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const pk = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const jwt = co + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pk, enc.encode(co))));
  const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error('Google nepřijal klíč GA_KLIC');
  return j.access_token;
}

export async function navstevnost(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const SLUZBA = String(env.GA_SLUZBA || '').trim();
  const rt = oauthPripraveno(env) ? await env.KV.get('ga:oauth') : null;
  if ((!rt && !env.GA_KLIC) || !/^\d{6,12}$/.test(SLUZBA)) return { nastavit: true, sluzba: !!SLUZBA, oauth: oauthPripraveno(env) };
  const ulozene = await env.KV.get('ga:' + SLUZBA + ':' + dni, 'json');
  if (ulozene) return ulozene;
  let tok;
  if (rt) tok = await tokenOAuth(env, rt);
  else {
    let k;
    try { k = JSON.parse(env.GA_KLIC); if (!k.client_email || !k.private_key) throw 0; } catch { throw new Error('GA_KLIC není celý JSON klíč servisního účtu'); }
    tok = await token(k, env);
  }
  const ted = { startDate: dni + 'daysAgo', endDate: 'yesterday', name: 'ted' }, pred = { startDate: 2 * dni + 'daysAgo', endDate: dni + 1 + 'daysAgo', name: 'pred' };
  const m = (...a) => a.map((name) => ({ name })), je = (fieldName, value, matchType = 'EXACT') => ({ filter: { fieldName, stringFilter: { matchType, value } } });
  const top = (metricName) => [{ metric: { metricName }, desc: true }];
  const sada = async (requests) => {
    const r = await fetch(`${env.GA_URL || 'https://analyticsdata.googleapis.com'}/v1beta/properties/${SLUZBA}:batchRunReports`, { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ requests }), signal: AbortSignal.timeout(20000) });
    if (r.status === 403) throw new Error('Účet nemá v Google Analytics přístup ke službě ' + SLUZBA + ', nebo není zapnuté Google Analytics Data API');
    if (!r.ok) { const e = (await r.json().catch(() => ({}))).error || {}; console.log('ga', r.status, JSON.stringify(e).slice(0, 600)); throw new Error('Google Analytics neodpověděly (' + r.status + (e.message ? ': ' + String(e.message).slice(0, 220) : '') + ')'); }
    return (await r.json()).reports;
  };
  const [[souhrn, udal, vyvoj, kanal, prod], [kraj, zdroj, zeme, formK, formS], [den, denF]] = await Promise.all([
    sada([
      { dateRanges: [ted, pred], metrics: m('activeUsers', 'sessions', 'engagementRate') },
      { dateRanges: [ted, pred], dimensions: m('eventName'), metrics: m('eventCount'), dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: UDAL } } } },
      { dateRanges: [ted], dimensions: m('date'), metrics: m('activeUsers'), orderBys: [{ dimension: { dimensionName: 'date' } }] },
      { dateRanges: [ted], dimensions: m('sessionDefaultChannelGroup'), metrics: m('sessions'), orderBys: top('sessions'), limit: 10 },
      { dateRanges: [ted], dimensions: m('pagePath'), metrics: m('screenPageViews'), dimensionFilter: je('pagePath', '/produkty/', 'CONTAINS'), orderBys: top('screenPageViews'), limit: 10 }]),
    sada([
      { dateRanges: [ted], dimensions: m('region'), metrics: m('activeUsers'), dimensionFilter: je('countryId', 'CZ'), orderBys: top('activeUsers'), limit: 15 },
      { dateRanges: [ted], dimensions: m('sessionSourceMedium'), metrics: m('sessions'), orderBys: top('sessions'), limit: 10 },
      { dateRanges: [ted], dimensions: m('country', 'countryId'), metrics: m('activeUsers'), orderBys: top('activeUsers'), limit: 60 },
      { dateRanges: [ted], dimensions: m('sessionDefaultChannelGroup'), metrics: m('eventCount'), dimensionFilter: je('eventName', 'purchase'), orderBys: top('eventCount'), limit: 10 },
      { dateRanges: [ted], dimensions: m('pagePath'), metrics: m('screenPageViews'), orderBys: top('screenPageViews'), limit: 10 }]),
    /* přehled po dnech, týdnech a měsících: rok zpět včetně dneška */
    sada([
      { dateRanges: [{ startDate: '400daysAgo', endDate: 'today' }], dimensions: m('date'), metrics: m('sessions') },
      { dateRanges: [{ startDate: '400daysAgo', endDate: 'today' }], dimensions: m('date'), metrics: m('eventCount'), dimensionFilter: je('eventName', 'purchase') }])]);
  const radky = (r) => r?.rows || [], d = (r) => radky(r).map((x) => [x.dimensionValues[0].value, +x.metricValues[0].value]);
  const s = { ted: [0, 0, 0], pred: [0, 0, 0] }, u = { ted: {}, pred: {} };
  for (const x of radky(souhrn)) s[x.dimensionValues[0].value] = x.metricValues.map((v) => +v.value);
  for (const x of radky(udal)) u[x.dimensionValues[1].value][x.dimensionValues[0].value] = +x.metricValues[0].value;
  const o = { dni, kdy: new Date().toISOString(), souhrn: s, udalosti: u, vyvoj: d(vyvoj), kanaly: d(kanal), produkty: d(prod), kraje: d(kraj), zdroje: d(zdroj), zeme: radky(zeme).map((x) => [x.dimensionValues[1].value, +x.metricValues[0].value]), nakupKanaly: d(formK), stranky: d(formS), dny: Object.fromEntries(d(den)), dnyNakup: Object.fromEntries(d(denF)) };
  await env.KV.put('ga:' + SLUZBA + ':' + dni, JSON.stringify(o), { expirationTtl: 3600 }).catch(() => {});
  return o;
}

/* Obecný dotaz na GA4 (batchRunReports) pod propojeným Google účtem – používá ho widget Reklamy (Google Ads přes GA4).
 * Vrací pole reportů, nebo null, když GA není propojené. */
export async function gaDotaz(env, requests) {
  const SLUZBA = String(env.GA_SLUZBA || '').trim();
  const rt = oauthPripraveno(env) ? await env.KV.get('ga:oauth') : null;
  if (!rt || !/^\d{6,12}$/.test(SLUZBA)) return null;
  const tok = await tokenOAuth(env, rt);
  const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${SLUZBA}:batchRunReports`, { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ requests }), signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google Analytics: ' + String(d.error?.message || r.status).slice(0, 200));
  return d.reports || [];
}
