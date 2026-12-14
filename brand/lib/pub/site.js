/* Zveřejňování na sítě po krocích. Každý cíl (síť příspěvku) postupuje stavem v `krok` (JSON):
 * Instagram potřebuje kontejner, který Meta zpracuje (u videa i minuty), takže se stav kontroluje
 * při dalším běhu plánovače. Facebook a YouTube jsou hotové v jednom kroku (YouTube nahrává video přímo z R2).
 * Spouští: plánovač (Worker s cronem → /planovac), tlačítko „Zveřejnit hned“ a kontrola stavu z aplikace. */
import { graph, metaUcet, ytToken, VERZE, GRAPH } from './ucty.js';
import { pripravit, odkazMedia, ted, uklid, sDovetkem } from './zaklad.js';

/* Adresa, ze které si sítě stahují soubory: tam, kde publikace právě běží (náhled i ostrá verze). */
const ORIGIN = (env) => env._origin || env.BRAND_URL || 'https://brand.modeck.cz';
const textPro = (p, sit) => { const t = JSON.parse(p.texty || '{}'), x = t[sit] ?? p.text ?? ''; return sit === 'instagram' && p.typ !== 'story' ? sDovetkem(x) : x; };
const media = (p) => JSON.parse(p.media || '[]').filter((m) => !m.obal);
/* Vlastní náhled (cover / thumbnail). Když chybí, sítě si náhled vezmou z videa. */
const obal = (p) => JSON.parse(p.media || '[]').find((m) => m.obal) || null;
async function obalData(env, O) {
  const o = await env.MEDIA?.get(O.klic);
  if (!o) throw new Error('soubor náhledu už v úložišti není');
  return new Blob([await o.arrayBuffer()], { type: 'image/jpeg' });
}
const urlMedia = (env, m) => odkazMedia(env, ORIGIN(env), m.klic, 72);

/* ---------- Instagram ---------- */
async function instagram(env, p, k) {
  const m = await metaUcet(env), ig = m?.stranka?.ig, token = m?.stranka?.token;
  if (!ig || !token) throw new Error('Instagram není propojený (Publikace → Účty → Propojit Facebook a Instagram).');
  const M = media(p), text = textPro(p, 'instagram');
  const kontejner = async (x, extra = {}) => (await graph(`/${ig.id}/media`, { metoda: 'POST', token, param: { ...(x.typ === 'video' ? { video_url: await urlMedia(env, x) } : { image_url: await urlMedia(env, x) }), ...extra } })).id;
  const stavK = async (id) => (await graph(`/${id}`, { token, param: { fields: 'status_code,status' } }));

  if (!k.kontejner) {
    if (p.typ === 'story') k.kontejner = await kontejner(M[0], { media_type: 'STORIES' });
    else if (p.typ === 'reel' || (M.length === 1 && M[0].typ === 'video')) {
      const O = obal(p), zaklad = { media_type: 'REELS', caption: text, share_to_feed: true };
      if (!O) k.kontejner = await kontejner(M[0], zaklad);
      else try { k.kontejner = await kontejner(M[0], { ...zaklad, cover_url: await urlMedia(env, O) }); }
      catch (e) { if (e.docasna) throw e; k.nahled_chyba = e.message; k.kontejner = await kontejner(M[0], zaklad); }
    }
    else if (M.length === 1) k.kontejner = await kontejner(M[0], { caption: text });
    else {
      if (!k.deti) { k.deti = []; for (const x of M.slice(0, 10)) k.deti.push(await kontejner(x, x.typ === 'video' ? { media_type: 'VIDEO', is_carousel_item: true } : { is_carousel_item: true })); }
      const st = await Promise.all(k.deti.map(stavK));
      const chyba = st.find((s) => s.status_code === 'ERROR' || s.status_code === 'EXPIRED');
      if (chyba) throw new Error('Instagram nezpracoval soubor karuselu: ' + (chyba.status || chyba.status_code));
      if (st.some((s) => s.status_code !== 'FINISHED')) return 'bezi';
      k.kontejner = (await graph(`/${ig.id}/media`, { metoda: 'POST', token, param: { media_type: 'CAROUSEL', children: k.deti.join(','), caption: text } })).id;
    }
    k.od = ted();
  }
  if (!k.media_id) {
    const s = await stavK(k.kontejner);
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error('Instagram soubor nezpracoval: ' + (s.status || s.status_code) + '. Zkontroluj formát (video H.264, 9:16, 3 s – 15 min; fotka JPG, poměr 4:5 až 1,91:1).');
    if (s.status_code !== 'FINISHED') { if (Date.now() - Date.parse(k.od) > 2 * 36e5) throw new Error('Instagram zpracovává soubor déle než 2 hodiny.'); return 'bezi'; }
    k.media_id = (await graph(`/${ig.id}/media_publish`, { metoda: 'POST', token, param: { creation_id: k.kontejner } })).id;
  }
  if (p.komentar && p.typ !== 'story' && !k.koment) { try { await graph(`/${k.media_id}/comments`, { metoda: 'POST', token, param: { message: p.komentar } }); k.koment = 1; } catch (e) { k.koment_chyba = e.message; } }
  let odkaz = ''; try { odkaz = (await graph(`/${k.media_id}`, { token, param: { fields: 'permalink' } })).permalink || ''; } catch {}
  return { ext_id: k.media_id, odkaz: odkaz || 'https://www.instagram.com/' + String(ig.nazev || '').replace('@', '') };
}

/* ---------- Facebook ---------- */
/* Vlastní náhled videa / Reelu: POST /{video_id}/thumbnails (soubor + is_preferred). Chyba náhledu příspěvek nezastaví. */
async function fbNahled(env, p, k, video_id, token) {
  const O = obal(p); if (!O) return;
  try {
    const f = new FormData();
    f.set('is_preferred', 'true'); f.set('access_token', token); f.set('source', await obalData(env, O), 'nahled.jpg');
    const r = await fetch(`${GRAPH}/${video_id}/thumbnails`, { method: 'POST', body: f, signal: AbortSignal.timeout(30000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error?.error_user_msg || d.error?.message || 'HTTP ' + r.status);
  } catch (e) { k.nahled_chyba = e.message; }
}
async function rupload(video_id, token, url) {
  const r = await fetch(`https://rupload.facebook.com/video-upload/${VERZE}/${video_id}`, { method: 'POST', headers: { authorization: 'OAuth ' + token, file_url: url } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.success) throw new Error('Facebook nepřevzal video: ' + (d.debug_info?.message || d.error?.message || 'HTTP ' + r.status));
}
async function facebook(env, p, k) {
  const m = await metaUcet(env), s = m?.stranka, token = s?.token;
  if (!token) throw new Error('Facebook stránka není propojená (Publikace → Účty).');
  const M = media(p), text = textPro(p, 'facebook'), V = M.find((x) => x.typ === 'video');
  let id, odkaz;
  if (p.typ === 'reel') {
    const z = await graph(`/${s.id}/video_reels`, { metoda: 'POST', token, param: { upload_phase: 'start' } });
    await rupload(z.video_id, token, await urlMedia(env, V));
    await fbNahled(env, p, k, z.video_id, token);
    await graph(`/${s.id}/video_reels`, { metoda: 'POST', token, param: { upload_phase: 'finish', video_id: z.video_id, video_state: 'PUBLISHED', description: text } });
    id = z.video_id; odkaz = `https://www.facebook.com/reel/${id}`;
  } else if (p.typ === 'story') {
    if (V) {
      const z = await graph(`/${s.id}/video_stories`, { metoda: 'POST', token, param: { upload_phase: 'start' } });
      await rupload(z.video_id, token, await urlMedia(env, V));
      const f = await graph(`/${s.id}/video_stories`, { metoda: 'POST', token, param: { upload_phase: 'finish', video_id: z.video_id } });
      id = f.post_id || z.video_id;
    } else {
      const f = await graph(`/${s.id}/photos`, { metoda: 'POST', token, param: { url: await urlMedia(env, M[0]), published: false } });
      id = (await graph(`/${s.id}/photo_stories`, { metoda: 'POST', token, param: { photo_id: f.id } })).post_id || f.id;
    }
    odkaz = `https://www.facebook.com/${s.id}`;
  } else if (V) {
    const yt = JSON.parse(p.yt || '{}');
    const z = await graph(`/${s.id}/videos`, { metoda: 'POST', token, host: `https://graph-video.facebook.com/${VERZE}`, cas: 120000, param: { file_url: await urlMedia(env, V), description: text, title: p.typ === 'video' ? yt.nazev : undefined } });
    id = z.id; odkaz = `https://www.facebook.com/${s.id}/videos/${id}`;
    await fbNahled(env, p, k, id, token);
  } else if (M.length === 1) {
    const z = await graph(`/${s.id}/photos`, { metoda: 'POST', token, param: { url: await urlMedia(env, M[0]), caption: text } });
    id = z.post_id || z.id; odkaz = `https://www.facebook.com/${id}`;
  } else if (M.length > 1) {
    if (!k.fotky) { k.fotky = []; for (const x of M.slice(0, 10)) k.fotky.push((await graph(`/${s.id}/photos`, { metoda: 'POST', token, param: { url: await urlMedia(env, x), published: false } })).id); }
    const param = { message: text }; k.fotky.forEach((f, i) => { param[`attached_media[${i}]`] = { media_fbid: f }; });
    id = (await graph(`/${s.id}/feed`, { metoda: 'POST', token, param })).id; odkaz = `https://www.facebook.com/${id}`;
  } else {
    id = (await graph(`/${s.id}/feed`, { metoda: 'POST', token, param: { message: text } })).id; odkaz = `https://www.facebook.com/${id}`;
  }
  if (p.komentar && p.typ !== 'story') { try { await graph(`/${id}/comments`, { metoda: 'POST', token, param: { message: p.komentar } }); } catch (e) { k.koment_chyba = e.message; } }
  return { ext_id: id, odkaz };
}

/* ---------- YouTube ---------- */
async function youtube(env, p, k) {
  const V = media(p).find((x) => x.typ === 'video');
  if (!V) throw new Error('YouTube potřebuje video.');
  if (!env.MEDIA) throw new Error('Chybí úložiště R2.');
  const yt = JSON.parse(p.yt || '{}'), tok = await ytToken(env);
  let nazev = String(yt.nazev || '').trim().slice(0, 100);
  if (!nazev) throw new Error('YouTube: chybí název videa.');
  if (p.typ === 'reel' && !/#shorts/i.test(nazev) && nazev.length <= 92) nazev += ' #Shorts';
  const o = await env.MEDIA.get(V.klic);
  if (!o) throw new Error('Soubor videa už v úložišti není.');
  const meta = { snippet: { title: nazev, description: textPro(p, 'youtube').slice(0, 5000), categoryId: String(yt.kategorie || '26'), defaultLanguage: 'cs', defaultAudioLanguage: 'cs' }, status: { privacyStatus: ['public', 'unlisted', 'private'].includes(yt.viditelnost) ? yt.viditelnost : 'public', selfDeclaredMadeForKids: false } };
  const s = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(o.size), 'x-upload-content-type': o.httpMetadata?.contentType || 'video/mp4' }, body: JSON.stringify(meta) });
  if (!s.ok) { const e = await s.json().catch(() => ({})); throw new Error('YouTube odmítl nahrání: ' + (e.error?.message || 'HTTP ' + s.status)); }
  const r = await fetch(s.headers.get('location'), { method: 'PUT', headers: { 'content-type': o.httpMetadata?.contentType || 'video/mp4', 'content-length': String(o.size) }, body: o.body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.id) throw new Error('YouTube video nepřevzal: ' + (d.error?.message || 'HTTP ' + r.status));
  /* Vlastní náhled: thumbnails.set (JPG do 2 MB). Funguje jen na ověřeném kanálu (YouTube Studio → Nastavení → Kanál → Dostupnost funkcí). */
  const O = obal(p);
  if (O) try {
    const t = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${d.id}&uploadType=media`, { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'image/jpeg' }, body: await obalData(env, O) });
    if (!t.ok) { const e = await t.json().catch(() => ({})); throw new Error((e.error?.message || 'HTTP ' + t.status) + (t.status === 403 ? ' (kanál asi nemá ověřené vlastní miniatury)' : '')); }
  } catch (e) { k.nahled_chyba = e.message; }
  return { ext_id: d.id, odkaz: (p.typ === 'reel' ? 'https://youtube.com/shorts/' : 'https://youtu.be/') + d.id };
}

const SITE_FN = { instagram, facebook, youtube };

/* Jeden krok jednoho cíle. Zámek brání tomu, aby cíl zpracovávaly dva běhy najednou. */
async function krok(env, c, p) {
  const db = env.DB, zamek = new Date(Date.now() + 15 * 6e4).toISOString();
  const z = await db.prepare("UPDATE pub_cile SET zamek=? WHERE id=? AND stav IN ('ceka','bezi') AND (zamek IS NULL OR zamek<?)").bind(zamek, c.id, ted()).run();
  if (!z.meta.changes) return;
  const k = JSON.parse(c.krok || '{}');
  try {
    const v = await SITE_FN[c.sit](env, p, k);
    if (v === 'bezi') await db.prepare("UPDATE pub_cile SET stav='bezi', krok=?, zamek=NULL, upraveno=? WHERE id=?").bind(JSON.stringify(k), ted(), c.id).run();
    else {
      const pozn = [k.koment_chyba && 'první komentář ne: ' + k.koment_chyba, k.nahled_chyba && 'vlastní náhled ne (použije se snímek z videa): ' + k.nahled_chyba].filter(Boolean);
      await db.prepare("UPDATE pub_cile SET stav='hotovo', krok=?, ext_id=?, odkaz=?, chyba=?, zamek=NULL, upraveno=? WHERE id=?").bind(JSON.stringify(k), String(v.ext_id || ''), v.odkaz || '', pozn.length ? 'Příspěvek vyšel, ale ' + pozn.join('; ') : null, ted(), c.id).run();
    }
  } catch (e) {
    const pokusy = (c.pokusy || 0) + 1, znovu = e.docasna && pokusy < 4;
    await db.prepare('UPDATE pub_cile SET stav=?, krok=?, chyba=?, pokusy=?, zamek=NULL, upraveno=? WHERE id=?').bind(znovu ? 'bezi' : 'chyba', JSON.stringify(k), String(e.message).slice(0, 600), pokusy, ted(), c.id).run();
  }
}

async function souhrnPrispevku(env, id) {
  const r = await env.DB.prepare('SELECT stav, COUNT(*) n FROM pub_cile WHERE prispevek=? GROUP BY stav').bind(id).all();
  const s = Object.fromEntries(r.results.map((x) => [x.stav, x.n]));
  const st = s.ceka || s.bezi ? 'bezi' : s.chyba ? 'chyba' : s.hotovo ? 'hotovo' : 'zruseno';
  await env.DB.prepare("UPDATE pub_prispevky SET stav=? WHERE id=? AND stav<>'zruseno'").bind(st, id).run();
}

/* Zpracuje cíle, na které přišel čas. `prispevek` = jen jeden příspěvek (tlačítko Zveřejnit hned / kontrola stavu). */
export async function beh(env, { prispevek = null, limit = 6, origin = null } = {}) {
  if (origin) env = Object.assign(Object.create(env), { _origin: origin });
  await pripravit(env.DB);
  const r = await env.DB.prepare(`SELECT c.*, p.kdy pkdy FROM pub_cile c JOIN pub_prispevky p ON p.id=c.prispevek
    WHERE c.stav IN ('ceka','bezi') AND p.stav IN ('plan','bezi') AND p.kdy<=? ${prispevek ? 'AND p.id=?' : ''} AND (c.zamek IS NULL OR c.zamek<?)
    ORDER BY p.kdy, c.id LIMIT ?`).bind(...[ted(), ...(prispevek ? [prispevek] : []), ted(), limit]).all();
  const pr = {}, start = Date.now();
  for (const c of r.results) {
    if (Date.now() - start > 60000) break;
    const p = pr[c.prispevek] ||= await env.DB.prepare('SELECT * FROM pub_prispevky WHERE id=?').bind(c.prispevek).first();
    if (p.stav === 'plan') { await env.DB.prepare("UPDATE pub_prispevky SET stav='bezi' WHERE id=? AND stav='plan'").bind(p.id).run(); p.stav = 'bezi'; }
    await krok(env, c, p);
  }
  for (const id of Object.keys(pr)) await souhrnPrispevku(env, +id);
  const smazano = prispevek ? 0 : await uklid(env).catch(() => 0);
  return { zpracovano: r.results.length, smazano };
}
