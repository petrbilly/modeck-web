/* Modeck – SEO kontrola webů (sekce SEO v interní části brand manuálu, /prehled/seo/). Převzato z brand manuálu AMiT.
 * Weby: modeck.cz (e-shop na Shopify), web.modeck.cz, bio.modeck.cz.
 * Kolo: jednou za noc (plánovač, po 0:20 v Praze) se načte robots.txt a sitemapy všech webů, adresy jdou do fronty.
 *   Web bez sitemapy (bio) = úvodní stránka a odkazy z ní na stejném webu. Nové adresy a změněný lastmod jdou na řadu první.
 * Krok: plánovač každé 2 minuty zkontroluje SEO_DAVKA stránek (výchozí 2). Tlačítko „Zkontrolovat teď“ projede web z prohlížeče.
 * Konec kola: duplicitní titulky a popisy, SEO index (celkem i po webech) a záznam do historie (seo_historie).
 * Hromadné opravy: návrhy titulků, popisů a alt textů jde zatím prohlížet a stáhnout v CSV; zápis do Shopify (Admin API) = fáze 2.
 * D1 = env.DB (databáze modeck), tabulky seo_* se zakládají samy. */

export const WEBY = ['https://modeck.cz', 'https://web.modeck.cz', 'https://bio.modeck.cz'];
const WEB = WEBY[0], UA = 'Modeck-SEO-kontrola/1.0 (+https://brand.modeck.cz/zasady-ochrany-osobnich-udaju)';
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
const puvod = (u) => { try { return new URL(u).origin; } catch { return WEB; } };
const ted = () => new Date().toISOString();
const txt = (x, n = 300) => String(x ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
const ent = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—');
const cisty = (h) => ent(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
const atr = (tag, a) => { const m = tag.match(new RegExp('\\s' + a + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')); return m ? ent(m[2] ?? m[3] ?? m[4] ?? '') : null; };

/* Stránky, které do vyhledávání nepatří (Shopify: košík, účet, pokladna, vyhledávání). */
const VYRADIT = /\/(cart|account|checkouts?|search|kosik|pokladna|ucet)(\/|$|\?)/;
const GENERICKE = /^(homepage|home|domů|úvod|untitled|bez názvu|uncategorized|nezařazené|page|stránka)\b/i;

/* Body: co se strhává ze 100. auto = umí to hromadná oprava. kat = kategorie v přehledu. */
export const PROBLEMY = {
  stav: { t: 'Stránka nevrací 200', kat: 'Technika', vaha: 100 },
  presmerovani: { t: 'V sitemapě je přesměrovaná adresa', kat: 'Technika', vaha: 15 },
  noindex: { t: 'Je v sitemapě, ale má noindex', kat: 'Technika', vaha: 30 },
  vyradit: { t: 'Nemá být ve vyhledávání (košík, účet, heslo)', kat: 'Technika', vaha: 15, auto: 'noindex' },
  titulek_chybi: { t: 'Chybí titulek', kat: 'Obsah', vaha: 20, auto: 'titulek' },
  titulek_obecny: { t: 'Titulek je obecný (např. „Homepage“)', kat: 'Obsah', vaha: 12, auto: 'titulek' },
  titulek_delka: { t: 'Titulek je moc krátký nebo dlouhý', kat: 'Obsah', vaha: 6, auto: 'titulek' },
  titulek_dup: { t: 'Stejný titulek má víc stránek', kat: 'Obsah', vaha: 8, auto: 'titulek' },
  popis_chybi: { t: 'Chybí popis pro Google', kat: 'Obsah', vaha: 15, auto: 'popis' },
  popis_delka: { t: 'Popis pro Google je moc krátký nebo dlouhý', kat: 'Obsah', vaha: 6, auto: 'popis' },
  popis_dup: { t: 'Stejný popis má víc stránek', kat: 'Obsah', vaha: 6, auto: 'popis' },
  h1_chybi: { t: 'Chybí nadpis H1', kat: 'Obsah', vaha: 12 },
  h1_vice: { t: 'Víc nadpisů H1', kat: 'Obsah', vaha: 4 },
  malo_textu: { t: 'Málo vlastního textu', kat: 'Obsah', vaha: 8 },
  alt: { t: 'Obrázky bez popisku (alt)', kat: 'Obrázky', vaha: 10, auto: 'alt' },
  canonical: { t: 'Chybí canonical', kat: 'Technika', vaha: 5 },
  schema: { t: 'Chybí strukturovaná data', kat: 'Technika', vaha: 5 },
  organizace: { t: 'Úvodní stránka nemá data o firmě (Organization)', kat: 'Technika', vaha: 8 },
  og: { t: 'Chybí obrázek pro sdílení (og:image)', kat: 'Technika', vaha: 3 },
  url_dup: { t: 'Adresa končí číslem (možná duplicita, např. /drzak-1)', kat: 'Technika', vaha: 5 },
  pomala: { t: 'Stránka se načítá pomalu', kat: 'Rychlost', vaha: 8 },
  tezka: { t: 'Stránka má přes 400 kB HTML', kat: 'Rychlost', vaha: 3 }
};

export async function tabulky(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS seo_stranky(url TEXT PRIMARY KEY, web TEXT, typ TEXT, jazyk TEXT, wp_id INTEGER, wp_typ TEXT, lastmod TEXT, prvni TEXT, kontrola TEXT, zmena TEXT,
      v_sitemape INTEGER DEFAULT 1, stav INTEGER, ms INTEGER, kb INTEGER, titulek TEXT, popis TEXT, h1 TEXT, slov INTEGER, perex TEXT, obrazky TEXT, data TEXT, problemy TEXT, skore INTEGER, potencial INTEGER)`),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_fronta(url TEXT PRIMARY KEY, priorita INTEGER, bez_cache INTEGER DEFAULT 0, pridano TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_historie(den TEXT PRIMARY KEY, idx INTEGER, potencial INTEGER, stranek INTEGER, problemu INTEGER, kategorie TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_opravy(id INTEGER PRIMARY KEY, kdy TEXT, kdo TEXT, url TEXT, pole TEXT, stara TEXT, nova TEXT, vysledek TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_stav(k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_texty(url TEXT, pole TEXT, hodnota TEXT, kdy TEXT, PRIMARY KEY(url, pole))'),
    db.prepare('CREATE TABLE IF NOT EXISTS seo_ukoly(url TEXT, problem TEXT, info TEXT, stav TEXT, prvni TEXT, opraveno TEXT, PRIMARY KEY(url, problem))')
  ]);
}
const stav = async (db, k) => { const r = await db.prepare('SELECT v FROM seo_stav WHERE k=?').bind(k).first(); try { return r ? JSON.parse(r.v) : null; } catch { return null; } };
const ulozStav = (db, k, v) => db.prepare('INSERT OR REPLACE INTO seo_stav VALUES(?,?)').bind(k, JSON.stringify(v)).run();

async function stahni(url, ms = 15000) {
  const t0 = Date.now();
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' }, redirect: 'manual', signal: AbortSignal.timeout(ms) });
  return { r, ms: Date.now() - t0 };
}

/* ---------- Kolo: sitemapa → fronta ---------- */
export async function kolo(env) {
  const db = env.DB; await tabulky(db);
  const adresy = new Map(), webInfo = {};
  for (const W of WEBY) {
    const robots = await (await stahni(W + '/robots.txt')).r.text().catch(() => '');
    const mapy = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]).filter((u) => host(u) === host(W));
    if (!mapy.length) mapy.push(W + '/sitemap.xml');
    const vidim = new Set(); let pocet = 0;
    const projdi = async (u, hloubka) => {
      if (vidim.has(u) || hloubka > 2 || vidim.size > 40) return; vidim.add(u);
      const { r } = await stahni(u).catch(() => ({ r: null }));
      if (!r || r.status !== 200) return;
      const t = await r.text();
      for (const m of t.matchAll(/<sitemap>[\s\S]*?<loc>\s*([^<\s]+)\s*<\/loc>/g)) await projdi(ent(m[1]), hloubka + 1);
      const sm = (u.match(/sitemap_([a-z]+)_\d/) || u.match(/\/([a-z_-]+?)-sitemap\d*\.xml/) || [])[1] || 'jine';
      const typ = { products: 'product', pages: 'page', collections: 'collection', blogs: 'post' }[sm] || sm;
      for (const m of t.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
        const loc = ent((m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/) || [])[1] || ''), lm = (m[1].match(/<lastmod>\s*([^<\s]+)/) || [])[1] || '';
        if (host(loc) === host(W)) { adresy.set(loc, { url: loc, web: host(W), typ: typCesty(new URL(loc).pathname, typ), lastmod: lm, jazyk: 'cs' }); pocet++; }
      }
    };
    for (const m of mapy) await projdi(m, 0);
    /* web bez sitemapy: úvodní stránka a odkazy z ní na stejném webu */
    if (!pocet) {
      adresy.set(W + '/', { url: W + '/', web: host(W), typ: 'page', lastmod: '', jazyk: 'cs' }); pocet = 1;
      const { r } = await stahni(W + '/').catch(() => ({ r: null }));
      if (r && r.status === 200) for (const m of (await r.text()).matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
        let u; try { u = new URL(ent(m[1]), W + '/'); } catch { continue; }
        if (u.host !== host(W) || /\.(pdf|jpe?g|png|webp|zip|mp4|svg)$/i.test(u.pathname) || VYRADIT.test(u.pathname) || pocet >= 30) continue;
        u.search = ''; if (!adresy.has(u.href)) { adresy.set(u.href, { url: u.href, web: host(W), typ: 'page', lastmod: '', jazyk: 'cs' }); pocet++; }
      }
    }
    webInfo[host(W)] = { robots: !!robots, robotsSitemap: /sitemap/i.test(robots), sitemap: pocet };
  }
  if (!adresy.size) throw new Error('Sitemapy webů jsou prázdné nebo nedostupné');
  const a = JSON.stringify([...adresy.values()]), n = ted();
  await db.batch([
    db.prepare('UPDATE seo_stranky SET v_sitemape=0'),
    db.prepare(`INSERT INTO seo_fronta(url,priorita,pridano) SELECT json_extract(value,'$.url'),
        CASE WHEN s.url IS NULL OR IFNULL(s.lastmod,'')<>json_extract(value,'$.lastmod') THEN 0 ELSE 1 END, ?2
      FROM json_each(?1) LEFT JOIN seo_stranky s ON s.url=json_extract(value,'$.url') WHERE 1
      ON CONFLICT(url) DO UPDATE SET priorita=MIN(priorita,excluded.priorita)`).bind(a, n),
    db.prepare(`INSERT INTO seo_stranky(url,web,typ,jazyk,lastmod,prvni,v_sitemape) SELECT json_extract(value,'$.url'),json_extract(value,'$.web'),json_extract(value,'$.typ'),json_extract(value,'$.jazyk'),json_extract(value,'$.lastmod'),?2,1 FROM json_each(?1) WHERE 1
      ON CONFLICT(url) DO UPDATE SET v_sitemape=1, web=excluded.web, typ=excluded.typ, zmena=CASE WHEN IFNULL(seo_stranky.lastmod,'')<>IFNULL(excluded.lastmod,'') AND seo_stranky.kontrola IS NOT NULL THEN ?2 ELSE seo_stranky.zmena END, lastmod=excluded.lastmod`).bind(a, n)
  ]);
  const web = { robots: Object.values(webInfo).every((w) => w.robots), robotsSitemap: !!webInfo['modeck.cz']?.robotsSitemap, sitemap: adresy.size, weby: webInfo, kdy: n };
  await ulozStav(db, 'kolo', { od: n, do: null, celkem: adresy.size, web });
  return { celkem: adresy.size };
}

/* Typ stránky podle adresy (modeck.cz má vlastní adresy /produkty/, /blog/…), jinak podle sitemapy. */
function typCesty(p, typ) {
  if (p === '/') return 'page';
  if (/^\/(produkty|products|obchod)\/[^/]+/.test(p)) return 'product';
  if (/^\/(obchod|collections)\/?$/.test(p) || /^\/collections\//.test(p)) return 'collection';
  if (/^\/blog(s)?\/.+/.test(p)) return 'post';
  if (/^\/(obchodni-podminky|podminky-|zasady-|kontaktni-informace)/.test(p)) return 'pravni';
  return typ === 'jine' ? 'page' : typ;
}

/* Plánovač: kolo jednou denně po 0:20 v Praze (když dnes ještě neproběhlo), jinak krok. */
export async function planovac(env) {
  const db = env.DB; await tabulky(db);
  const k = await stav(db, 'kolo'), praha = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Prague' }));
  const dnes = praha.toISOString().slice(0, 10), poKolo = praha.getHours() * 60 + praha.getMinutes() >= 20;
  if (poKolo && (!k || (k.denKola || '') < dnes)) { const r = await kolo(env); const k2 = await stav(db, 'kolo'); k2.denKola = dnes; await ulozStav(db, 'kolo', k2); return { kolo: r }; }
  return krok(env);
}

/* ---------- Rozbor jedné stránky ---------- */
export function rozbor(html, url) {
  const hlava = html.slice(0, Math.max(html.search(/<\/head>/i), 0) || 60000), d = {};
  d.titulek = cisty((hlava.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const meta = [...hlava.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]), link = [...hlava.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const mv = (k, v) => { const t = meta.find((x) => (atr(x, k) || '').toLowerCase() === v); return t ? atr(t, 'content') : null; };
  d.popis = mv('name', 'description');
  d.robots = (mv('name', 'robots') || '').toLowerCase();
  d.og = !!mv('property', 'og:image');
  const can = link.find((x) => /canonical/i.test(atr(x, 'rel') || '')); d.canonical = can ? atr(can, 'href') : null;
  d.hreflang = link.filter((x) => atr(x, 'hreflang')).length;
  const body = html.slice(hlava.length);
  const bc = atr((body.match(/<body\b[^>]*>/i) || [''])[0], 'class') || '';
  const pid = bc.match(/\b(?:postid|page-id)-(\d+)/), tid = bc.match(/\bterm-(\d+)\b/);
  const sl = (html.match(/rel=['"]shortlink['"][^>]*\?p=(\d+)/) || [])[1];
  d.wp_id = pid ? +pid[1] : sl ? +sl : tid ? +tid[1] : null; d.wp_typ = pid || sl ? 'post' : tid ? 'term' : null;
  d.typy = [...new Set([...html.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => [...m[1].matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)].map((x) => x[1])))];
  const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => cisty(m[1]));
  d.h1 = h1;
  /* obrázky bez alt: id média z třídy wp-image-123, název souboru pro návrh */
  const bez = [];
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const t = m[0], alt = atr(t, 'alt');
    if (alt !== null && alt.trim()) continue;
    if (/aria-hidden=["']true|role=["']presentation/i.test(t)) continue;
    const src = atr(t, 'src') || atr(t, 'data-src') || '';
    if (!src || src.startsWith('data:') || /\.svg(\?|$)/i.test(src) && /logo|icon|ikon/i.test(src)) continue;
    /* záměrně prázdný alt u ozdob (ikony, piktogram, logo, sprite) je správně */
    if (alt !== null && /ikona|icon|piktogram|wordmark|sprite|zavorka|logo/i.test(src)) continue;
    const id = ((atr(t, 'class') || '').match(/wp-image-(\d+)/) || [])[1];
    if (!bez.some((b) => b.src === src)) bez.push({ src: src.slice(0, 300), id: id ? +id : null });
  }
  d.obrazky = bez.slice(0, 40); d.bezAlt = bez.length;
  /* vlastní text: odstavce a nadpisy (bez skriptů); šablona se odečte na konci kola */
  const cist = body.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<svg\b[\s\S]*?<\/svg>/gi, '');
  const p = [...cist.matchAll(/<(p|h[2-6]|li|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => cisty(m[2])).filter(Boolean);
  d.slov = p.join(' ').split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length;
  /* perex pro návrh popisu: první skutečný odstavec za nadpisem H1 (ne menu, ne patička) */
  const za = cist.slice(Math.max(0, cist.search(/<h1\b/i)));
  const odst = [...za.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => cisty(m[1]));
  d.perex = txt(odst.find((x) => x.length >= 60 && /[.,!?]/.test(x) && !/cookie|newsletter|IČO|DIČ|©|samples|we will never|account|store|shipping|password|heslo|e-mail|objednáv|účet|košík/i.test(x)) || '', 400);
  d.vypis = /\b(archive|blog|post-type-archive|tax-|category)\b/.test(bc) || /\/(aktuality|news|reference|references)\/?$/.test(new URL(url).pathname);
  return d;
}

function hodnot(d, r, url) {
  const P = [];
  const add = (k, info = '') => P.push([k, info]);
  const vyr = VYRADIT.test(url);
  if (r.stav >= 300 && r.stav < 400) { add(vyr ? 'vyradit' : 'presmerovani', r.kam ? '→ ' + r.kam.replace(puvod(url), '') : String(r.stav)); return P; }
  if (r.stav !== 200) { add('stav', String(r.stav)); return P; }
  if (vyr && !/noindex/.test(d.robots)) add('vyradit');
  if (!vyr && /noindex/.test(d.robots)) add('noindex');
  if (!d.titulek) add('titulek_chybi'); else {
    const zaklad = d.titulek.replace(/\s*[-–|]\s*MODECK\s*$/i, '');
    if (GENERICKE.test(zaklad)) add('titulek_obecny', d.titulek);
    else if (d.titulek.length < 30 || d.titulek.length > 65) add('titulek_delka', d.titulek.length + ' znaků');
  }
  if (!d.popis) add('popis_chybi'); else if (d.popis.length < 70 || d.popis.length > 165) add('popis_delka', d.popis.length + ' znaků');
  if (!vyr) {
    if (!d.h1.length) add('h1_chybi'); else if (d.h1.length > 1) add('h1_vice', d.h1.length + '×');
    if (d.bezAlt) add('alt', d.bezAlt + ' obr.');
    if (!d.canonical) add('canonical');
    if (!d.typy.length) add('schema');
    if (url === WEB + '/' && !d.typy.some((t) => /Organization|LocalBusiness|Corporation|OnlineStore/.test(t))) add('organizace');
    if (!d.og) add('og');
    if (/-\d+\/?$/.test(new URL(url).pathname) && !/\d{4}\/?$/.test(url)) add('url_dup');
  }
  if (r.ms > 3000) add('pomala', (r.ms / 1000).toFixed(1) + ' s'); else if (r.ms > 1500) add('pomala', (r.ms / 1000).toFixed(1) + ' s');
  if (r.kb > 400) add('tezka', r.kb + ' kB');
  return P;
}
/* skóre a „může být“ (po automatických opravách) */
export function skore(P) {
  let s = 100, auto = 0;
  for (const [k, info] of P) {
    const p = PROBLEMY[k]; if (!p) continue;
    let v = p.vaha;
    if (k === 'alt') v = Math.min(p.vaha, 2 + parseInt(info));
    if (k === 'pomala' && parseFloat(info) <= 3) v = 4;
    s -= v; if (p.auto) auto += v;
  }
  s = Math.max(0, s);
  return [s, Math.min(100, s + auto)];
}

/* ---------- Krok: zkontroluje pár stránek z fronty ---------- */
export async function krok(env, davka) {
  const db = env.DB; await tabulky(db);
  const n = Math.max(1, Math.min(10, davka || +env.SEO_DAVKA || 2));
  const f = (await db.prepare('SELECT url,bez_cache FROM seo_fronta ORDER BY priorita,pridano LIMIT ?').bind(n).all()).results;
  if (!f.length) return { zbyva: 0, hotovo: await dokonci(env) };
  const vys = await Promise.all(f.map(async ({ url, bez_cache }) => {
    try {
      const { r, ms } = await stahni(bez_cache ? url + (url.includes('?') ? '&' : '?') + 'seo=' + Date.now() : url, 20000);
      const t = r.status === 200 ? await r.text() : '';
      const res = { stav: r.status, ms, kb: Math.round(t.length / 1024) };
      if (r.status >= 300 && r.status < 400) res.kam = r.headers.get('location');
      const d = r.status === 200 ? rozbor(t, url) : { h1: [], obrazky: [], typy: [] };
      return { url, res, d, P: hodnot(d, res, url) };
    } catch (e) { return { url, res: { stav: 0, ms: 0, kb: 0, chyba: e.name === 'TimeoutError' ? 'nedostupná (timeout)' : txt(e.message, 80) }, d: { h1: [], obrazky: [], typy: [] }, P: [['stav', e.name === 'TimeoutError' ? 'timeout' : 'chyba']] }; }
  }));
  const n2 = ted();
  await db.batch(vys.flatMap(({ url, res, d, P }) => {
    const [s, pot] = skore(P);
    return [db.prepare(`UPDATE seo_stranky SET kontrola=?2, stav=?3, ms=?4, kb=?5, titulek=?6, popis=?7, h1=?8, slov=?9, perex=?10, obrazky=?11, data=?12, problemy=?13, skore=?14, potencial=?15, wp_id=?16, wp_typ=?17 WHERE url=?1`)
      .bind(url, n2, res.stav, res.ms, res.kb, d.titulek ?? null, d.popis ?? null, JSON.stringify(d.h1 || []), d.slov ?? 0, d.perex ?? '', JSON.stringify(d.obrazky || []),
        JSON.stringify({ vypis: d.vypis, robots: d.robots, canonical: d.canonical, hreflang: d.hreflang, typy: d.typy, og: d.og, kam: res.kam, chyba: res.chyba }), JSON.stringify(P), s, pot, d.wp_id ?? null, d.wp_typ ?? null),
      db.prepare('DELETE FROM seo_fronta WHERE url=?').bind(url)];
  }));
  const z = await db.prepare('SELECT COUNT(*) n FROM seo_fronta').first();
  return { zbyva: z?.n || 0, zkontrolovano: vys.length };
}

/* ---------- Konec kola: duplicity, šablona, index ---------- */
const VAHA_TYP = (r) => (r.url === WEB + '/' ? 5 : new URL(r.url).pathname === '/' ? 3 : ['product', 'collection'].includes(r.typ) ? 2 : VYRADIT.test(r.url) ? 0.5 : 1);
async function dokonci(env) {
  const db = env.DB, k = await stav(db, 'kolo');
  if (!k || k.do) return false;
  const R = (await db.prepare('SELECT url,typ,stav,titulek,popis,slov,problemy FROM seo_stranky WHERE v_sitemape=1 AND kontrola IS NOT NULL').all()).results;
  const ok = R.filter((r) => r.stav === 200 && !VYRADIT.test(r.url));
  const pocty = (pole) => { const m = new Map(); for (const r of ok) { const v = (r[pole] || '').trim().toLowerCase(); if (v) m.set(v, (m.get(v) || 0) + 1); } return m; };
  const dT = pocty('titulek'), dP = pocty('popis');
  const s = ok.map((r) => r.slov || 0).sort((a, b) => a - b), sablona = s.length ? s[Math.floor(s.length * 0.05)] : 0;
  const upd = [];
  for (const r of R) {
    let P = JSON.parse(r.problemy || '[]').filter(([x]) => !['titulek_dup', 'popis_dup', 'malo_textu'].includes(x));
    if (r.stav === 200 && !VYRADIT.test(r.url)) {
      const t = (r.titulek || '').trim().toLowerCase(), p = (r.popis || '').trim().toLowerCase();
      if (t && dT.get(t) > 1) P.push(['titulek_dup', dT.get(t) + ' stránek']);
      if (p && dP.get(p) > 1) P.push(['popis_dup', dP.get(p) + ' stránek']);
      const vl = (r.slov || 0) - sablona;
      if (['product', 'post'].includes(r.typ) && vl < 80) P.push(['malo_textu', Math.max(0, vl) + ' slov']);
    }
    const [sk, pot] = skore(P);
    upd.push(db.prepare('UPDATE seo_stranky SET problemy=?2, skore=?3, potencial=?4 WHERE url=?1').bind(r.url, JSON.stringify(P), sk, pot));
  }
  for (let i = 0; i < upd.length; i += 80) await db.batch(upd.slice(i, i + 80));
  await ukolySync(db);
  const ix = await index(db, k.web);
  k.do = ted(); await ulozStav(db, 'kolo', k);
  await db.prepare('INSERT OR REPLACE INTO seo_historie VALUES(?,?,?,?,?,?)').bind(k.do.slice(0, 10), ix.idx, ix.potencial, ix.stranek, ix.problemu, JSON.stringify(ix.kategorie)).run();
  return true;
}
/* Úkoly: každý nález = řádek (url, problém). Co zmizí, je „opraveno“ s datem (zelená). */
export async function ukolySync(db) {
  const n = ted();
  await db.batch([
    db.prepare(`INSERT INTO seo_ukoly(url,problem,info,stav,prvni) SELECT s.url, json_extract(p.value,'$[0]'), json_extract(p.value,'$[1]'), 'otevreno', ?1
      FROM seo_stranky s, json_each(s.problemy) p WHERE s.v_sitemape=1 AND s.kontrola IS NOT NULL
      ON CONFLICT(url,problem) DO UPDATE SET info=excluded.info, stav='otevreno', opraveno=NULL`).bind(n),
    db.prepare(`UPDATE seo_ukoly SET stav='opraveno', opraveno=?1 WHERE stav='otevreno' AND NOT EXISTS (SELECT 1 FROM seo_stranky s, json_each(s.problemy) p
      WHERE s.url=seo_ukoly.url AND s.v_sitemape=1 AND json_extract(p.value,'$[0]')=seo_ukoly.problem)`).bind(n)
  ]);
}

/* Znovu zkontrolovat jednu stránku hned (tlačítko „Opraveno – zkontrolovat“). Obchází cache parametrem v adrese. */
export async function znovu(env, url) {
  const db = env.DB; await tabulky(db);
  const r0 = await db.prepare('SELECT url,typ FROM seo_stranky WHERE url=? AND v_sitemape=1').bind(String(url || '')).first();
  if (!r0) throw new Error('Tahle stránka v kontrole není');
  const { r, ms } = await stahni(url + (url.includes('?') ? '&' : '?') + 'seo=' + Date.now(), 20000);
  const t = r.status === 200 ? await r.text() : '';
  const res = { stav: r.status, ms, kb: Math.round(t.length / 1024) };
  if (r.status >= 300 && r.status < 400) res.kam = r.headers.get('location');
  const d = r.status === 200 ? rozbor(t, url) : { h1: [], obrazky: [], typy: [] };
  const P = hodnot(d, res, url);
  if (r.status === 200 && !VYRADIT.test(url)) {
    const dup = async (pole, v, k) => { if (!v) return; const x = await db.prepare(`SELECT COUNT(*) n FROM seo_stranky WHERE v_sitemape=1 AND stav=200 AND url<>?1 AND lower(trim(${pole}))=lower(trim(?2))`).bind(url, v).first(); if (x?.n) P.push([k, (x.n + 1) + ' stránek']); };
    await dup('titulek', d.titulek, 'titulek_dup'); await dup('popis', d.popis, 'popis_dup');
  }
  const [sk, pot] = skore(P);
  await db.prepare(`UPDATE seo_stranky SET kontrola=?2, stav=?3, ms=?4, kb=?5, titulek=?6, popis=?7, h1=?8, slov=?9, perex=?10, obrazky=?11, problemy=?12, skore=?13, potencial=?14 WHERE url=?1`)
    .bind(url, ted(), res.stav, res.ms, res.kb, d.titulek ?? null, d.popis ?? null, JSON.stringify(d.h1 || []), d.slov ?? 0, d.perex ?? '', JSON.stringify(d.obrazky || []), JSON.stringify(P), sk, pot).run();
  await ukolySync(db);
  return { url, problemy: P, skore: sk, titulek: d.titulek, popis: d.popis, bezAlt: d.bezAlt || 0 };
}

/* Text, který se opraví v kódu e-shopu (Petr ho napíše, Claude ho dá do kódu). */
export async function ulozText(db, d) {
  const url = String(d.url || ''), pole = String(d.pole || ''), h = String(d.hodnota || '').replace(/\s+/g, ' ').trim();
  if (!/^https:\/\/([a-z]+\.)?modeck\.cz\//.test(url) || !['titulek', 'popis'].includes(pole) || h.length > 300) throw new Error('Neplatný text');
  if (!h) await db.prepare('DELETE FROM seo_texty WHERE url=? AND pole=?').bind(url, pole).run();
  else await db.prepare('INSERT OR REPLACE INTO seo_texty VALUES(?,?,?,?)').bind(url, pole, h, ted()).run();
  return { ok: true };
}

export async function index(db, web, jen) {
  const R = (await db.prepare('SELECT url,web,typ,skore,potencial,problemy FROM seo_stranky WHERE v_sitemape=1 AND kontrola IS NOT NULL').all()).results.filter((r) => !jen || r.web === jen);
  let sv = 0, sk = 0, sp = 0, problemu = 0; const kat = {}, kv = {};
  for (const r of R) {
    const v = VAHA_TYP(r); sv += v; sk += v * (r.skore ?? 0); sp += v * (r.potencial ?? 0);
    const P = JSON.parse(r.problemy || '[]'); problemu += P.length;
    for (const c of ['Technika', 'Obsah', 'Obrázky', 'Rychlost']) {
      const ztrata = P.filter(([k]) => PROBLEMY[k]?.kat === c).reduce((a, [k, i]) => a + (k === 'alt' ? Math.min(10, 2 + parseInt(i)) : PROBLEMY[k].vaha), 0);
      const max = c === 'Technika' ? 50 : c === 'Obsah' ? 40 : 10;
      kat[c] = (kat[c] || 0) + v * Math.max(0, 100 - (100 * ztrata) / max); kv[c] = (kv[c] || 0) + v;
    }
  }
  const srazka = web && (!jen || jen === 'modeck.cz') ? (web.robotsSitemap ? 0 : 3) : 0;
  const k = Object.fromEntries(Object.entries(kat).map(([c, x]) => [c, Math.round(x / kv[c])]));
  return { idx: sv ? Math.max(0, Math.round(sk / sv) - srazka) : 0, potencial: sv ? Math.round(sp / sv) - srazka : 0, stranek: R.length, problemu, kategorie: k };
}

/* ---------- Návrhy hromadných oprav ---------- */
const SLABA = /\s+(a|i|s|se|v|ve|z|ze|k|ke|o|u|na|do|pro|mezi|za|po|od|bez|před|přes|nad|pod|the|and|of|for|with|to|in|on|by)$/i;
const zkrat = (s, n) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n - 1), v = c.lastIndexOf('. ');
  if (v >= n * 0.6) return c.slice(0, v + 1);
  let r = c.slice(0, Math.max(c.lastIndexOf(' '), n * 0.6)).replace(/[\s,.;:–-]+$/, ''); while (SLABA.test(r)) r = r.replace(SLABA, ''); return r + '…'; };
const SUFIX = { cs: ' | MODECK', en: ' | MODECK' };
function navrhTitulku(r, d) {
  if (r.url === WEB + '/') return 'Modulární systém na stůl – čistý stůl, věci po ruce | MODECK';
  const t = (r.titulek || '').replace(/\s*[-–|]\s*MODECK\s*$/i, '').trim();
  let z = t && !GENERICKE.test(t) ? t : (d.h1?.[0] || '').trim();
  if (!z) return null;
  let s = SUFIX.cs;
  if ((z + s).length < 30) s = r.typ === 'product' ? ' – doplněk na stůl | MODECK' : ' | MODECK – systém na stůl';
  if ((z + s).length > 62) { const c = z.split(/\s*[:–|]\s+/)[0]; if (c.length >= 15) z = c; }
  return zkrat(z, 62 - s.length).replace(/…$/, '').replace(/[\s:–-]+$/, '') + s;
}
function navrhPopisu(r, vypis) {
  const z = (r.titulek || '').replace(/\s*[-–|]\s*MODECK\s*$/i, '').trim();
  if (!z) return null;
  if (vypis || r.typ === 'collection') return zkrat(`${z} – modulární systém Modeck na tvůj stůl: lišta po celé hraně desky a doplňky, které zasuneš, kam chceš. Navrženo v Dánsku, vyrobeno v Česku.`, 160);
  let zak = r.perex && r.perex.length > 60 ? r.perex : r.popis && r.popis.length > 20 ? `${z}: ${r.popis.replace(/\.?$/, '.')}` : '';
  if (!zak) return null;
  if (zak.length < 110) zak = zak.replace(/[\s.]*$/, '.') + ' Bez vrtání a šroubování, vyrobeno v České republice.';
  return zkrat(zak, 155);
}
/* Slova z názvů souborů bez diakritiky → česky (popisky fotek Modecku). */
const CESKY = { predni: 'přední', bocni: 'boční', zadni: 'zadní', spodni: 'spodní', horni: 'horní', sikmy: 'šikmý', sikmo: 'šikmo', pohled: 'pohled', detail: 'detail',
  liste: 'liště', lista: 'lišta', listy: 'lišty', stolu: 'stolu', stul: 'stůl', stole: 'stole', deska: 'deska', desce: 'desce', dub: 'dub', dubova: 'dubová', dubove: 'dubové', cerna: 'černá', cerne: 'černé',
  drzak: 'držák', drzaku: 'držáku', policka: 'polička', policce: 'poličce', mobil: 'mobil', mobilem: 'mobilem', tablet: 'tablet', tabletem: 'tabletem', notebook: 'notebook', notebookem: 'notebookem',
  sluchatka: 'sluchátka', sluchatky: 'sluchátky', loupedeck: 'Loupedeck', monitor: 'monitor', monitorem: 'monitorem', s: 's', se: 'se', v: 'v', na: 'na', pracovni: 'pracovní', pracovnim: 'pracovním', pracovniho: 'pracovního', pracovnich: 'pracovních', kancelar: 'kancelář', kancelari: 'kanceláři',
  magnet: 'magnet', magnetem: 'magnetem', magsafe: 'MagSafe', modularni: 'modulární', system: 'systém', a: 'a', bez: 'bez', s_: 's' };
const bezDia = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function navrhAlt(src, r, d, vypis) {
  let f = decodeURIComponent((src.split('?')[0].split('/').pop() || '')).replace(/\.[a-z0-9]+$/i, '').replace(/_[a-f0-9]{6,}$/i, '').replace(/[-_.]+/g, ' ')
    .replace(/\b(\d+x\d+|scaled|rotated|e\d{6,}|kopie|copy|nahled|náhled|banner|web|final|modeck|shopify|files|img|dsc|image|photo|screenshot|snimek|whatsapp|\d{1,4})\b/gi, ' ').replace(/\s+/g, ' ').trim();
  /* základ = název stránky/produktu (titulek bez „| MODECK“; H1 jen když chybí, u e-shopu bývá H1 logo) */
  let zaklad = (r.titulek || d.h1?.[0] || '').replace(/\s*[-–|]\s*MODECK\s*$/i, '').trim();
  if (!zaklad || GENERICKE.test(zaklad) || /^modeck$/i.test(zaklad)) zaklad = 'Modeck – modulární systém na stůl';
  /* slova ze souboru, která už jsou v základu, vynechat; zbytek počeštit */
  const vZakladu = new Set(bezDia(zaklad).split(/[^a-z0-9]+/).filter(Boolean));
  const vse = f.split(' ').filter(Boolean);
  /* slovo těsně před „pohled/detail“ zůstává (boční pohled), i když je v názvu produktu */
  const slova = vse.filter((w, i) => !vZakladu.has(bezDia(w)) || /^(pohled|detail)$/i.test(vse[i + 1] || ''));
  const malo = !slova.some((w) => w.length > 2) || /^[a-f0-9]{8,}$/i.test(f);
  const cz = slova.map((w) => CESKY[bezDia(w)] ?? w).join(' ').replace(/\s+/g, ' ').trim();
  if (vypis) return malo ? '' : zkrat(cz.charAt(0).toUpperCase() + cz.slice(1), 110);
  if (malo || /^(pohled|detail|fotka)$/i.test(cz)) return zkrat(zaklad, 110);
  /* „a Loupedeck přední pohled“ → „… na tablet a Loupedeck – přední pohled“ */
  const m = cz.match(/^((?:a|s|se)\s+\S+)\s*(.*)$/);
  return zkrat(m ? zaklad + ' ' + m[1] + (m[2] ? ' – ' + m[2] : '') : zaklad + ' – ' + cz, 110);
}
export async function navrhy(db) {
  const R = (await db.prepare('SELECT url,web,typ,jazyk,wp_id,wp_typ,titulek,popis,h1,perex,obrazky,problemy,data FROM seo_stranky WHERE v_sitemape=1 AND stav=200').all()).results;
  const out = [];
  for (const r of R) {
    const P = JSON.parse(r.problemy || '[]').map((x) => x[0]), d = { h1: JSON.parse(r.h1 || '[]') }, vypis = !!JSON.parse(r.data || '{}').vypis;
    const wp = null; /* zápis do Shopify = fáze 2 */
    if (P.some((k) => k.startsWith('titulek_'))) out.push({ url: r.url, pole: 'titulek', problem: P.find((k) => k.startsWith('titulek_')), stara: r.titulek || '', nova: navrhTitulku(r, d), wp });
    if (P.some((k) => k.startsWith('popis_'))) out.push({ url: r.url, pole: 'popis', problem: P.find((k) => k.startsWith('popis_')), stara: r.popis || '', nova: navrhPopisu(r, vypis), wp });
    if (P.includes('vyradit')) out.push({ url: r.url, pole: 'noindex', problem: 'vyradit', stara: 'index', nova: 'noindex', wp });
    if (P.includes('alt')) for (const o of JSON.parse(r.obrazky || '[]')) out.push({ url: r.url, pole: 'alt', problem: 'alt', stara: o.src, nova: navrhAlt(o.src, r, d, vypis), wp: null });
  }
  /* stejný obrázek na více stránkách = jedna oprava */
  const vid = new Set();
  return out.filter((x) => { if (x.pole !== 'alt') return true; const k = x.wp ? 'm' + x.wp.id : 's' + x.stara.split('?')[0].replace(/-\d+x\d+(?=\.\w+$)/, ''); if (vid.has(k)) return false; vid.add(k); return true; });
}

export async function prehled(env) {
  const db = env.DB; await tabulky(db);
  const [R, H, O, F, U, X] = await db.batch([
    db.prepare('SELECT url,web,typ,jazyk,prvni,kontrola,zmena,stav,ms,kb,titulek,popis,h1,skore,potencial,problemy FROM seo_stranky WHERE v_sitemape=1 ORDER BY skore IS NULL, skore, url'),
    db.prepare('SELECT * FROM seo_historie ORDER BY den DESC LIMIT 90'),
    db.prepare('SELECT kdy,kdo,url,pole,nova,vysledek FROM seo_opravy ORDER BY id DESC LIMIT 50'),
    db.prepare('SELECT COUNT(*) n FROM seo_fronta'),
    db.prepare('SELECT url,problem,info,stav,prvni,opraveno FROM seo_ukoly WHERE stav=\'otevreno\' OR opraveno > datetime(\'now\',\'-30 days\') OR opraveno > strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\',\'-30 days\')'),
    db.prepare('SELECT url,pole,hodnota,kdy FROM seo_texty')]);
  const k = await stav(db, 'kolo'), plan = await stav(db, 'plan');
  return { kolo: k, fronta: F.results[0]?.n || 0, stranky: R.results.map((r) => ({ ...r, h1: JSON.parse(r.h1 || '[]'), problemy: JSON.parse(r.problemy || '[]') })),
    historie: H.results.reverse(), opravy: O.results, index: await index(db, k?.web), weby: Object.fromEntries(await Promise.all(WEBY.map(async (W) => [host(W), await index(db, k?.web, host(W))]))), problemy: PROBLEMY, plan: plan || {}, wp: false, ukoly: U.results, texty: X.results };
}
export const ulozPlan = (db, d) => { if (typeof d.plan !== 'object' || JSON.stringify(d.plan).length > 20000) throw new Error('Neplatný plán'); return ulozStav(db, 'plan', d.plan); };
