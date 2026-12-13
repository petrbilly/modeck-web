/* Objednávky e-shopu modeck.cz ze Shopify (Admin GraphQL API).
 * Aplikace „Modeck přehled“ z Shopify Dev Dashboardu (org MODECK, oprávnění read_orders, read_products, starší postup
 * instalace). Proměnné: SHOPIFY_SHOP (xxx.myshopify.com), SHOPIFY_CLIENT_ID; secret SHOPIFY_CLIENT_SECRET.
 * Od 13. 12. 2026 i zápis pro SEO (write_products, write_content, write_files) – viz lib/seo-zapis.js.
 * Přístup: /prehled/shopify → souhlas v adminu obchodu → /prehled/shopify/zpet uloží expirující offline token (1 h) + refresh token (90 dní, obnovuje se sám) do KV `shop:offline`.
 * Záloha: client credentials grant (token 24 h, KV `shop:token`) – funguje jen pro obchod ve stejné organizaci. read_orders vidí jen posledních 60 dní,
 * takže srovnání u 90 dní je jen částečné. Testovací a zrušené objednávky se nepočítají. Výsledek se drží 30 min v KV. */
export const DNI = [7, 28, 90];
const VERZE = '2026-10';
/* Udělená oprávnění (uložená při propojení). */
export async function shopifyScope(env, potreba = '') {
  const o = await env.KV.get('shop:offline', 'json'), sc = String(o?.scope || '');
  if (!potreba || sc.includes(potreba)) return sc;
  /* Oprávnění se dají změnit i v adminu obchodu (nová verze aplikace) – zjistit skutečný stav a uložit. */
  const d = await gql(env, '{currentAppInstallation{accessScopes{handle}}}').catch(() => null);
  const nove = (d?.currentAppInstallation?.accessScopes || []).map((x) => x.handle).join(',');
  if (nove && o) await env.KV.put('shop:offline', JSON.stringify({ ...o, scope: nove })).catch(() => {});
  return nove || sc;
}
export const shopifyPripraveno = (env) => !!(env.SHOPIFY_SHOP && env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET);

/* Zápis pro SEO (Opravy krok po kroku): popisy a titulky (metapole global), alt texty fotek (fileUpdate). */
const SCOPE = 'read_orders,read_products,write_products,read_content,write_content,read_files,write_files';
const enc = new TextEncoder();
const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/* Propojení obchodu (OAuth, starší postup instalace). */
export function shopifyStart(req, env) {
  const u = new URL(req.url), st = b64(crypto.getRandomValues(new Uint8Array(18)));
  const q = new URLSearchParams({ client_id: env.SHOPIFY_CLIENT_ID, scope: SCOPE, redirect_uri: u.origin + '/prehled/shopify/zpet', state: st });
  return new Response(null, { status: 302, headers: { location: `https://${env.SHOPIFY_SHOP}/admin/oauth/authorize?` + q, 'cache-control': 'no-store', 'set-cookie': `__Secure-modeck_shop=${st}; Path=/prehled/shopify; Max-Age=600; HttpOnly; Secure; SameSite=Lax` } });
}
export async function shopifyZpet(req, env) {
  const u = new URL(req.url), p = u.searchParams;
  const c = ((req.headers.get('cookie') || '').match(/(?:^|; )__Secure-modeck_shop=([\w-]+)/) || [])[1];
  if (!p.get('code') || !c || c !== p.get('state')) throw new Error('Odkaz vypršel. Zkus to znovu z Přehledu.');
  if (!/^[a-z0-9-]+\.myshopify\.com$/.test(p.get('shop') || '')) throw new Error('Neplatný obchod.');
  /* Ověření podpisu od Shopify (HMAC SHA-256 se secretem aplikace). */
  const zprava = [...p.entries()].filter(([k]) => k !== 'hmac').sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('&');
  const k = await crypto.subtle.importKey('raw', enc.encode(env.SHOPIFY_CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  if (hex(await crypto.subtle.sign('HMAC', k, enc.encode(zprava))) !== p.get('hmac')) throw new Error('Podpis od Shopify nesedí.');
  /* Shopify přijímá jen expirující offline tokeny: přístup 1 h + obnovovací token 90 dní (obnovuje se sám v token()). */
  const r = await fetch(`https://${p.get('shop')}/admin/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, code: p.get('code'), expiring: 1 }) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error('Shopify nevydal přístup (' + String(j.error_description || j.error || r.status).slice(0, 160) + ').');
  await ulozit(env, j, p.get('shop'));
  await env.KV.delete('shop:7'); await env.KV.delete('shop:28'); await env.KV.delete('shop:90');
  return p.get('shop');
}

async function ulozit(env, j, shop) {
  const t = Date.now();
  await env.KV.put('shop:offline', JSON.stringify({ token: j.access_token, vyprsi: j.expires_in ? new Date(t + j.expires_in * 1000).toISOString() : null,
    refresh: j.refresh_token || null, refresh_vyprsi: j.refresh_token_expires_in ? new Date(t + j.refresh_token_expires_in * 1000).toISOString() : null,
    shop, scope: j.scope, kdy: new Date(t).toISOString() }));
}
/* Obnova expirujícího tokenu přes refresh token; nový refresh token se hned ukládá (starý pak přestane platit). */
async function obnovit(env, o) {
  if (await env.KV.get('shop:obnova')) { await new Promise((r) => setTimeout(r, 2500)); const n = await env.KV.get('shop:offline', 'json'); if (n?.token !== o.token) return n.token; }
  await env.KV.put('shop:obnova', '1', { expirationTtl: 60 });
  try {
    const r = await fetch(`https://${o.shop}/admin/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: o.refresh }), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) { if (r.status === 400 || r.status === 401) await env.KV.delete('shop:offline'); throw new Error('Shopify přístup vypršel, propoj obchod znovu (' + String(j.error_description || j.error || r.status).slice(0, 120) + ').'); }
    await ulozit(env, j, o.shop);
    return j.access_token;
  } finally { await env.KV.delete('shop:obnova').catch(() => {}); }
}

async function token(env, znovu = false) {
  const o = await env.KV.get('shop:offline', 'json');
  if (o?.token && o.refresh) return (!znovu && o.vyprsi && Date.parse(o.vyprsi) - Date.now() > 5 * 6e4) ? o.token : obnovit(env, o);
  if (o?.token && !o.refresh) await env.KV.delete('shop:offline'); /* starý trvalý token už Shopify nebere */
  if (!znovu) { const t = await env.KV.get('shop:token'); if (t) return t; }
  const r = await fetch(`https://${env.SHOPIFY_SHOP}/admin/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, grant_type: 'client_credentials' }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error('Shopify nevydal přístup (' + String(j.error_description || j.error || j.errors || r.status).slice(0, 160) + '). Je aplikace nainstalovaná v obchodě?');
  await env.KV.put('shop:token', j.access_token, { expirationTtl: Math.max(600, (j.expires_in || 86400) - 600) });
  return j.access_token;
}

export async function gql(env, query, variables) {
  for (let pokus = 0; pokus < 2; pokus++) {
    const r = await fetch(`https://${env.SHOPIFY_SHOP}/admin/api/${VERZE}/graphql.json`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-shopify-access-token': await token(env, pokus > 0) }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(25000) });
    if (r.status === 401 && pokus === 0) continue;
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.errors) throw new Error('Shopify: ' + String((d.errors && (d.errors[0]?.message || d.errors)) || r.status).slice(0, 200));
    return d.data;
  }
}

const Q = `query($q:String!,$po:String){orders(first:250,after:$po,query:$q,sortKey:CREATED_AT){pageInfo{hasNextPage endCursor}
 nodes{createdAt cancelledAt test currentTotalPriceSet{shopMoney{amount currencyCode}} lineItems(first:30){nodes{title quantity}}}}}`;

export async function objednavky(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  if (!shopifyPripraveno(env)) return { nastavit: true };
  const off = await env.KV.get('shop:offline', 'json');
  if (!off?.refresh && !(await env.KV.get('shop:token'))) {
    try { await token(env); } catch { return { nastavit: true, propojit: true }; }
  }
  const k = 'shop:' + dni, ulozene = await env.KV.get(k, 'json');
  if (ulozene) return ulozene;
  const zpet = Math.min(2 * dni, 60), od = new Date(Date.now() - zpet * 864e5).toISOString().slice(0, 10);
  const vse = []; let po = null;
  for (let i = 0; i < 20; i++) {
    const d = await gql(env, Q, { q: `created_at:>=${od}`, po });
    vse.push(...d.orders.nodes);
    if (!d.orders.pageInfo.hasNextPage) break;
    po = d.orders.pageInfo.endCursor;
  }
  const hranice = Date.now() - dni * 864e5, platne = vse.filter((o) => !o.test && !o.cancelledAt);
  const sec = (l) => ({ pocet: l.length, trzby: l.reduce((a, o) => a + (+o.currentTotalPriceSet.shopMoney.amount || 0), 0) });
  const ted = platne.filter((o) => Date.parse(o.createdAt) >= hranice), pred = platne.filter((o) => Date.parse(o.createdAt) < hranice);
  const dny = {}, produkty = {};
  for (const o of ted) {
    const d = new Date(Date.parse(o.createdAt) + 3600e3).toISOString().slice(0, 10);
    (dny[d] ||= { pocet: 0, trzby: 0 }).pocet++; dny[d].trzby += +o.currentTotalPriceSet.shopMoney.amount || 0;
    for (const p of o.lineItems.nodes) produkty[p.title] = (produkty[p.title] || 0) + p.quantity;
  }
  const o = { dni, kdy: new Date().toISOString(), mena: platne[0]?.currentTotalPriceSet.shopMoney.currencyCode || 'CZK',
    ted: sec(ted), pred: 2 * dni <= 60 ? sec(pred) : null, dny,
    produkty: Object.entries(produkty).sort((a, b) => b[1] - a[1]).slice(0, 10), castecne: dni > 60 };
  await env.KV.put(k, JSON.stringify(o), { expirationTtl: 1800 }).catch(() => {});
  return o;
}
