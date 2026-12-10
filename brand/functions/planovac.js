/* Plánovač publikace: volá ho Worker `modeck-planovac` (cron každé 2 minuty). Veřejné bez hesla – jen zpracuje
 * příspěvky, na které přišel čas (nic jiného neumí), a v KV hlídá, aby neběželo víc běhů najednou. */
import { beh } from '../lib/pub/site.js';
export async function onRequest({ request, env }) {
  const h = { 'cache-control': 'no-store', 'content-type': 'application/json' };
  if (await env.KV.get('pub:bezi')) return new Response('{"bezi":true}', { headers: h });
  await env.KV.put('pub:bezi', '1', { expirationTtl: 60 });
  try { return new Response(JSON.stringify(await beh(env, { origin: new URL(request.url).origin })), { headers: h }); }
  catch (e) { return new Response(JSON.stringify({ chyba: e.message }), { status: 500, headers: h }); }
  finally { await env.KV.delete('pub:bezi').catch(() => {}); }
}
