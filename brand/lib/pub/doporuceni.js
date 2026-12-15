/* Doporučený čas zveřejnění (Publikace → krok Kdy, výchozí čas při Naplánovat a z tlačítka Publikovat v brand manuálu).
 *
 * Skóre slotu (den × hodina v čase Praha) pro každou vybranou síť, pak průměr přes sítě:
 *  Výchozí data (platí, dokud se nenaučíme z vlastních příspěvků, viz uceni.js):
 *  - Facebook: křivka aktivity podle dne a hodiny (snímek 12/2026, Europe/Prague): špička všední dny 10 a 12 h,
 *    pak 16–18 h, víkend slabší. Odpovídá i obecným datům 2026 (Buffer: dopoledne st–čt; Sprout: út–st 12–20 h).
 *  - Instagram: obecná data 2026 (Buffer 9,6 mil. příspěvků: čt 9:00, st 12:00, st 18:00; Sprout Social: všední dny
 *    odpoledne, víkendy a brzká rána slabší). Když Meta vrátí online_followers (účet ≥ 100 sledujících a oprávnění
 *    instagram_manage_insights), smíchá se 50 : 50 s tím, kdy jsou online sledující @modeck.cz.
 *  - YouTube Shorts: Buffer 2026 (pátek 16, 18, 19 h), všední dny večer, víkend odpoledne.
 *    YouTube video: Buffer 2026 (neděle 10:00, sobota 10–15, čtvrtek 17–18).
 * Pravidla: jen 7–22 h, nejdřív za 45 minut, na jedné síti nejvýš jeden Reel / příspěvek / video za den
 * a mezi příspěvky na stejné síti aspoň 3 hodiny (Story 2 hodiny, Story se do denního limitu nepočítá).
 * Učení: od UCIT_OD změřených vlastních příspěvků na síti se skóre násobí faktorem podle toho, jak příspěvky
 * zveřejněné v daném okně (všední den / víkend × blok hodin) dopadly proti mediánu sítě (uceni.js).
 * Vrací nejlepší čas + 2 alternativy v jiné dny a skóre okamžiku „teď“. */
import { graph, metaUcet } from './ucty.js';
import { pripravit, SITE, mistni } from './zaklad.js';
import { faktory, blok, UCIT_OD } from './uceni.js';
export { mistni };

/* Facebook – výchozí křivka aktivity, po–ne × 0–23 h. */
const FB = [
  [1479, 1099, 1002, 958, 1209, 1661, 3603, 6297, 9750, 13034, 15247, 14246, 14786, 12605, 11489, 12061, 12500, 13011, 12488, 10820, 9156, 6029, 4361, 2657],
  [1684, 1201, 1098, 1012, 1214, 1668, 3596, 6232, 9414, 12324, 14999, 13949, 14646, 12497, 11781, 11693, 12454, 12232, 12120, 10991, 9295, 6412, 4617, 2781],
  [1701, 1202, 1073, 1050, 1225, 1850, 3827, 6451, 10096, 12813, 15528, 14677, 15834, 13094, 11952, 12021, 12157, 12035, 11305, 9615, 8145, 5668, 3877, 2492],
  [1505, 947, 917, 903, 959, 1481, 3112, 5280, 8113, 10490, 12351, 11510, 11965, 10010, 9633, 9960, 9987, 10284, 10561, 8754, 7531, 5265, 3579, 2257],
  [1428, 950, 857, 831, 919, 1378, 2913, 5017, 8011, 10439, 12767, 11682, 12237, 10676, 9589, 9886, 9718, 9683, 9678, 7949, 6686, 4721, 3597, 2234],
  [1337, 927, 819, 790, 840, 1097, 2127, 3652, 5640, 7044, 8850, 7880, 7871, 6516, 6245, 5968, 6055, 6001, 6288, 5613, 4737, 3727, 2601, 1749],
  [1219, 849, 772, 728, 810, 1004, 1743, 3159, 5280, 6266, 7653, 6609, 6913, 5590, 5559, 5623, 5570, 6237, 6739, 6155, 5493, 4322, 3170, 2409]
];
const FB_MAX = 15834;

const IG_DEN = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 0.85, 6: 0.6, 7: 0.65 };
const IG_HOD = [.05, .03, .02, .02, .03, .1, .3, .55, .7, .85, .8, .85, .95, .95, .95, .9, .9, .9, .95, .9, .8, .6, .35, .15];
const IG_BONUS = { '4-9': .15, '3-12': .1, '3-18': .1 };
const IG_SPROUT = { 1: [14, 16], 2: [13, 19], 3: [12, 21], 4: [12, 14] };

const YTS_DEN = { 1: .85, 2: .85, 3: .85, 4: .85, 5: 1, 6: .9, 7: .9 };
const YTS_VSEDNI = [.05, .03, .02, .02, .02, .05, .15, .3, .35, .4, .45, .5, .55, .55, .6, .7, .8, .85, 1, 1, .95, .8, .5, .2];
const YTS_VIKEND = [.05, .03, .02, .02, .02, .05, .1, .25, .4, .5, .6, .75, .85, .95, .95, .95, .95, .95, .9, .85, .7, .5, .3, .15];
const YTV_DEN = { 1: .7, 2: .7, 3: .75, 4: .85, 5: .8, 6: .95, 7: 1 };
const YTV_HOD = [.05, .03, .02, .02, .02, .05, .15, .4, .5, .7, .9, .85, .85, .8, .75, .75, .8, .85, .85, .75, .6, .45, .25, .1];

function skore(sit, typ, den, hod, igVlastni) {
  if (sit === 'facebook') return FB[den - 1][hod] / FB_MAX;
  if (sit === 'instagram') {
    let s = IG_DEN[den] * IG_HOD[hod] + (IG_BONUS[`${den}-${hod}`] || 0);
    const w = IG_SPROUT[den]; if (w && hod >= w[0] && hod <= w[1]) s += .05;
    s = Math.min(1, s);
    return igVlastni ? .5 * s + .5 * igVlastni[hod] : s;
  }
  if (sit === 'youtube') {
    if (typ === 'video') return YTV_DEN[den] * YTV_HOD[hod] + (den === 7 && hod === 10 ? .1 : 0);
    const s = YTS_DEN[den] * (den >= 6 ? YTS_VIKEND : YTS_VSEDNI)[hod] + (den === 5 && [16, 18, 19].includes(hod) ? .1 : 0);
    return Math.min(1, s);
  }
  return 0;
}

/* Kdy jsou online sledující @modeck.cz (Meta online_followers, hodiny v tichomořském čase → Praha +9 h).
 * Funguje od 100 sledujících a s oprávněním instagram_manage_insights; jinak null. Cache 24 h v KV. */
async function igOnline(env) {
  const c = await env.KV.get('pub:ig-online', 'json');
  if (c && Date.now() - c.t < 864e5) return c.hod || null;
  let hod = null, duvod = '';
  try {
    const m = await metaUcet(env), ig = m?.stranka?.ig, token = m?.stranka?.token;
    if (ig && token) {
      const d = await graph(`/${ig.id}/insights`, { token, param: { metric: 'online_followers', period: 'lifetime' } });
      const sum = Array(24).fill(0);
      for (const v of d.data?.[0]?.values || []) for (const [h, n] of Object.entries(v.value || {})) sum[(+h + 9) % 24] += +n || 0;
      const max = Math.max(...sum);
      if (max > 0) hod = sum.map((n) => n / max); else duvod = 'Meta zatím nevrací data (účet pod 100 sledujících?)';
    }
  } catch (e) { duvod = e.message; }
  await env.KV.put('pub:ig-online', JSON.stringify({ t: Date.now(), hod, duvod }));
  return hod;
}

/* Příspěvky, které už jsou naplánované nebo vyšly (kvůli rozestupům). */
async function obsazeno(env, site) {
  await pripravit(env.DB);
  const od = new Date(Date.now() - 864e5).toISOString(), do_ = new Date(Date.now() + 9 * 864e5).toISOString();
  const r = await env.DB.prepare(`SELECT p.kdy, p.typ, c.sit FROM pub_prispevky p JOIN pub_cile c ON c.prispevek=p.id
    WHERE p.stav IN ('plan','bezi','hotovo') AND c.stav<>'zruseno' AND p.kdy BETWEEN ? AND ? AND c.sit IN (${site.map(() => '?').join(',')})`).bind(od, do_, ...site).all();
  return r.results.map((x) => ({ t: Date.parse(x.kdy), typ: x.typ, sit: x.sit, den: mistni(x.kdy).klic }));
}

const NAZEV = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' };
const ZAKLAD = { facebook: 'výchozí křivka aktivity', instagram: 'obecná data 2026 (Buffer, Sprout Social)', youtube: 'obecná data 2026 (Buffer)' };
function zdroj(s, ig, F) {
  const u = F[s] || { n: 0 }, z = s === 'instagram' && ig ? 'kdy jsou online tvoji sledující + obecná data' : ZAKLAD[s];
  return `${NAZEV[s]}: ${u.f ? `učí se z ${u.n} tvých příspěvků + ${z}` : `${z}, učení od ${UCIT_OD} změřených příspěvků (zatím ${u.n})`}`;
}

export async function doporuceni(env, { typ = 'reel', site = [] } = {}) {
  site = site.filter((s) => SITE.includes(s));
  if (!site.length) return { doporuceni: [], ted: null, zdroje: [] };
  const [ig, obs, F] = await Promise.all([site.includes('instagram') ? igOnline(env).catch(() => null) : null, obsazeno(env, site).catch(() => []), faktory(env, site).catch(() => ({}))]);
  const uceni = (s, den, hod) => F[s]?.f?.[(den >= 6 ? 'k-' : 'v-') + blok(hod)] ?? 1;
  const story = typ === 'story', mezera = (story ? 2 : 3) * 36e5;
  const hodnot = (t, S = site) => {
    const m = mistni(t);
    if (m.hod < 7 || m.hod > 22) return { s: 0, m };
    for (const s of S) for (const o of obs.filter((x) => x.sit === s)) {
      if (Math.abs(o.t - t) < mezera) return { s: 0, m, kolize: true };
      if (!story && o.typ !== 'story' && o.den === m.klic) return { s: 0, m, kolize: true };
    }
    const s = S.reduce((a, x) => a + skore(x, typ, m.den, m.hod, ig) * uceni(x, m.den, m.hod), 0) / S.length;
    return { s, m };
  };
  const start = Math.ceil((Date.now() + 45 * 6e4) / 36e5) * 36e5;
  /* Nejlepší 3 časy (každý v jiný den) pro danou skupinu sítí. */
  const nejlepsi = (S) => {
    const kandidati = [];
    for (let t = start; t < Date.now() + 7 * 864e5; t += 36e5) { const h = hodnot(t, S); if (h.s > 0) kandidati.push({ t, ...h }); }
    kandidati.sort((a, b) => b.s - a.s);
    const vyber = [], dny = new Set();
    for (const k of kandidati) { if (dny.has(k.m.klic)) continue; vyber.push(k); dny.add(k.m.klic); if (vyber.length === 3) break; }
    const max = kandidati[0]?.s || 1;
    return { vyber: vyber.map((k) => ({ kdy: new Date(k.t).toISOString(), skore: Math.round(100 * k.s / max) })), max };
  };
  const spolu = nejlepsi(site), proc = (s) => Math.round(100 * s / spolu.max);
  const tedH = hodnot(Date.now());
  return {
    doporuceni: spolu.vyber,
    /* Každá síť zvlášť: vlastní nejlepší čas (Instagram, Facebook a YouTube mají jiné špičky). */
    zvlast: site.length > 1 ? Object.fromEntries(site.map((s) => [s, nejlepsi([s]).vyber])) : null,
    ted: { skore: tedH.s ? proc(tedH.s) : 0, kolize: !!tedH.kolize, noc: !tedH.s && !tedH.kolize },
    zdroje: site.map((s) => zdroj(s, ig, F)),
    uceni: Object.fromEntries(site.map((s) => [s, { zmereno: F[s]?.n || 0, aktivni: !!F[s]?.f }])),
    pravidla: story ? 'Mezi Stories na stejné síti aspoň 2 hodiny.' : 'Nejvýš jeden příspěvek denně na síť, rozestup aspoň 3 hodiny, jen 7–22 h.'
  };
}
