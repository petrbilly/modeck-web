/* Přehled webu: firmy na web.modeck.cz a odeslané formuláře. Data zapisují funkce webu modeck-web do D1 `modeck`. */
import { txt } from './spolecne.js';
export const DNI = [7, 28, 90];
const ted = () => new Date().toISOString();

export async function firmyWeb(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const db = env.DB;
  const od = new Date(Date.now() - dni * 864e5).toISOString(), tyden = new Date(Date.now() - 7 * 864e5).toISOString();
  const J = 'FROM web_navstevy n JOIN web_bloky b ON b.blok=n.blok', F = "b.typ='firma' AND b.org NOT IN (SELECT org FROM web_skryte)";
  const [souhrn, firmy, stranky, prvni, zacatek, skryte, dny] = await db.batch([
    db.prepare(`SELECT CASE WHEN b.org IN (SELECT org FROM web_skryte) THEN 'skryto' ELSE COALESCE(b.typ,'isp') END typ, COUNT(*) z, COUNT(DISTINCT n.navstevnik) l FROM web_navstevy n LEFT JOIN web_bloky b ON b.blok=n.blok WHERE n.kdy>=? GROUP BY 1`).bind(od),
    db.prepare(`SELECT b.org, MAX(b.domena) domena, MAX(b.zdroj) zdroj, COUNT(*) z, COUNT(DISTINCT n.navstevnik) l, COUNT(DISTINCT substr(n.kdy,1,10)) dni, MIN(n.kdy) od, MAX(n.kdy) posledni, MAX(n.mesto) mesto, MAX(n.zeme) zeme, group_concat(DISTINCT NULLIF(n.odkud,'')) odkud ${J} WHERE n.kdy>=? AND ${F} GROUP BY b.org ORDER BY l DESC, z DESC LIMIT 300`).bind(od),
    db.prepare(`SELECT b.org, n.stranka, COUNT(*) c ${J} WHERE n.kdy>=? AND ${F} GROUP BY b.org, n.stranka ORDER BY c DESC LIMIT 3000`).bind(od),
    db.prepare(`SELECT b.org, MIN(n.kdy) k ${J} WHERE ${F} GROUP BY b.org`),
    db.prepare('SELECT MIN(kdy) k FROM web_navstevy'),
    db.prepare('SELECT org,kdo,kdy FROM web_skryte ORDER BY kdy DESC'),
    db.prepare("SELECT substr(kdy,1,10) d, COUNT(*) z, COUNT(DISTINCT navstevnik) l FROM web_navstevy WHERE kdy>=? GROUP BY 1 ORDER BY 1").bind(od)
  ]);
  const st = {}, prv = Object.fromEntries(prvni.results.map((x) => [x.org, x.k]));
  for (const x of stranky.results) (st[x.org] ||= []).length < 8 && st[x.org].push([x.stranka, x.c]);
  return {
    dni, kdy: ted(), od: zacatek.results[0]?.k || null,
    souhrn: Object.fromEntries(souhrn.results.map((x) => [x.typ, { z: x.z, l: x.l }])),
    dny: dny.results,
    firmy: firmy.results.map((f) => ({ ...f, odkud: f.odkud ? f.odkud.split(',').slice(0, 5) : [], stranky: st[f.org] || [], nova: (prv[f.org] || '') >= tyden })),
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
