/* Vlastní publikace na sítě (Facebook, Instagram, YouTube) – základ: databáze, úložiště, podepsané odkazy.
 *
 * Vazby (brand/wrangler.toml): DB = D1 `modeck`, KV = `modeck-brand`, MEDIA = R2 `modeck-media`.
 * Soubory se nahrávají z prohlížeče po částech do R2 (multipart), sítě si je stahují přes podepsaný
 * odkaz /m/<klíč>?e=…&s=… (Instagram a Facebook potřebují veřejnou adresu). Po 14 dnech od zveřejnění
 * se soubory z R2 mažou.
 *
 * Tabulky:
 *  pub_prispevky – co a kdy vyjde (typ: reel | prispevek | story | video), stav: plan | bezi | hotovo | chyba | zruseno
 *                  zdroj = odkud příspěvek přišel z brand manuálu (např. reel:01), kvůli štítkům na stránce Reels
 *  pub_cile      – jedna síť jednoho příspěvku, postup v JSON `krok`, stav: ceka | bezi | hotovo | chyba | zruseno
 */
import { hmac, b64, txt } from '../spolecne.js';

export const SITE = ['facebook', 'instagram', 'youtube'];
export const TYPY = {
  reel: { nazev: 'Reel / Short', site: ['instagram', 'facebook', 'youtube'] },
  prispevek: { nazev: 'Příspěvek', site: ['instagram', 'facebook'] },
  story: { nazev: 'Story', site: ['instagram', 'facebook'] },
  video: { nazev: 'Video na YouTube', site: ['youtube', 'facebook'] }
};
export const LIMITY = { instagram: 2200, facebook: 63206, youtube: 5000 };
export const ted = () => new Date().toISOString();
/* Den v týdnu (1 = pondělí), hodina a klíč dne v pražském čase. */
const fmtPraha = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', weekday: 'short', hour: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
const DNY = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
export function mistni(t) {
  const p = Object.fromEntries(fmtPraha.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { den: DNY[p.weekday], hod: +p.hour % 24, klic: `${p.year}-${p.month}-${p.day}` };
}

let tabulky = null;
export const pripravit = (db) => tabulky ||= db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS pub_prispevky(id INTEGER PRIMARY KEY, vytvoreno TEXT, kdy TEXT, typ TEXT, text TEXT, texty TEXT,
    komentar TEXT, yt TEXT, media TEXT, stav TEXT, smazano_media INTEGER DEFAULT 0, zdroj TEXT)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS pub_cile(id INTEGER PRIMARY KEY, prispevek INTEGER, sit TEXT, stav TEXT, krok TEXT, ext_id TEXT,
    odkaz TEXT, chyba TEXT, pokusy INTEGER DEFAULT 0, zamek TEXT, upraveno TEXT)`),
  db.prepare('CREATE INDEX IF NOT EXISTS pub_cile_stav ON pub_cile(stav, prispevek)'),
  db.prepare('CREATE INDEX IF NOT EXISTS pub_prisp_kdy ON pub_prispevky(kdy)')
]).catch((e) => { tabulky = null; throw e; });

/* ---- Podepsané odkazy na soubory v R2 ---- */
const klicPodpisu = (env) => 'media:' + (env.BRAND_HESLO || '');
export async function odkazMedia(env, origin, klic, platnostH = 72) {
  const e = Math.floor(Date.now() / 1000) + platnostH * 3600;
  const s = b64(await hmac(klicPodpisu(env), klic + ':' + e)).slice(0, 32);
  return `${origin}/m/${klic.split('/').map(encodeURIComponent).join('/')}?e=${e}&s=${s}`;
}
export async function overitMedia(env, klic, e, s) {
  if (!/^\d+$/.test(e || '') || +e < Date.now() / 1000) return false;
  const ok = b64(await hmac(klicPodpisu(env), klic + ':' + e)).slice(0, 32);
  return ok.length === String(s || '').length && ok === s;
}

/* ---- Nahrávání do R2 po částech ---- */
const PRIPONY = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const jeKlic = (k) => /^pub\/\d{4}-\d{2}\/[\w-]{10,40}\.(mp4|mov|m4v|jpg|png|webp)$/.test(String(k || ''));
function potrebaR2(env) { if (!env.MEDIA) throw new Error('Chybí úložiště R2 (vazba MEDIA). Zapni R2 v Cloudflare a nasaď znovu.'); }

export async function nahratZacit(env, d) {
  potrebaR2(env);
  const typ = String(d.typ || ''), pr = PRIPONY[typ];
  if (!pr) throw new Error('Nepodporovaný typ souboru. Video MP4 nebo MOV, fotka JPG.');
  const max = typ.startsWith('video/') ? 4 * 1024 ** 3 : 30 * 1024 ** 2;
  if (!(d.velikost > 0) || d.velikost > max) throw new Error('Soubor je příliš velký.');
  const klic = `pub/${ted().slice(0, 7)}/${b64(crypto.getRandomValues(new Uint8Array(15)))}.${pr}`;
  const mp = await env.MEDIA.createMultipartUpload(klic, { httpMetadata: { contentType: typ }, customMetadata: { nazev: txt(d.nazev, 120) } });
  return { klic, uploadId: mp.uploadId };
}
export async function nahratCast(req, env, u) {
  potrebaR2(env);
  const klic = u.searchParams.get('klic'), id = u.searchParams.get('uploadId'), cislo = +u.searchParams.get('cislo');
  if (!jeKlic(klic) || !id || !(cislo >= 1 && cislo <= 10000)) throw new Error('Neplatný požadavek');
  const data = await req.arrayBuffer();
  if (!data.byteLength || data.byteLength > 95 * 1024 ** 2) throw new Error('Neplatná část souboru');
  const cast = await env.MEDIA.resumeMultipartUpload(klic, id).uploadPart(cislo, data);
  return { cislo, etag: cast.etag };
}
export async function nahratHotovo(env, d) {
  potrebaR2(env);
  if (!jeKlic(d.klic) || !d.uploadId || !Array.isArray(d.casti) || !d.casti.length) throw new Error('Neplatný požadavek');
  const casti = d.casti.map((c) => ({ partNumber: +c.cislo, etag: String(c.etag) })).sort((a, b) => a.partNumber - b.partNumber);
  const o = await env.MEDIA.resumeMultipartUpload(d.klic, d.uploadId).complete(casti);
  return { klic: d.klic, velikost: o.size };
}
export async function nahratZrusit(env, d) {
  if (env.MEDIA && jeKlic(d.klic) && d.uploadId) await env.MEDIA.resumeMultipartUpload(d.klic, d.uploadId).abort().catch(() => {});
  return { ok: true };
}

/* Úklid: soubory příspěvků, které jsou 14 dní hotové (nebo zrušené), se z R2 smažou. */
export async function uklid(env) {
  if (!env.MEDIA) return 0;
  const hranice = new Date(Date.now() - 14 * 864e5).toISOString();
  const r = await env.DB.prepare("SELECT id, media FROM pub_prispevky WHERE smazano_media=0 AND stav IN ('hotovo','chyba','zruseno') AND kdy<? LIMIT 20").bind(hranice).all();
  for (const p of r.results) {
    const klice = JSON.parse(p.media || '[]').map((m) => m.klic).filter(jeKlic);
    if (klice.length) await env.MEDIA.delete(klice);
    await env.DB.prepare('UPDATE pub_prispevky SET smazano_media=1 WHERE id=?').bind(p.id).run();
  }
  return r.results.length;
}

/* Dovětek pod text na Instagramu (rozhodl Petr 14. 12.): vloží se před hashtagy na konci, když v textu ještě není. */
export const DOVETEK_IG = 'Více info na webu nebo v biu.';
export function sDovetkem(t) {
  t = String(t || '').trimEnd();
  if (!t.trim() || /více info na webu/i.test(t)) return t;
  const r = t.split('\n'); let i = r.length;
  while (i > 0 && (/^\s*$/.test(r[i - 1]) || /^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(r[i - 1]))) i--;
  if (i === r.length) return t + '\n\n' + DOVETEK_IG;
  if (i === 0) return DOVETEK_IG + '\n\n' + t;
  return r.slice(0, i).join('\n').trimEnd() + '\n\n' + DOVETEK_IG + '\n\n' + r.slice(i).join('\n').trim();
}
