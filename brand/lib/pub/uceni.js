/* Učení z vlastních příspěvků: kdy zveřejněné příspěvky Modecku dopadly nejlíp.
 *
 * Měření (plánovač, max. 3 příspěvky za běh): u každé sítě zveřejněného příspěvku (ne Story) se 3 až 30 dní
 * po zveřejnění načte výkon, nejvýš jednou za 24 h, naposledy po 7 dnech (pak už se čísla skoro nemění).
 *  - Instagram: views (insights, když je oprávnění), jinak to se srovná z lajků a komentářů (lajky + 3 × komentáře)
 *  - Facebook: reakce + 3 × komentáře + 5 × sdílení
 *  - YouTube: zhlédnutí (statistics.viewCount)
 * Tabulka pub_vykon (jedna řádka na cíl): sit, typ, kdy, den (1–7), hod, hodnota, merena.
 *
 * Faktory pro doporučení: výkon příspěvku ÷ geometrický průměr sítě (logaritmicky), průměr v okně
 * „všední den / víkend × blok hodin“. Podmínka: učení se zapne až od UCIT_OD změřených příspěvků na síti,
 * do té doby platí jen výchozí data. Váha roste s počtem příspěvků v okně (n / (n + 4)), faktor 0,6–1,5. */
import { graph, metaUcet, ytToken } from './ucty.js';
import { pripravit, ted, mistni } from './zaklad.js';

export const UCIT_OD = 6;
export const BLOKY = [[7, 9], [10, 12], [13, 15], [16, 18], [19, 22]];
export const blok = (hod) => BLOKY.findIndex(([a, b]) => hod >= a && hod <= b);
const DEN = 864e5;

async function tabulka(db) {
  await pripravit(db);
  await db.prepare(`CREATE TABLE IF NOT EXISTS pub_vykon(cil INTEGER PRIMARY KEY, sit TEXT, typ TEXT, kdy TEXT, den INTEGER, hod INTEGER,
    hodnota REAL, metrika TEXT, merena TEXT)`).run();
}

async function zmerit(env, c) {
  if (c.sit === 'youtube') {
    const tok = await ytToken(env);
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(c.ext_id)}`, { headers: { authorization: 'Bearer ' + tok } });
    const s = (await r.json()).items?.[0]?.statistics;
    if (!s) throw new Error('video nenalezeno');
    return { hodnota: +s.viewCount || 0, metrika: 'zhlédnutí' };
  }
  const m = await metaUcet(env), token = m?.stranka?.token;
  if (!token) throw new Error('Meta není propojená');
  if (c.sit === 'instagram') {
    try {
      const i = await graph(`/${c.ext_id}/insights`, { token, param: { metric: 'views' } });
      const v = i.data?.[0]?.values?.[0]?.value ?? i.data?.[0]?.total_value?.value;
      if (v != null) return { hodnota: +v, metrika: 'views' };
    } catch {}
    const d = await graph(`/${c.ext_id}`, { token, param: { fields: 'like_count,comments_count' } });
    return { hodnota: (+d.like_count || 0) + 3 * (+d.comments_count || 0), metrika: 'interakce' };
  }
  let d;
  try { d = await graph(`/${c.ext_id}`, { token, param: { fields: 'reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares' } }); }
  catch { d = await graph(`/${c.ext_id}`, { token, param: { fields: 'likes.summary(total_count).limit(0),comments.summary(total_count).limit(0)' } }); }
  const n = (x) => +x?.summary?.total_count || 0;
  return { hodnota: n(d.reactions || d.likes) + 3 * n(d.comments) + 5 * (+d.shares?.count || 0), metrika: 'interakce' };
}

/* Plánovač: změř pár příspěvků, které na to čekají. */
export async function merit(env, limit = 3) {
  await tabulka(env.DB);
  const t = Date.now(), od = new Date(t - 30 * DEN).toISOString(), do_ = new Date(t - 3 * DEN).toISOString();
  const r = await env.DB.prepare(`SELECT c.id, c.sit, c.ext_id, p.kdy, p.typ, v.merena FROM pub_cile c JOIN pub_prispevky p ON p.id=c.prispevek
    LEFT JOIN pub_vykon v ON v.cil=c.id
    WHERE c.stav='hotovo' AND c.ext_id<>'' AND p.typ<>'story' AND p.kdy BETWEEN ? AND ?
      AND (v.merena IS NULL OR (v.merena < ? AND julianday(v.merena) < julianday(p.kdy) + 7))
    ORDER BY v.merena IS NOT NULL, p.kdy LIMIT ?`).bind(od, do_, new Date(t - DEN).toISOString(), limit).all();
  let n = 0;
  for (const c of r.results) {
    let v; try { v = await zmerit(env, c); } catch { v = null; }
    const m = mistni(c.kdy);
    await env.DB.prepare(`INSERT INTO pub_vykon(cil,sit,typ,kdy,den,hod,hodnota,metrika,merena) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(cil) DO UPDATE SET hodnota=COALESCE(excluded.hodnota, pub_vykon.hodnota), metrika=COALESCE(excluded.metrika, pub_vykon.metrika), merena=excluded.merena`)
      .bind(c.id, c.sit, c.typ, c.kdy, m.den, m.hod, v ? v.hodnota : null, v ? v.metrika : null, ted()).run();
    if (v) n++;
  }
  return n;
}

/* Faktory pro doporučení: { sit: { n, f: { 'v-2': 1.18, 'k-3': 0.8, … } } } (v = všední den, k = víkend). */
export async function faktory(env, site) {
  await tabulka(env.DB);
  const r = await env.DB.prepare(`SELECT sit, den, hod, hodnota FROM pub_vykon WHERE hodnota IS NOT NULL AND kdy > ? AND sit IN (${site.map(() => '?').join(',')})`)
    .bind(new Date(Date.now() - 180 * DEN).toISOString(), ...site).all();
  const out = {};
  for (const s of site) {
    const R = r.results.filter((x) => x.sit === s && blok(x.hod) >= 0), n = R.length;
    out[s] = { n, f: null };
    if (n < UCIT_OD) continue;
    /* Srovnání s geometrickým průměrem sítě: lepší okna > 1, horší < 1. */
    const lg = R.map((x) => Math.log2(Math.max(1, x.hodnota))), prum = lg.reduce((a, b) => a + b, 0) / n;
    const ok = {};
    R.forEach((x, i) => { const k = (x.den >= 6 ? 'k-' : 'v-') + blok(x.hod); (ok[k] ||= []).push(Math.max(-2, lg[i] - prum)); });
    out[s].f = Object.fromEntries(Object.entries(ok).map(([k, L]) => {
      const w = L.length / (L.length + 4), stred = L.reduce((a, b) => a + b, 0) / L.length;
      return [k, Math.min(1.5, Math.max(0.6, 2 ** (w * stred)))];
    }));
  }
  return out;
}
