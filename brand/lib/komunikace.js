/* Komentáře a zprávy pro Přehled: Instagram, Facebook (komentáře + Messenger), YouTube (komentáře).
 *
 * Tokeny bere z propojení v Publikaci (KV pub:meta, pub:yt). Potřebná oprávnění Meta aplikace:
 *  - instagram_manage_comments (komentáře IG), pages_read_user_content (komentáře FB),
 *  - pages_messaging (Messenger), instagram_manage_messages (Instagram Direct).
 * Chybějící oprávnění se ukáže jako „chyba“ u dané sítě, ostatní fungují dál.
 *
 * „Aby nic neuteklo“: položka je „čeká“, dokud na ni neodpovíme (odpověď od @modeck.cz / stránky Modeck / kanálu)
 * nebo ji v Přehledu neoznačíme jako vyřízenou (KV kom:vyrizeno, seznam ID). Výsledek se cachuje 3 minuty.
 */
import { graph, metaUcet, ytUcet, ytToken } from './pub/ucty.js';

const CACHE = 'kom:data', VYR = 'kom:vyrizeno';
const sekund = (t) => new Date(t).toISOString();

async function igKomentare(s) {
  if (!s.ig) return { chyba: 'Instagram není propojený.' };
  const my = (s.ig.nazev || '').replace(/^@/, '').toLowerCase();
  const r = await graph(`/${s.ig.id}/media`, { token: s.token, param: { limit: 15,
    fields: 'id,caption,permalink,timestamp,media_type,thumbnail_url,media_url,comments_count,comments.limit(25){id,text,username,timestamp,like_count,replies.limit(10){username,text,timestamp}}' } });
  const out = [];
  for (const m of r.data || []) for (const c of m.comments?.data || []) {
    if ((c.username || '').toLowerCase() === my) continue;
    const odp = (c.replies?.data || []).some((x) => (x.username || '').toLowerCase() === my);
    out.push({ id: 'ig:' + c.id, sit: 'instagram', kdo: '@' + c.username, text: c.text || '', kdy: sekund(c.timestamp), odpovezeno: odp,
      odpovedi: (c.replies?.data || []).length, odkaz: m.permalink, k: (m.caption || '').slice(0, 80), nahled: m.thumbnail_url || (m.media_type !== 'VIDEO' ? m.media_url : '') || '' });
  }
  return { polozky: out };
}

async function fbKomentare(s) {
  const r = await graph(`/${s.id}/published_posts`, { token: s.token, param: { limit: 15,
    fields: 'id,message,permalink_url,created_time,full_picture,comments.limit(25).filter(toplevel).order(reverse_chronological){id,message,from{id,name},created_time,permalink_url,comments.limit(10){from{id}}}' } });
  const out = [];
  for (const p of r.data || []) for (const c of p.comments?.data || []) {
    if (c.from?.id === s.id) continue;
    out.push({ id: 'fb:' + c.id, sit: 'facebook', kdo: c.from?.name || 'Komentář na Facebooku', text: c.message || '', kdy: sekund(c.created_time),
      odpovezeno: (c.comments?.data || []).some((x) => x.from?.id === s.id), odpovedi: (c.comments?.data || []).length,
      odkaz: c.permalink_url || p.permalink_url, k: (p.message || '').slice(0, 80), nahled: p.full_picture || '' });
  }
  return { polozky: out };
}

async function ytKomentare(env) {
  const u = await ytUcet(env);
  if (!u?.kanal?.id) return { chyba: 'YouTube není propojený.' };
  const t = await ytToken(env);
  const q = new URLSearchParams({ part: 'snippet,replies', allThreadsRelatedToChannelId: u.kanal.id, maxResults: '30', order: 'time', textFormat: 'plainText' });
  const r = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?' + q, { headers: { authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(20000) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || 'YouTube ' + r.status);
  return { polozky: (d.items || []).filter((x) => x.snippet.topLevelComment.snippet.authorChannelId?.value !== u.kanal.id).map((x) => { const c = x.snippet.topLevelComment.snippet; return {
    id: 'yt:' + x.id, sit: 'youtube', kdo: c.authorDisplayName, text: c.textOriginal || c.textDisplay || '', kdy: sekund(c.publishedAt),
    odpovezeno: (x.replies?.comments || []).some((y) => y.snippet.authorChannelId?.value === u.kanal.id),
    odpovedi: x.snippet.totalReplyCount || 0, odkaz: `https://www.youtube.com/watch?v=${c.videoId}&lc=${x.id}`, k: '', nahled: c.videoId ? `https://i.ytimg.com/vi/${c.videoId}/default.jpg` : '' }; }) };
}

async function zpravy(s, platforma) {
  if (platforma === 'instagram' && !s.ig) return { chyba: 'Instagram není propojený.' };
  const r = await graph(`/${s.id}/conversations`, { token: s.token, param: { platform: platforma, limit: 20,
    fields: 'id,updated_time,unread_count,participants,messages.limit(1){message,from,created_time}' } });
  const my = platforma === 'instagram' ? s.ig.id : s.id;
  const inbox = `https://business.facebook.com/latest/inbox/${platforma === 'instagram' ? 'instagram_direct' : 'messenger'}?asset_id=${s.id}`;
  return { polozky: (r.data || []).map((c) => {
    const m = c.messages?.data?.[0] || {}, ja = m.from?.id === my || (m.from?.username && ('@' + m.from.username) === s.ig?.nazev);
    const kdo = (c.participants?.data || []).find((p) => p.id !== my && p.id !== s.id);
    return { id: (platforma === 'instagram' ? 'igdm:' : 'fbdm:') + c.id + ':' + (m.created_time || c.updated_time), sit: platforma === 'instagram' ? 'instagram' : 'facebook', zprava: true,
      kdo: kdo ? (kdo.username ? '@' + kdo.username : kdo.name) : 'Neznámý', text: (ja ? 'Ty: ' : '') + (m.message || '(příloha)'), kdy: sekund(m.created_time || c.updated_time),
      odpovezeno: ja && !c.unread_count, neprectene: c.unread_count || 0, odkaz: inbox };
  }) };
}

const bezpecne = (p) => p.then((x) => x, (e) => ({ chyba: e.message }));

export async function komunikace(env, { obnovit = false } = {}) {
  let d = !obnovit && await env.KV.get(CACHE, 'json');
  if (!d) {
    const m = await metaUcet(env), s = m?.stranka;
    const [igk, fbk, ytk, fbz, igz] = await Promise.all([
      s?.token ? bezpecne(igKomentare(s)) : { chyba: 'Facebook a Instagram nejsou propojené.' },
      s?.token ? bezpecne(fbKomentare(s)) : { chyba: 'Facebook není propojený.' },
      bezpecne(ytKomentare(env)),
      s?.token ? bezpecne(zpravy(s, 'messenger')) : { chyba: 'Facebook není propojený.' },
      s?.token ? bezpecne(zpravy(s, 'instagram')) : { chyba: 'Instagram není propojený.' }
    ]);
    d = { kdy: new Date().toISOString(), komentare: { instagram: igk, facebook: fbk, youtube: ytk }, zpravy: { facebook: fbz, instagram: igz } };
    await env.KV.put(CACHE, JSON.stringify(d), { expirationTtl: 180 }).catch(() => {});
  }
  const vyr = new Set(await env.KV.get(VYR, 'json') || []);
  const znac = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.polozky ? { polozky: v.polozky.map((x) => ({ ...x, vyrizeno: vyr.has(x.id) })) } : v]));
  return { ...d, komentare: znac(d.komentare), zpravy: znac(d.zpravy) };
}

export async function vyrizeno(env, { id, vyrizeno: ano }) {
  if (typeof id !== 'string' || id.length > 200) throw new Error('Neplatný požadavek');
  const L = (await env.KV.get(VYR, 'json') || []).filter((x) => x !== id);
  if (ano) L.push(id);
  await env.KV.put(VYR, JSON.stringify(L.slice(-3000)));
  return { ok: true };
}
