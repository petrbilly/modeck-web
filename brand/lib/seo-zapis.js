/* SEO – zápis opravy do Shopify z „Opravy krok po kroku“ (tlačítko Nahrát do Shopify).
 * Co e-shop modeck.cz (Hydrogen) bere ze Shopify: produkt – meta popis (seo.description = metapole global.description_tag) a alt fotek;
 * článek blogu – titulek a popis (global.title_tag / description_tag); stránka O nás – totéž. Titulek produktu = název produktu → jen v kódu.
 * Každý zápis jde do seo_opravy (kdy, kdo, stará a nová hodnota) a hned po něm se stránka znovu zkontroluje. */
import { gql, shopifyScope } from './shopify.js';
import { znovu, tabulky } from './seo.js';

const ted = () => new Date().toISOString();
const soubor = (u) => decodeURIComponent(String(u || '').split('?')[0].split('/').pop() || '').toLowerCase().replace(/_(\d+x\d*|x\d+)(?=\.)/, '').replace(/\.[a-z0-9]+$/, '');

/* Co se na dané adrese dá zapsat. */
export function cil(url) {
  let x; try { x = new URL(url); } catch { return null; }
  if (x.host !== 'modeck.cz') return null;
  const c = x.pathname.split('/').filter(Boolean), h = decodeURIComponent(c[c.length - 1] || '');
  if (c[0] === 'produkty' && c.length === 2) return { typ: 'product', handle: h, pole: ['popis', 'alt'] };
  if (c[0] === 'blog' && c.length === 2) return { typ: 'article', handle: h, pole: ['titulek', 'popis'] };
  if (x.pathname === '/o-nas') return { typ: 'page', handle: 'o-nas', pole: ['titulek', 'popis'] };
  return null;
}

const MF = `metafield(namespace:"global",key:$k){value}`;
async function najdi(env, t, klic) {
  if (t.typ === 'product') {
    const d = await gql(env, `query($h:String!,$k:String!){productByIdentifier(identifier:{handle:$h}){id ${MF} media(first:60){nodes{... on MediaImage{id alt image{url}}}}}}`, { h: t.handle, k: klic });
    return d.productByIdentifier;
  }
  const q = t.typ === 'article' ? 'articles' : 'pages';
  const d = await gql(env, `query($q:String!,$k:String!){${q}(first:5,query:$q){nodes{id handle ${MF}}}}`, { q: 'handle:' + t.handle.replace(/[^\p{L}\p{N}-]+$/u, ''), k: klic });
  return d[q].nodes.find((n) => n.handle === t.handle) || d[q].nodes[0] || null;
}

export async function zapsat(env, d, kdo = 'brand manuál') {
  const db = env.DB; await tabulky(db);
  const t = cil(d.url), pole = String(d.pole || ''), hodnota = String(d.hodnota || '').replace(/\s+/g, ' ').trim();
  if (!t || !t.pole.includes(pole)) throw new Error('Tohle se do Shopify nahrát nedá, opraví se v kódu e-shopu.');
  if (hodnota.length < 3 || hodnota.length > (pole === 'popis' ? 320 : pole === 'alt' ? 512 : 120)) throw new Error('Text je moc krátký nebo dlouhý.');
  const potreba = pole === 'alt' ? 'write_files' : t.typ === 'product' ? 'write_products' : 'write_content';
  const sc = await shopifyScope(env, potreba);
  if (!sc.includes(potreba)) throw Object.assign(new Error('Shopify zatím nedovoluje zápis. Propoj Shopify znovu a odsouhlas nová oprávnění.'), { propojit: true });

  const klic = pole === 'titulek' ? 'title_tag' : 'description_tag';
  const o = await najdi(env, t, klic);
  if (!o) throw new Error('V Shopify jsem tu položku nenašel (' + t.handle + ').');
  let stara = '', vysledek = 'ok';
  try {
    if (pole === 'alt') {
      const f = soubor(d.src), m = (o.media?.nodes || []).find((n) => n?.image?.url && soubor(n.image.url) === f);
      if (!m) throw new Error('Fotku jsem u produktu v Shopify nenašel.');
      stara = m.alt || '';
      const r = await gql(env, `mutation($f:[FileUpdateInput!]!){fileUpdate(files:$f){userErrors{message}}}`, { f: [{ id: m.id, alt: hodnota }] });
      if (r.fileUpdate.userErrors.length) throw new Error(r.fileUpdate.userErrors[0].message);
    } else {
      stara = o.metafield?.value || '';
      /* e-shop přidává „| MODECK“ sám, do Shopify jde titulek bez něj */
      const v = pole === 'titulek' ? hodnota.replace(/\s*[|–-]\s*MODECK(\s*[–-].*)?$/i, '').trim() : hodnota;
      const r = await gql(env, `mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}`,
        { m: [{ ownerId: o.id, namespace: 'global', key: klic, type: 'single_line_text_field', value: v }] });
      if (r.metafieldsSet.userErrors.length) throw new Error(r.metafieldsSet.userErrors[0].message);
    }
  } catch (e) { vysledek = String(e.message).slice(0, 200); }
  await db.prepare('INSERT INTO seo_opravy(kdy,kdo,url,pole,stara,nova,vysledek) VALUES(?,?,?,?,?,?,?)').bind(ted(), kdo, d.url, pole + (pole === 'alt' ? ' ' + soubor(d.src) : ''), stara, hodnota, vysledek).run();
  if (vysledek !== 'ok') throw new Error(vysledek);
  const k = await znovu(env, d.url).catch(() => null);
  return { ok: true, stara, kontrola: k };
}
