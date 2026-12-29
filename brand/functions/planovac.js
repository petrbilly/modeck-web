/* Plánovač publikace: volá ho Worker `modeck-planovac` (cron každé 2 minuty). Veřejné bez hesla – jen zpracuje
 * příspěvky, na které přišel čas (nic jiného neumí). Zámek proti souběhu je v D1 (KV má zdarma jen 1 000 zápisů denně,
 * zámek v KV jich spotřeboval 1 440 a shodil přihlášení i cache). */
import { beh } from '../lib/pub/site.js';
import { zaznamenat } from '../lib/socialni.js';
import { merit } from '../lib/pub/uceni.js';
import { obnovitDalsi } from '../lib/pub/instagram.js';
export async function onRequest({ request, env }) {
  const h = { 'cache-control': 'no-store', 'content-type': 'application/json' };
  const ted = Date.now();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS zamky(k TEXT PRIMARY KEY, do_kdy INTEGER)').run();
  const z = await env.DB.prepare('INSERT INTO zamky(k,do_kdy) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET do_kdy=excluded.do_kdy WHERE zamky.do_kdy<?3 RETURNING k')
    .bind('planovac', ted + 60000, ted).first();
  if (!z) return new Response('{"bezi":true}', { headers: h });
  try {
    const v = await beh(env, { origin: new URL(request.url).origin });
    v.sledujici = await zaznamenat(env).catch((e) => 'chyba: ' + e.message); /* jednou denně stav sledujících FB a IG */
    v.zmereno = await merit(env, 3).catch((e) => 'chyba: ' + e.message); /* učení: výkon zveřejněných příspěvků (doporučený čas) */
    v.igUcty = await obnovitDalsi(env).catch((e) => 'chyba: ' + e.message); /* Instagram strategie: jeden sledovaný účet za běh, každý jednou denně */
    return new Response(JSON.stringify(v), { headers: h });
  }
  catch (e) { return new Response(JSON.stringify({ chyba: e.message }), { status: 500, headers: h }); }
  finally { await env.DB.prepare('UPDATE zamky SET do_kdy=0 WHERE k=?').bind('planovac').run().catch(() => {}); }
}
