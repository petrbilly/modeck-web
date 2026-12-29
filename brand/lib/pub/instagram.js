/* Instagram strategie (/publikace/instagram/): konkurence, co funguje, náměty, strategie, odpovědi na komentáře.
 *
 * Konkurence se čte oficiálně přes Business Discovery (Graph API) tokenem stránky z propojení v Publikaci (KV pub:meta).
 * Jde jen o firemní a tvůrčí účty; Meta vrací sledující, příspěvky, lajky, komentáře a u videí zhlédnutí.
 * Potřebná oprávnění: instagram_basic, pages_read_engagement, instagram_manage_insights; odpovědi instagram_manage_comments.
 *
 * Repozitář je veřejný: jména konkurentů ani texty strategie sem NEPATŘÍ, žijí jen v D1:
 *  ig_ucty (sledované účty, vlastni=1 je náš), ig_ucty_den (sledující po dnech), ig_media (poslední příspěvky),
 *  ig_namety (náměty na obsah), ig_strategie (texty strategie po sekcích).
 */
import { graph, metaUcet } from './ucty.js';
import { ted, mistni } from './zaklad.js';
import { komunikace } from '../komunikace.js';

const DEN = 864e5, MAX_UCTU = 30;
export const STAVY = ['napad', 'priprava', 'hotovo', 'zverejneno'];
export const FORMATY = ['reel', 'karusel', 'story', 'prispevek'];
export const SEKCE = ['cil', 'publikum', 'pilire', 'ton', 'odliseni', 'rytmus', 'pravidla'];

let tabulky = null;
const pripravit = (db) => tabulky ||= db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS ig_ucty(ucet TEXT PRIMARY KEY, vlastni INTEGER DEFAULT 0, nazev TEXT, popis TEXT, web TEXT, obrazek TEXT,
    sledujici INTEGER, prispevku INTEGER, poznamka TEXT DEFAULT '', pridano TEXT, zkuseno TEXT, nacteno TEXT, chyba TEXT)`),
  db.prepare('CREATE TABLE IF NOT EXISTS ig_ucty_den(ucet TEXT, den TEXT, sledujici INTEGER, PRIMARY KEY(ucet, den))'),
  db.prepare(`CREATE TABLE IF NOT EXISTS ig_media(id TEXT PRIMARY KEY, ucet TEXT, typ TEXT, text TEXT, odkaz TEXT, soubor TEXT, kdy TEXT,
    lajky INTEGER, komentare INTEGER, zhlednuti INTEGER)`),
  db.prepare('CREATE INDEX IF NOT EXISTS ig_media_ucet ON ig_media(ucet, kdy)'),
  db.prepare(`CREATE TABLE IF NOT EXISTS ig_namety(id INTEGER PRIMARY KEY, vytvoreno TEXT, upraveno TEXT, nazev TEXT, format TEXT, hook TEXT,
    scenar TEXT, popisek TEXT, stav TEXT, termin TEXT, inspirace TEXT)`),
  db.prepare('CREATE TABLE IF NOT EXISTS ig_strategie(klic TEXT PRIMARY KEY, text TEXT, upraveno TEXT)')
]).catch((e) => { tabulky = null; throw e; });

/* Víceřádkový text (na rozdíl od txt() ve spolecne.js zachová odřádkování). */
const dlouhy = (x, n) => String(x ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]+/g, ' ').trim().slice(0, n);
const radek = (x, n) => dlouhy(x, n).replace(/\n+/g, ' ');
const cislo = (x) => (Number.isFinite(x) ? x : null);

/* „@Ucet“, „ucet“ i celý odkaz na profil → ucet. */
export function jmenoUctu(x) {
  const s = String(x ?? '').trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(s)) throw new Error('Tohle nevypadá jako účet na Instagramu. Napiš třeba @nazev.');
  return s;
}

async function spojeni(env) {
  const m = await metaUcet(env), s = m?.stranka;
  if (!s?.token || !s.ig) throw new Error('Instagram není propojený. Propoj Facebook a Instagram v Publikaci na sítě.');
  return { token: s.token, ig: s.ig.id, my: String(s.ig.nazev || '').replace(/^@/, '').toLowerCase() };
}

const srozumitelne = (e) => {
  if (e.kod === 110 || e.podkod === 2207013) return 'Účet nenalezen, nebo to není firemní či tvůrčí účet. Meta data osobních profilů nedává.';
  if (e.kod === 10 || (e.kod >= 200 && e.kod < 300)) return 'Meta chce další oprávnění (instagram_manage_insights). Přidej ho Meta aplikaci a propoj Facebook v Publikaci znovu.';
  if (e.kod === 190) return 'Propojení s Facebookem vypršelo. Propoj ho v Publikaci znovu.';
  return e.name === 'TimeoutError' ? 'Meta neodpověděla, zkus to znovu.' : e.message;
};

const MEDIA = 'id,caption,media_type,media_product_type,media_url,permalink,timestamp,like_count,comments_count';
const typMedia = (m) => (m.media_type === 'CAROUSEL_ALBUM' ? 'karusel' : m.media_type === 'VIDEO' || m.media_product_type === 'REELS' ? 'reel' : 'foto');

async function stahnout(sp, ucet, vlastni) {
  if (vlastni) {
    const d = await graph(`/${sp.ig}`, { token: sp.token, param: { fields: `username,name,biography,website,profile_picture_url,followers_count,media_count,media.limit(50){${MEDIA}}` } });
    return d;
  }
  const d = await graph(`/${sp.ig}`, { token: sp.token, param: { fields: `business_discovery.username(${ucet}){username,name,biography,website,profile_picture_url,followers_count,media_count,media.limit(50){${MEDIA},view_count}}` } });
  if (!d.business_discovery) throw new Error('Meta pro tenhle účet nic nevrátila.');
  return d.business_discovery;
}

/* Načte jeden účet a uloží ho. Chyba se zapíše k účtu, stará data zůstanou. */
async function nacist(env, sp, ucet, vlastni) {
  const db = env.DB, t = ted();
  try {
    const d = await stahnout(sp, ucet, vlastni);
    const media = (d.media?.data || []).filter((m) => m.id && m.timestamp);
    await db.batch([
      db.prepare('UPDATE ig_ucty SET nazev=?, popis=?, web=?, obrazek=?, sledujici=?, prispevku=?, zkuseno=?, nacteno=?, chyba=NULL WHERE ucet=?')
        .bind(radek(d.name || ucet, 120), dlouhy(d.biography, 500), radek(d.website, 300), d.profile_picture_url || '', cislo(d.followers_count), cislo(d.media_count), t, t, ucet),
      ...(Number.isFinite(d.followers_count) ? [db.prepare('INSERT INTO ig_ucty_den(ucet,den,sledujici) VALUES(?,?,?) ON CONFLICT(ucet,den) DO UPDATE SET sledujici=excluded.sledujici').bind(ucet, mistni(t).klic, d.followers_count)] : []),
      ...media.map((m) => db.prepare(`INSERT INTO ig_media(id,ucet,typ,text,odkaz,soubor,kdy,lajky,komentare,zhlednuti) VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET text=excluded.text, soubor=excluded.soubor, lajky=excluded.lajky, komentare=excluded.komentare, zhlednuti=excluded.zhlednuti`)
        .bind(m.id, ucet, typMedia(m), dlouhy(m.caption, 2200), m.permalink || '', m.media_url || '', new Date(m.timestamp).toISOString(), cislo(m.like_count), cislo(m.comments_count), cislo(m.view_count)))
    ]);
    return null;
  } catch (e) {
    const ch = srozumitelne(e);
    await db.prepare('UPDATE ig_ucty SET zkuseno=?, chyba=? WHERE ucet=?').bind(t, String(ch).slice(0, 300), ucet).run();
    return ch;
  }
}

async function zalozitVlastni(env, sp) {
  if (sp.my) await env.DB.prepare('INSERT INTO ig_ucty(ucet,vlastni,pridano) VALUES(?,1,?) ON CONFLICT(ucet) DO UPDATE SET vlastni=1').bind(sp.my, ted()).run();
}

/* Plánovač: každý účet jednou za 20 hodin, jeden účet za běh. */
export async function obnovitDalsi(env) {
  await pripravit(env.DB);
  const u = await env.DB.prepare('SELECT ucet, vlastni FROM ig_ucty WHERE zkuseno IS NULL OR zkuseno < ? ORDER BY zkuseno LIMIT 1').bind(new Date(Date.now() - 20 * 36e5).toISOString()).first();
  if (!u) return 0;
  await nacist(env, await spojeni(env), u.ucet, u.vlastni);
  return 1;
}

/* ---- Výpočty ---- */
const median = (L) => { if (!L.length) return null; const s = [...L].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
/* Interakce = lajky + komentáře. Když účet lajky skrývá, výkon se nepočítá. */
const interakce = (m) => (m.lajky == null ? null : m.lajky + (m.komentare || 0));

export async function prehledIg(env) {
  await pripravit(env.DB);
  let propojeni = null;
  try { const sp = await spojeni(env); await zalozitVlastni(env, sp); } catch (e) { propojeni = e.message; }
  const od90 = new Date(Date.now() - 90 * DEN).toISOString(), od30 = mistni(Date.now() - 30 * DEN).klic;
  const [u, m, d, n, s] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM ig_ucty ORDER BY vlastni DESC, sledujici DESC'),
    env.DB.prepare('SELECT * FROM ig_media WHERE kdy >= ? ORDER BY kdy DESC').bind(od90),
    env.DB.prepare('SELECT ucet, den, sledujici FROM ig_ucty_den WHERE den >= ? ORDER BY den').bind(od30),
    env.DB.prepare("SELECT * FROM ig_namety ORDER BY termin IS NULL OR termin='', termin, id DESC LIMIT 500"),
    env.DB.prepare('SELECT klic, text, upraveno FROM ig_strategie')
  ]);
  const top = [];
  const ucty = u.results.map((x) => {
    const M = m.results.filter((y) => y.ucet === x.ucet), hod = M.map(interakce).filter((v) => v != null), med = median(hod);
    const D = d.results.filter((y) => y.ucet === x.ucet), prvni = D[0], posl = D[D.length - 1];
    const typy = {}; for (const y of M) typy[y.typ] = (typy[y.typ] || 0) + 1;
    /* Okno: 90 dní, u aktivních účtů jen tak daleko, kam sahá 50 načtených příspěvků. */
    const dni = M.length >= 50 ? Math.max(1, (Date.now() - Date.parse(M[M.length - 1].kdy)) / DEN) : 90;
    if (M.length >= 5 && med > 0) for (const y of M) { const v = interakce(y); if (v != null) top.push({ ...y, vlastni: x.vlastni, interakce: v, nasobek: v / med }); }
    return { ...x, median: med, mira: med != null && x.sledujici ? med / x.sledujici : null, tydne: M.length ? M.length / dni * 7 : 0, typy, vzorek: M.length,
      zmena: prvni && posl && prvni.den !== posl.den ? { od: prvni.den, o: posl.sledujici - prvni.sledujici } : null };
  });
  top.sort((a, b) => b.nasobek - a.nasobek);
  /* Nejvýš 8 příspěvků od jednoho účtu, ať jeden silný účet nezabere celý přehled. */
  const pocet = {}, vyber = top.filter((x) => (pocet[x.ucet] = (pocet[x.ucet] || 0) + 1) <= 8).slice(0, 80);
  return { propojeni, ucty, top: vyber, namety: n.results, strategie: Object.fromEntries(s.results.map((x) => [x.klic, x])) };
}

/* ---- Změny ---- */
export async function ucetPridat(env, d) {
  await pripravit(env.DB);
  const ucet = jmenoUctu(d.ucet), sp = await spojeni(env);
  if (ucet === sp.my) throw new Error('To je náš účet, ten už tu je.');
  if (await env.DB.prepare('SELECT 1 FROM ig_ucty WHERE ucet=?').bind(ucet).first()) throw new Error('@' + ucet + ' už sleduješ.');
  if ((await env.DB.prepare('SELECT COUNT(*) n FROM ig_ucty').first()).n >= MAX_UCTU) throw new Error(`Nejvýš ${MAX_UCTU} účtů.`);
  await env.DB.prepare('INSERT INTO ig_ucty(ucet,vlastni,poznamka,pridano) VALUES(?,0,?,?)').bind(ucet, dlouhy(d.poznamka, 1000), ted()).run();
  const ch = await nacist(env, sp, ucet, 0);
  if (ch) { await env.DB.prepare('DELETE FROM ig_ucty WHERE ucet=?').bind(ucet).run(); throw new Error(ch); }
  return { ok: true, ucet };
}
export async function ucetObnovit(env, d) {
  await pripravit(env.DB);
  const u = await env.DB.prepare('SELECT ucet, vlastni FROM ig_ucty WHERE ucet=?').bind(jmenoUctu(d.ucet)).first();
  if (!u) throw new Error('Účet tu není.');
  const ch = await nacist(env, await spojeni(env), u.ucet, u.vlastni);
  if (ch) throw new Error(ch);
  return { ok: true };
}
export async function ucetPoznamka(env, d) {
  await pripravit(env.DB);
  await env.DB.prepare('UPDATE ig_ucty SET poznamka=? WHERE ucet=?').bind(dlouhy(d.poznamka, 1000), jmenoUctu(d.ucet)).run();
  return { ok: true };
}
export async function ucetSmazat(env, d) {
  await pripravit(env.DB);
  const ucet = jmenoUctu(d.ucet), db = env.DB;
  const u = await db.prepare('SELECT vlastni FROM ig_ucty WHERE ucet=?').bind(ucet).first();
  if (!u || u.vlastni) throw new Error('Tenhle účet nejde odebrat.');
  await db.batch(['ig_media', 'ig_ucty_den', 'ig_ucty'].map((t) => db.prepare(`DELETE FROM ${t} WHERE ucet=?`).bind(ucet)));
  return { ok: true };
}

export async function nametUlozit(env, d) {
  await pripravit(env.DB);
  const nazev = radek(d.nazev, 160); if (!nazev) throw new Error('Doplň název námětu.');
  const termin = String(d.termin || ''); if (termin && !/^\d{4}-\d{2}-\d{2}$/.test(termin)) throw new Error('Neplatné datum.');
  const insp = /^https:\/\/(www\.)?instagram\.com\//.test(d.inspirace || '') ? radek(d.inspirace, 300) : '';
  const h = [nazev, FORMATY.includes(d.format) ? d.format : 'reel', dlouhy(d.hook, 500), dlouhy(d.scenar, 8000), dlouhy(d.popisek, 2200), STAVY.includes(d.stav) ? d.stav : 'napad', termin, insp, ted()];
  if (d.id) {
    const r = await env.DB.prepare('UPDATE ig_namety SET nazev=?,format=?,hook=?,scenar=?,popisek=?,stav=?,termin=?,inspirace=?,upraveno=? WHERE id=? RETURNING *').bind(...h, +d.id).first();
    if (!r) throw new Error('Námět už neexistuje.');
    return r;
  }
  return env.DB.prepare('INSERT INTO ig_namety(nazev,format,hook,scenar,popisek,stav,termin,inspirace,upraveno,vytvoreno) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING *').bind(...h, ted()).first();
}
export async function nametSmazat(env, d) {
  await pripravit(env.DB);
  await env.DB.prepare('DELETE FROM ig_namety WHERE id=?').bind(+d.id || 0).run();
  return { ok: true };
}
export async function strategieUlozit(env, d) {
  await pripravit(env.DB);
  if (!SEKCE.includes(d.klic)) throw new Error('Neplatný požadavek');
  const t = ted();
  await env.DB.prepare('INSERT INTO ig_strategie(klic,text,upraveno) VALUES(?,?,?) ON CONFLICT(klic) DO UPDATE SET text=excluded.text, upraveno=excluded.upraveno').bind(d.klic, dlouhy(d.text, 8000), t).run();
  return { ok: true, upraveno: t };
}

/* ---- Komentáře pod našimi příspěvky ---- */
export async function komentareIg(env, obnovit) {
  const k = (await komunikace(env, { obnovit })).komentare.instagram;
  if (k.chyba) throw new Error(k.chyba);
  return { polozky: k.polozky.filter((x) => !x.odpovezeno && !x.vyrizeno).sort((a, b) => (a.kdy < b.kdy ? 1 : -1)) };
}
export async function odpovedet(env, d) {
  const id = (String(d.id || '').match(/^ig:(\d{5,30})$/) || [])[1], text = dlouhy(d.text, 1000);
  if (!id) throw new Error('Neplatný požadavek');
  if (!text) throw new Error('Napiš odpověď.');
  const sp = await spojeni(env);
  let r; try { r = await graph(`/${id}/replies`, { metoda: 'POST', token: sp.token, param: { message: text } }); } catch (e) {
    throw new Error(e.kod === 10 || (e.kod >= 200 && e.kod < 300) ? 'Chybí oprávnění odpovídat na komentáře (instagram_manage_comments).' : srozumitelne(e));
  }
  await env.KV.delete('kom:data').catch(() => {});
  return { ok: true, id: r.id };
}
