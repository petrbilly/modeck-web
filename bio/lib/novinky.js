// Novinky pro bio.modeck.cz: poslední video z YouTube a poslední článek z blogu modeck.cz.
// Zdroje bez klíčů a bez přihlášení:
//  - YouTube RSS kanálu Modeck (Shorts poznáme podle odkazu /shorts/),
//  - Shopify Storefront API s veřejným tokenem (stejný, jaký posílá e-shop do prohlížeče).
// Výsledek se drží 10 minut v cache Cloudflare, takže YouTube ani Shopify nedostanou víc než pár dotazů za hodinu.

const KANAL = 'UClLiNNtWy9qYYbwgll69tLg';
const RSS = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + KANAL;
const SHOP = 'https://xmjjsu-hx.myshopify.com/api/2026-10/graphql.json';
const SHOP_TOKEN = '200c8872ba288896e205e1132fd0d432'; // veřejný Storefront token (je vidět v HTML modeck.cz)
const CACHE_KLIC = 'https://bio.modeck.cz/__novinky-v2';
const CACHE_S = 600;      // 10 min
const CACHE_CHYBA_S = 60; // když zdroj neodpoví, zkusit znovu za minutu

const DEN = 86400000;

// Připnuté video: neveřejné (skryté) video v RSS kanálu není, proto ho doplníme ručně.
// Zobrazí se, dokud na kanálu nevyjde novější dlouhé video. Starší verze (NAHRAZUJE) se v seznamu vymění za něj.
// 17. 12. 2026: „Jak vznikl Modeck“ v17 (https://youtu.be/-q7zrqKKumE) místo v13 (Bx3e6HMugDA).
const PRIPNUTE = { id: '-q7zrqKKumE', nazev: 'Jak vznikl Modeck', datum: '2026-12-16T12:00:00+00:00', short: false };
const NAHRAZUJE = ['Bx3e6HMugDA'];
export const NOVE_DNI = 14;     // kolik dní se video počítá do kolečka u ikony YouTube
export const CERSTVE_DNI = 30;  // kolik dní svítí štítek „Nové video“ / „Nový článek“

const odEnt = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function videa() {
  const r = await fetch(RSS, { signal: AbortSignal.timeout(4000), cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('YouTube RSS ' + r.status);
  const xml = await r.text();
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = (e.match(/<yt:videoId>([^<]+)</) || [])[1];
    const odkaz = (e.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || '';
    const datum = (e.match(/<published>([^<]+)</) || [])[1];
    const nazev = odEnt((e.match(/<title>([^<]*)</) || [])[1] || '');
    if (!id || !datum) continue;
    out.push({ id, nazev, datum, short: odkaz.includes('/shorts/') || /#shorts/i.test(nazev) });
  }
  out.sort((a, b) => b.datum.localeCompare(a.datum));
  return out;
}

async function clanek() {
  const r = await fetch(SHOP, {
    method: 'POST',
    signal: AbortSignal.timeout(4000),
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': SHOP_TOKEN },
    body: JSON.stringify({ query: '{articles(first:1,sortKey:PUBLISHED_AT,reverse:true){nodes{title handle publishedAt image{url}}}}' }),
  });
  if (!r.ok) throw new Error('Shopify ' + r.status);
  const a = (await r.json())?.data?.articles?.nodes?.[0];
  if (!a) return null;
  return { handle: a.handle, nazev: a.title, datum: a.publishedAt, obrazek: a.image?.url || '' };
}

// Krátký název pro malé místo: část před dvojtečkou / svislítkem / pomlčkou, bez emoji.
export function kratce(s, max) {
  let t = String(s || '').split(/\s[|–—]\s|:\s/)[0];
  t = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim();
  if (max && t.length > max) t = t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return t;
}

// Vrátí { videa:[…], video:{…}|null, clanek:{…}|null, chyby:[…] }. Nikdy nevyhodí chybu.
export async function nactiNovinky(ctx) {
  const cache = caches.default;
  const hit = await cache.match(CACHE_KLIC);
  if (hit) return hit.json();

  const [v, c] = await Promise.allSettled([videa(), clanek()]);
  const chyby = [v, c].filter((x) => x.status === 'rejected').map((x) => String(x.reason?.message || x.reason));
  let vsechna = (v.status === 'fulfilled' ? v.value : []).filter((x) => x.id !== PRIPNUTE.id && !NAHRAZUJE.includes(x.id));
  vsechna.push(PRIPNUTE);
  vsechna.sort((a, b) => b.datum.localeCompare(a.datum));
  const data = {
    nacteno: new Date().toISOString(),
    videa: vsechna.slice(0, 15).map(({ id, datum, short }) => ({ id, datum, short })),
    video: vsechna.find((x) => !x.short) || null,
    clanek: c.status === 'fulfilled' ? c.value : null,
    chyby,
  };
  const res = new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + (chyby.length ? CACHE_CHYBA_S : CACHE_S) },
  });
  const ulozit = cache.put(CACHE_KLIC, res.clone()).catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(ulozit); else await ulozit;
  return data;
}

export const stariDni = (iso) => (Date.now() - Date.parse(iso)) / DEN;
