/* Sledující na Facebooku a Instagramu. Aktuální počty bere z Graph API tokenem stránky (propojení v Publikaci),
 * vývoj v čase z denních záznamů v D1 `stat_den` (den, klic, hodnota), které jednou denně ukládá plánovač. */
import { graph, metaUcet } from './pub/ucty.js';

export const DNI = [7, 28, 90];
const den = (d = new Date()) => new Date(d.getTime() + 3600e3).toISOString().slice(0, 10); // přibližně Praha
let tabulka = null;
const pripravit = (db) => tabulka ||= db.prepare('CREATE TABLE IF NOT EXISTS stat_den(den TEXT, klic TEXT, hodnota REAL, PRIMARY KEY(den, klic))').run().catch((e) => { tabulka = null; throw e; });

export async function aktualne(env) {
  const m = await metaUcet(env), s = m?.stranka;
  if (!s?.token) return null;
  const [fb, ig] = await Promise.all([
    graph(`/${s.id}`, { token: s.token, param: { fields: 'followers_count,fan_count,name' } }).catch((e) => ({ chyba: e.message })),
    s.ig ? graph(`/${s.ig.id}`, { token: s.token, param: { fields: 'followers_count,follows_count,media_count,username' } }).catch((e) => ({ chyba: e.message })) : null
  ]);
  return {
    facebook: fb.chyba ? { chyba: fb.chyba } : { nazev: fb.name, sledujici: fb.followers_count ?? null, fanousci: fb.fan_count ?? null },
    instagram: !ig ? null : ig.chyba ? { chyba: ig.chyba } : { nazev: '@' + ig.username, sledujici: ig.followers_count ?? null, sleduje: ig.follows_count ?? null, prispevky: ig.media_count ?? null }
  };
}

/* Denní záznam (volá plánovač; uloží se jen jednou za den). */
export async function zaznamenat(env) {
  const d = den();
  if (await env.KV.get('stat:den:' + d).catch(() => null)) return false;
  await pripravit(env.DB);
  if (await env.DB.prepare('SELECT 1 FROM stat_den WHERE den=? LIMIT 1').bind(d).first()) return false; /* záloha, když KV nejde zapsat */
  const a = await aktualne(env);
  if (!a) return false;
  await pripravit(env.DB);
  const hodnoty = [['fb_sledujici', a.facebook?.sledujici], ['ig_sledujici', a.instagram?.sledujici], ['ig_prispevky', a.instagram?.prispevky]].filter(([, v]) => Number.isFinite(v));
  if (!hodnoty.length) return false;
  await env.DB.batch(hodnoty.map(([k, v]) => env.DB.prepare('INSERT INTO stat_den(den,klic,hodnota) VALUES(?,?,?) ON CONFLICT(den,klic) DO UPDATE SET hodnota=excluded.hodnota').bind(d, k, v)));
  await env.KV.put('stat:den:' + d, '1', { expirationTtl: 2 * 86400 }).catch(() => {});
  return true;
}

export async function sledujici(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const a = await aktualne(env);
  if (!a) return { nastavit: true };
  await pripravit(env.DB);
  await zaznamenat(env).catch(() => {});
  const od = den(new Date(Date.now() - dni * 864e5));
  const r = await env.DB.prepare('SELECT den, klic, hodnota FROM stat_den WHERE den>=? ORDER BY den').bind(od).all();
  const rada = {}; for (const x of r.results) (rada[x.klic] ||= []).push([x.den, x.hodnota]);
  const zmena = (k, ted) => { const z = rada[k]?.[0]; return z && Number.isFinite(ted) && z[0] < den() ? { od: z[0], o: ted - z[1] } : null; };
  return { dni, kdy: new Date().toISOString(), ...a, rada, zmena: { facebook: zmena('fb_sledujici', a.facebook?.sledujici), instagram: zmena('ig_sledujici', a.instagram?.sledujici) } };
}
