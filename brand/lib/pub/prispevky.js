/* Příspěvky: založení (s kontrolou podle sítí a formátu), přehled, zrušení naplánovaného, opakování chyby. */
import { pripravit, TYPY, LIMITY, SITE, jeKlic, ted, odkazMedia } from './zaklad.js';
import { metaUcet, ytUcet } from './ucty.js';

const delka = (t) => [...String(t || '')].length;

export async function zalozit(env, d) {
  await pripravit(env.DB);
  const typ = TYPY[d.typ] ? d.typ : null;
  if (!typ) throw new Error('Vyber formát příspěvku.');
  const site = [...new Set((d.site || []).filter((s) => TYPY[typ].site.includes(s)))];
  if (!site.length) throw new Error('Vyber aspoň jednu síť.');
  const M = (d.media || []).filter((m) => jeKlic(m.klic) && ['video', 'image'].includes(m.typ)).slice(0, 10)
    .map((m) => ({ klic: m.klic, typ: m.typ, w: +m.w || 0, h: +m.h || 0, d: +m.d || 0, nazev: String(m.nazev || '').slice(0, 120) }));
  const V = M.filter((m) => m.typ === 'video'), F = M.filter((m) => m.typ === 'image');
  /* Vlastní náhled (cover / thumbnail) u Reelu a videa na YouTube. Bez něj si ho sítě vezmou z videa.
   * Ukládá se do `media` jako fotka s příznakem obal, aby se po 14 dnech smazal z R2 spolu s videem. */
  const obal = (['reel', 'video'].includes(typ) || (typ === 'prispevek' && M.length === 1 && V.length === 1)) && jeKlic(d.obal?.klic) && /\.jpg$/.test(d.obal.klic) ? { klic: d.obal.klic, typ: 'image', obal: true, w: +d.obal.w || 0, h: +d.obal.h || 0 } : null;
  const text = String(d.text || '').replace(/\r\n?/g, '\n').slice(0, 63206), texty = {};
  for (const s of site) if (typeof d.texty?.[s] === 'string' && d.texty[s] !== text) texty[s] = d.texty[s].replace(/\r\n?/g, '\n');
  const tx = (s) => texty[s] ?? text, yt = { nazev: String(d.yt?.nazev || '').trim().slice(0, 100), viditelnost: d.yt?.viditelnost || 'public', kategorie: String(d.yt?.kategorie || '26') };

  const chyby = [];
  if (typ === 'reel' && (V.length !== 1 || F.length)) chyby.push('Reel / Short potřebuje právě jedno video.');
  if (typ === 'video' && (V.length !== 1 || F.length)) chyby.push('Video na YouTube potřebuje právě jedno video.');
  if (typ === 'story' && M.length !== 1) chyby.push('Story potřebuje právě jednu fotku nebo video.');
  if (typ === 'prispevek' && V.length > 1) chyby.push('Příspěvek může mít nejvýš jedno video.');
  if (typ === 'prispevek' && site.includes('instagram') && !M.length) chyby.push('Instagram potřebuje fotku nebo video.');
  if (typ === 'prispevek' && V.length && F.length && site.includes('facebook')) chyby.push('Facebook neumí v jednom příspěvku video a fotky dohromady.');
  if (typ === 'prispevek' && !M.length && !text.trim()) chyby.push('Vlož text nebo soubor.');
  for (const s of site) if (delka(tx(s)) > LIMITY[s]) chyby.push(`${s}: text je delší než ${LIMITY[s]} znaků.`);
  if (site.includes('instagram') && (tx('instagram').match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) chyby.push('Instagram: nejvýš 30 hashtagů.');
  if (site.includes('youtube') && !yt.nazev) chyby.push('YouTube: vyplň název videa.');
  if (typ === 'reel' && V[0]?.d && site.includes('facebook') && (V[0].d < 3 || V[0].d > 90)) chyby.push('Facebook Reel musí mít 3 až 90 sekund.');
  if (typ === 'reel' && V[0]?.d > 180 && site.includes('youtube')) chyby.push('YouTube Short smí mít nejvýš 3 minuty.');
  if (typ === 'story' && V[0]?.d > 60) chyby.push('Video ve Story smí mít nejvýš 60 sekund.');
  const [meta, y] = await Promise.all([metaUcet(env), ytUcet(env)]);
  if (site.includes('facebook') && !meta?.stranka) chyby.push('Facebook není propojený.');
  if (site.includes('instagram') && !meta?.stranka?.ig) chyby.push('Instagram není propojený.');
  if (site.includes('youtube') && !y) chyby.push('YouTube není propojený.');
  let kdy = ted();
  if (d.kdy) { const t = Date.parse(d.kdy); if (!t || t < Date.now() - 60e3) chyby.push('Čas zveřejnění musí být v budoucnosti.'); else if (t > Date.now() + 180 * 864e5) chyby.push('Plánovat jde nejvýš půl roku dopředu.'); else kdy = new Date(t).toISOString(); }
  if (chyby.length) throw new Error(chyby.join(' '));

  const p = await env.DB.prepare(`INSERT INTO pub_prispevky(vytvoreno,kdy,typ,text,texty,komentar,yt,media,stav,zdroj) VALUES(?,?,?,?,?,?,?,?,'plan',?) RETURNING id`)
    .bind(ted(), kdy, typ, text, JSON.stringify(texty), String(d.komentar || '').trim().slice(0, 2200) || null, JSON.stringify(yt), JSON.stringify(obal ? [...M, obal] : M), /^[a-z]+:[\w-]{1,40}$/.test(d.zdroj || '') ? d.zdroj : null).first();
  await env.DB.batch(site.map((s) => env.DB.prepare("INSERT INTO pub_cile(prispevek,sit,stav,krok,upraveno) VALUES(?,?,'ceka','{}',?)").bind(p.id, s, ted())));
  return { id: p.id, kdy };
}

export async function seznam(env, origin, { jen = null } = {}) {
  await pripravit(env.DB);
  const p = await env.DB.prepare(`SELECT * FROM pub_prispevky WHERE ${jen ? 'id=?' : "kdy>=? OR stav IN ('plan','bezi')"} ORDER BY kdy DESC LIMIT 60`)
    .bind(jen || new Date(Date.now() - 120 * 864e5).toISOString()).all();
  if (!p.results.length) return [];
  const ids = p.results.map((x) => x.id);
  const c = await env.DB.prepare(`SELECT id, prispevek, sit, stav, odkaz, chyba, upraveno FROM pub_cile WHERE prispevek IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const po = {}; for (const x of c.results) (po[x.prispevek] ||= []).push(x);
  return Promise.all(p.results.map(async (x) => {
    const M = JSON.parse(x.media || '[]'), f = M.find((m) => m.obal) || M.find((m) => m.typ === 'image'), v = M.find((m) => m.typ === 'video');
    return { id: x.id, kdy: x.kdy, vytvoreno: x.vytvoreno, typ: x.typ, stav: x.stav, text: x.text, nazev: JSON.parse(x.yt || '{}').nazev || '',
      soubory: M.filter((m) => !m.obal).length, video: M.some((m) => m.typ === 'video'), nahled: f && !x.smazano_media && env.MEDIA ? await odkazMedia(env, origin, f.klic, 2) : '',
      nahledVideo: v && !f && !x.smazano_media && env.MEDIA ? await odkazMedia(env, origin, v.klic, 2) : '', zdroj: x.zdroj || '',
      cile: (po[x.id] || []).sort((a, b) => SITE.indexOf(a.sit) - SITE.indexOf(b.sit)) };
  }));
}

/* Stav materiálu z brand manuálu (štítky Naplánováno / Zveřejněno na stránce Reels). */
export async function zdroje(env) {
  await pripravit(env.DB);
  const r = await env.DB.prepare("SELECT p.zdroj, p.kdy, p.stav, group_concat(c.sit || ':' || c.stav) cile FROM pub_prispevky p LEFT JOIN pub_cile c ON c.prispevek=p.id WHERE p.zdroj IS NOT NULL AND p.stav<>'zruseno' GROUP BY p.id ORDER BY p.kdy").all();
  const o = {};
  for (const x of r.results) (o[x.zdroj] ||= []).push({ kdy: x.kdy, stav: x.stav, cile: (x.cile || '').split(',').filter(Boolean).map((c) => { const [sit, stav] = c.split(':'); return { sit, stav }; }) });
  return o;
}

export async function zrusit(env, d) {
  const id = +d.id; if (!id) throw new Error('Neplatný požadavek');
  const r = await env.DB.prepare("UPDATE pub_prispevky SET stav='zruseno' WHERE id=? AND stav='plan' AND kdy>?").bind(id, ted()).run();
  if (!r.meta.changes) throw new Error('Příspěvek už se zveřejňuje nebo vyšel, zrušit nejde.');
  await env.DB.prepare("UPDATE pub_cile SET stav='zruseno', upraveno=? WHERE prispevek=? AND stav='ceka'").bind(ted(), id).run();
  return { ok: true };
}
/* Změna času naplánovaného příspěvku. */
export async function presunout(env, d) {
  const id = +d.id, t = Date.parse(d.kdy || '');
  if (!id || !t || t < Date.now() + 60e3) throw new Error('Vyber čas v budoucnosti.');
  const r = await env.DB.prepare("UPDATE pub_prispevky SET kdy=? WHERE id=? AND stav='plan'").bind(new Date(t).toISOString(), id).run();
  if (!r.meta.changes) throw new Error('Příspěvek už se zveřejňuje, přesunout nejde.');
  return { ok: true };
}
export async function znovu(env, d) {
  const id = +d.cil; if (!id) throw new Error('Neplatný požadavek');
  const c = await env.DB.prepare("UPDATE pub_cile SET stav='ceka', krok='{}', chyba=NULL, pokusy=0, zamek=NULL, upraveno=? WHERE id=? AND stav='chyba' RETURNING prispevek").bind(ted(), id).first();
  if (!c) throw new Error('Tuhle síť nejde zopakovat.');
  await env.DB.prepare("UPDATE pub_prispevky SET stav='bezi' WHERE id=?").bind(c.prispevek).run();
  return { prispevek: c.prispevek };
}
