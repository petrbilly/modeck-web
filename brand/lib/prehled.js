/* Přehled webu: návštěvy webů (modeck.cz, web.modeck.cz, bio.modeck.cz), firmy a odeslané formuláře.
 * Data zapisují funkce webu modeck-web do D1 `modeck` (tabulka web_navstevy, sloupce web a akce). */
import { txt } from './spolecne.js';
export const DNI = [7, 28, 90];
export const WEBY = ['modeck.cz', 'web.modeck.cz', 'bio.modeck.cz'];
const ted = () => new Date().toISOString();
const W = "COALESCE(NULLIF(n.web,''),'web.modeck.cz')", V = "COALESCE(n.akce,'')=''";
const web = (w) => (WEBY.includes(w) ? w : '');

/* Návštěvy po webech a dohromady (vlastní počítadlo, stejná metodika na všech webech). */
export async function navstevy(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const db = env.DB, od = new Date(Date.now() - dni * 864e5).toISOString(), pred = new Date(Date.now() - 2 * dni * 864e5).toISOString();
  const S = `SELECT ${W} w, SUM(${V}) z, COUNT(DISTINCT n.navstevnik) l, SUM(n.akce='klik') k, SUM(n.akce='pokladna') p, SUM(n.akce='nakup') n FROM web_navstevy n`;
  const [ted_, pred_, celkem, celkemPred, dny, stranky, zdroje, kliky, zacatky] = await db.batch([
    db.prepare(`${S} WHERE n.kdy>=? GROUP BY 1`).bind(od),
    db.prepare(`${S} WHERE n.kdy>=? AND n.kdy<? GROUP BY 1`).bind(pred, od),
    db.prepare('SELECT COUNT(DISTINCT navstevnik) l FROM web_navstevy WHERE kdy>=?').bind(od),
    db.prepare('SELECT COUNT(DISTINCT navstevnik) l FROM web_navstevy WHERE kdy>=? AND kdy<?').bind(pred, od),
    db.prepare(`SELECT ${W} w, substr(n.kdy,1,10) d, SUM(${V}) z, COUNT(DISTINCT n.navstevnik) l FROM web_navstevy n WHERE n.kdy>=? GROUP BY 1,2 ORDER BY 2`).bind(od),
    db.prepare(`SELECT ${W} w, n.stranka s, COUNT(*) c FROM web_navstevy n WHERE n.kdy>=? AND ${V} GROUP BY 1,2 ORDER BY c DESC LIMIT 300`).bind(od),
    db.prepare(`SELECT ${W} w, n.odkud s, COUNT(DISTINCT n.navstevnik) c FROM web_navstevy n WHERE n.kdy>=? AND n.odkud<>'' GROUP BY 1,2 ORDER BY c DESC LIMIT 300`).bind(od),
    db.prepare(`SELECT ${W} w, n.stranka s, COUNT(*) c FROM web_navstevy n WHERE n.kdy>=? AND n.akce='klik' GROUP BY 1,2 ORDER BY c DESC LIMIT 100`).bind(od),
    db.prepare(`SELECT ${W} w, MIN(n.kdy) k FROM web_navstevy n GROUP BY 1`)
  ]);
  const po = (rows) => { const o = {}; for (const x of rows.results) (o[x.w] ||= []).length < 10 && o[x.w].push([x.s, x.c]); return o; };
  const mapa = (rows) => Object.fromEntries(rows.results.map((x) => [x.w, { z: x.z || 0, l: x.l || 0, k: x.k || 0, p: x.p || 0, n: x.n || 0 }]));
  return {
    dni, kdy: ted(), weby: WEBY,
    ted: mapa(ted_), pred: mapa(pred_),
    lide: { ted: celkem.results[0]?.l || 0, pred: celkemPred.results[0]?.l || 0 },
    dny: dny.results, stranky: po(stranky), zdroje: po(zdroje), kliky: po(kliky),
    od: Object.fromEntries(zacatky.results.map((x) => [x.w, x.k]))
  };
}

export async function firmyWeb(env, dni, w = '') {
  w = web(w);
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const db = env.DB;
  const od = new Date(Date.now() - dni * 864e5).toISOString(), tyden = new Date(Date.now() - 7 * 864e5).toISOString();
  const J = 'FROM web_navstevy n JOIN web_bloky b ON b.blok=n.blok', WF = `(?='' OR ${W}=?)`, F = `b.typ='firma' AND b.org NOT IN (SELECT org FROM web_skryte) AND ${WF}`;
  const [souhrn, firmy, stranky, prvni, zacatek, skryte, dny] = await db.batch([
    db.prepare(`SELECT CASE WHEN b.org IN (SELECT org FROM web_skryte) THEN 'skryto' ELSE COALESCE(b.typ,'isp') END typ, SUM(${V}) z, COUNT(DISTINCT n.navstevnik) l FROM web_navstevy n LEFT JOIN web_bloky b ON b.blok=n.blok WHERE n.kdy>=? AND ${WF} GROUP BY 1`).bind(od, w, w),
    db.prepare(`SELECT b.org, MAX(b.domena) domena, MAX(b.zdroj) zdroj, SUM(${V}) z, group_concat(DISTINCT ${W}) weby, COUNT(DISTINCT n.navstevnik) l, COUNT(DISTINCT substr(n.kdy,1,10)) dni, MIN(n.kdy) od, MAX(n.kdy) posledni, MAX(n.mesto) mesto, MAX(n.zeme) zeme, group_concat(DISTINCT NULLIF(n.odkud,'')) odkud ${J} WHERE n.kdy>=? AND ${F} GROUP BY b.org ORDER BY l DESC, z DESC LIMIT 300`).bind(od, w, w),
    db.prepare(`SELECT b.org, CASE WHEN ? = '' THEN replace(${W},'.modeck.cz','')||' '||n.stranka ELSE n.stranka END stranka, COUNT(*) c ${J} WHERE n.kdy>=? AND ${F} GROUP BY 1,2 ORDER BY c DESC LIMIT 3000`).bind(w, od, w, w),
    db.prepare(`SELECT b.org, MIN(n.kdy) k ${J} WHERE ${F} GROUP BY b.org`).bind(w, w),
    db.prepare(`SELECT MIN(n.kdy) k FROM web_navstevy n WHERE ${WF}`).bind(w, w),
    db.prepare('SELECT org,kdo,kdy FROM web_skryte ORDER BY kdy DESC'),
    db.prepare(`SELECT substr(n.kdy,1,10) d, SUM(${V}) z, COUNT(DISTINCT n.navstevnik) l FROM web_navstevy n WHERE n.kdy>=? AND ${WF} GROUP BY 1 ORDER BY 1`).bind(od, w, w)
  ]);
  const st = {}, prv = Object.fromEntries(prvni.results.map((x) => [x.org, x.k]));
  for (const x of stranky.results) (st[x.org] ||= []).length < 8 && st[x.org].push([x.stranka, x.c]);
  return {
    dni, web: w, kdy: ted(), od: zacatek.results[0]?.k || null,
    souhrn: Object.fromEntries(souhrn.results.map((x) => [x.typ, { z: x.z, l: x.l }])),
    dny: dny.results,
    firmy: firmy.results.map((f) => ({ ...f, weby: f.weby ? f.weby.split(',') : [], odkud: f.odkud ? f.odkud.split(',').slice(0, 5) : [], stranky: st[f.org] || [], nova: (prv[f.org] || '') >= tyden })),
    skryte: skryte.results
  };
}

export async function webFirma(env, d) {
  const org = txt(d.org, 120);
  if (!org) throw new Error('Chybí firma');
  if (d.co === 'skryt') await env.DB.prepare('INSERT INTO web_skryte(org,kdo,kdy) VALUES(?,?,?) ON CONFLICT(org) DO NOTHING').bind(org, 'Petr', ted()).run();
  else if (d.co === 'zobrazit') await env.DB.prepare('DELETE FROM web_skryte WHERE org=?').bind(org).run();
  else throw new Error('Neplatný požadavek');
  return { ok: true };
}

export async function formulare(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const db = env.DB, od = new Date(Date.now() - dni * 864e5).toISOString();
  const [seznam, dny, temata, celkem] = await db.batch([
    db.prepare('SELECT id,kdy,web,jmeno,email,telefon,tema,zprava,stranka,utm,odeslano,vyrizeno FROM formulare WHERE kdy>=? ORDER BY id DESC LIMIT 200').bind(od),
    db.prepare('SELECT substr(kdy,1,10) d, COUNT(*) n FROM formulare WHERE kdy>=? GROUP BY 1 ORDER BY 1').bind(od),
    db.prepare('SELECT tema, COUNT(*) n FROM formulare WHERE kdy>=? GROUP BY 1 ORDER BY 2 DESC').bind(od),
    db.prepare('SELECT COUNT(*) n, SUM(vyrizeno=0) nevyrizeno, SUM(odeslano=-1) chyba, MIN(kdy) od FROM formulare')
  ]);
  return { dni, kdy: ted(), seznam: seznam.results, dny: dny.results, temata: temata.results, celkem: celkem.results[0] || {} };
}

export async function vyrizeno(env, d) {
  if (!Number.isInteger(d.id)) throw new Error('Neplatný formulář');
  await env.DB.prepare('UPDATE formulare SET vyrizeno=? WHERE id=?').bind(d.vyrizeno ? 1 : 0, d.id).run();
  return { ok: true };
}
