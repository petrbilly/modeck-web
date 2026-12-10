/* Objednávky e-shopu modeck.cz ze Shopify (Admin GraphQL API).
 * Aplikace „Modeck přehled“ z Shopify Dev Dashboardu (oprávnění read_orders, read_products), nainstalovaná v obchodě.
 * Proměnné: SHOPIFY_SHOP (xxx.myshopify.com), SHOPIFY_CLIENT_ID; secret SHOPIFY_CLIENT_SECRET.
 * Token se získá „client credentials grant“ (platí 24 h) a drží se v KV. read_orders vidí jen posledních 60 dní,
 * takže srovnání u 90 dní je jen částečné. Testovací a zrušené objednávky se nepočítají. Výsledek se drží 30 min v KV. */
export const DNI = [7, 28, 90];
const VERZE = '2025-10';
export const shopifyPripraveno = (env) => !!(env.SHOPIFY_SHOP && env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET);

async function token(env, znovu = false) {
  if (!znovu) { const t = await env.KV.get('shop:token'); if (t) return t; }
  const r = await fetch(`https://${env.SHOPIFY_SHOP}/admin/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, grant_type: 'client_credentials' }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error('Shopify nevydal přístup (' + String(j.error_description || j.error || j.errors || r.status).slice(0, 160) + '). Je aplikace nainstalovaná v obchodě?');
  await env.KV.put('shop:token', j.access_token, { expirationTtl: Math.max(600, (j.expires_in || 86400) - 600) });
  return j.access_token;
}

async function gql(env, query, variables) {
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
  await env.KV.put(k, JSON.stringify(o), { expirationTtl: 1800 });
  return o;
}
