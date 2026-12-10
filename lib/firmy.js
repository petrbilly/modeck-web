/* Návštěvy a firmy na webech Modecku (převzato z brand manuálu AMiT). Záznam o zobrazené stránce posílá na /api/n:
 *  - web.modeck.cz po souhlasu s cookies (src/mereni.js),
 *  - bio.modeck.cz bez cookies (nic neukládá do zařízení), i kliky na odkazy (akce „klik“),
 *  - modeck.cz přes vlastní pixel v Shopify (Zákaznické události) – běží v sandboxu, origin „null“, posílá w: 'modeck.cz'.
 * Dřív: web pošle po souhlasu s cookies krátký záznam
 * o zobrazené stránce na /api/n, funkce podle IP adresy zjistí, z jaké firemní sítě návštěva přišla
 * (RIPE RDAP, reverzní DNS, ASN od Cloudflare). IP adresa se neukládá: drží se jen síťový blok (/24, u IPv6 /48),
 * firma a otisk návštěvníka (HMAC s tajným klíčem z KV). Záznamy starší 13 měsíců se mažou.
 * Data v D1 `modeck` (binding DB), tabulky web_bloky, web_navstevy. Čte je brand.modeck.cz/prehled/. */

const ORIGINY = { 'https://web.modeck.cz': 'web.modeck.cz', 'https://bio.modeck.cz': 'bio.modeck.cz', 'https://modeck.cz': 'modeck.cz', 'https://www.modeck.cz': 'modeck.cz' };
export const WEBY = ['modeck.cz', 'web.modeck.cz', 'bio.modeck.cz'];
const AKCE = /^(klik|pokladna|nakup)$/;
/* Ke kterému webu záznam patří. Shopify pixel běží v iframe se sandboxem, prohlížeč pošle origin „null“. */
function kteryWeb(origin, d, env) {
  if (ORIGINY[origin]) return ORIGINY[origin];
  if (origin === 'null' && d.w === 'modeck.cz') return 'modeck.cz';
  if (env.WEB_ORIGINY && env.WEB_ORIGINY.split(',').map((x) => x.trim()).includes(origin)) return WEBY.includes(d.w) ? d.w : 'web.modeck.cz';
  return '';
}
const PLATNOST_DNI = 30;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|java\/|httpclient|axios|okhttp|facebookexternalhit|scan/i;
/* Poskytovatelé připojení: za nimi bývají domácnosti a mobily, firmu z nich nepoznáme. */
const ISP = /\b(o2|telef[oó]nica|cetin|t-?mobile|vodafone|upc|liberty global|starnet|nordic telecom|poda|gts|dial telecom|cznet|vivo connection|rio media|itself|sky ?net|ttc|telekom|telecom|telekomunikace|broadband|internet|isp|wi-?fi|mobile|mobil|cable|kabel|fiber|fibre|optic|netbox|orange|swisscom|deutsche telekom|a1 telekom|slovak telekom|magio|digi|vectra|play|plus)\b/i;
/* Datacentra a cloud: většinou roboti, VPN a proxy, ne skutečné firmy. */
const HOST = /(amazon|aws|google|microsoft|azure|ovh|hetzner|digitalocean|linode|akamai|cloudflare|oracle|contabo|wedos|forpsi|active ?24|master internet|m247|leaseweb|choopa|vultr|hosting|datacent|data center|server|cloud|vpn|proxy|apple|facebook|meta platforms|tencent|alibaba|huawei|scaleway|ionos|seznam|zscaler|fastly|packethub|datacamp|cdn77|private internet|nord|surfshark|expressvpn|mullvad|tor exit)/i;
const ISP_DOMENA = /(^|\.)(o2\.cz|o2|cetin\.cz|t-mobile\.cz|tmcz\.cz|vodafone\.cz|upc\.cz|chello|starnet\.cz|nordictelecom\.cz|poda\.cz|gts\.cz|dialtelecom\.cz|cznet\.cz|vivo\.cz|itself\.cz|sky\.cz|ttc\.cz|telekom|orange|swisscom|amazonaws\.com|googleusercontent\.com|cloudfront\.net|akamai|linode|hetzner|ovh|your-server\.de|contabo|vultr|digitalocean|azure|1e100\.net)$/i;
const OBECNY_PTR = /(static|dynamic|dyn|pool|dsl|adsl|vdsl|ftth|broadband|cust|client|dhcp|ppp|cable|mobile|gprs|lte|^ip-?\d|\d{1,3}[-.]\d{1,3}[-.]\d{1,3})/i;
const MY = /modeck/i;

const enc = new TextEncoder();
const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const txt = (x, n) => String(x ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
const ted = () => new Date().toISOString();

let tabulky = null;
export { blok };
const pripravit = (db) => tabulky ||= db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS web_bloky(blok TEXT PRIMARY KEY, typ TEXT, org TEXT, domena TEXT, sit TEXT, asn TEXT, zdroj TEXT, kdy TEXT)'),
  db.prepare('CREATE TABLE IF NOT EXISTS web_navstevy(id INTEGER PRIMARY KEY, kdy TEXT, blok TEXT, navstevnik TEXT, stranka TEXT, odkud TEXT, mesto TEXT, zeme TEXT, web TEXT, akce TEXT)'),
  db.prepare('CREATE INDEX IF NOT EXISTS web_nav_kdy ON web_navstevy(kdy)'),
  db.prepare('CREATE INDEX IF NOT EXISTS web_nav_blok ON web_navstevy(blok)'),
  db.prepare('CREATE TABLE IF NOT EXISTS web_skryte(org TEXT PRIMARY KEY, kdo TEXT, kdy TEXT)')
]).catch((e) => { tabulky = null; throw e; });

/* Síťový blok: IPv4 /24, IPv6 /48. */
function rozepsatV6(ip) {
  const [a, b = ''] = ip.split('::'), l = a ? a.split(':') : [], r = b ? b.split(':') : [];
  return [...l, ...Array(8 - l.length - r.length).fill('0'), ...r].map((x) => x.padStart(4, '0').toLowerCase());
}
const blok = (ip) => ip.includes(':') ? rozepsatV6(ip).slice(0, 3).join(':') + '::/48' : ip.split('.').slice(0, 3).join('.') + '.0/24';
const reverzni = (ip) => ip.includes(':') ? rozepsatV6(ip).join('').split('').reverse().join('.') + '.ip6.arpa' : ip.split('.').reverse().join('.') + '.in-addr.arpa';
const domena = (host) => { const c = String(host || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean); if (c.length < 2) return ''; const d = c.slice(-2).join('.'); return /^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(d) && c.length > 2 ? c.slice(-3).join('.') : d; };

async function ptr(ip) {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${reverzni(ip)}&type=PTR`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    return (j.Answer || []).find((a) => a.type === 12)?.data?.replace(/\.$/, '') || '';
  } catch { return ''; }
}
async function rdap(ip) {
  try {
    const r = await fetch('https://rdap.org/ip/' + ip, { headers: { accept: 'application/rdap+json' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return {};
    const j = await r.json(), popis = [], jmena = [], maily = [];
    for (const x of j.remarks || []) popis.push(...(x.description || []));
    const projdi = (ents) => { for (const en of ents || []) {
      const v = en.vcardArray?.[1] || [];
      const fn = v.find((p) => p[0] === 'fn')?.[3], mail = v.filter((p) => p[0] === 'email').map((p) => p[3]);
      if (fn && (en.roles || []).some((r) => r === 'registrant' || r === 'administrative')) jmena.push(String(fn));
      maily.push(...mail.map(String));
      projdi(en.entities);
    } };
    projdi(j.entities);
    return { sit: txt(j.name, 80), popis: popis.map((x) => txt(x, 120)).filter(Boolean), jmena, maily };
  } catch { return {}; }
}
const firemni = (n) => n && n.length > 2 && !ISP.test(n) && !HOST.test(n) && !/^(ORG|ORGANISATION|ROLE)-|^[A-Z0-9-]+$|address|static|dynamic|pool|customer|zakazni|assigned|allocated|subnet|block|range|infrastructure|network/i.test(n);

/* Z čeho poznáme firmu, od nejspolehlivějšího: popis bloku v RIPE, majitel bloku, vlastní ASN, reverzní DNS. */
export async function urci(ip, cf) {
  const [r, host] = await Promise.all([rdap(ip), ptr(ip)]);
  const asOrg = txt(cf?.asOrganization, 120), vse = [...(r.popis || []), ...(r.jmena || []), asOrg, host].join(' ');
  const ptrDom = domena(host), ptrOk = ptrDom && !ISP_DOMENA.test(ptrDom) && !OBECNY_PTR.test(host.split('.')[0]) && !HOST.test(ptrDom);
  const mailDom = (r.maily || []).map((m) => domena(m.split('@')[1])).find((d) => d && !ISP_DOMENA.test(d) && !HOST.test(d) && !/ripe|arin|apnic|lacnic|afrinic|nic\./.test(d)) || '';
  let typ = 'isp', org = '', zdroj = '';
  const kandidat = [...(r.popis || []).map((x) => [x, 'RIPE popis']), ...(r.jmena || []).map((x) => [x, 'RIPE majitel'])].find(([n]) => firemni(n));
  if (kandidat) { typ = 'firma'; org = kandidat[0]; zdroj = kandidat[1]; }
  else if (firemni(asOrg)) { typ = 'firma'; org = asOrg; zdroj = 'vlastní síť (ASN)'; }
  else if (ptrOk) { typ = 'firma'; org = ptrDom; zdroj = 'reverzní DNS'; }
  else if (HOST.test(vse)) typ = 'hosting';
  const dom = ptrOk ? ptrDom : (typ === 'firma' ? mailDom : '');
  if (MY.test(org) || /modeck\.cz$/.test(dom)) typ = 'my';
  return { typ, org: txt(org, 120), domena: dom, sit: r.sit || '', asn: txt((cf?.asn || '') + ' ' + asOrg, 140), zdroj };
}

let klic = null;
async function otisk(env, ip, ua) {
  klic ||= await env.KV.get('z:klic');
  if (!klic) { klic = b64(crypto.getRandomValues(new Uint8Array(32))); await env.KV.put('z:klic', klic); }
  const k = await crypto.subtle.importKey('raw', enc.encode(klic), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode('navstevnik:' + ip + ':' + ua)))).slice(0, 22);
}

async function zapis(env, ip, ua, cf, d, web) {
  const db = env.DB; await pripravit(db);
  const b = blok(ip);
  const z = await db.prepare('SELECT kdy FROM web_bloky WHERE blok=?').bind(b).first();
  if (!z || Date.now() - Date.parse(z.kdy) > PLATNOST_DNI * 864e5) {
    const u = await urci(ip, cf);
    await db.prepare('INSERT INTO web_bloky(blok,typ,org,domena,sit,asn,zdroj,kdy) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(blok) DO UPDATE SET typ=excluded.typ,org=excluded.org,domena=excluded.domena,sit=excluded.sit,asn=excluded.asn,zdroj=excluded.zdroj,kdy=excluded.kdy')
      .bind(b, u.typ, u.org, u.domena, u.sit, u.asn, u.zdroj, ted()).run();
  }
  const akce = AKCE.test(d.a || '') ? d.a : '';
  await db.prepare('INSERT INTO web_navstevy(kdy,blok,navstevnik,stranka,odkud,mesto,zeme,web,akce) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(ted(), b, await otisk(env, ip, ua), txt(d.s, 200) || '/', txt(d.r, 100), txt(cf?.city, 60), txt(cf?.country, 2), web, akce).run();
  if (Math.random() < 0.005) await db.prepare("DELETE FROM web_navstevy WHERE kdy < datetime('now','-13 months')").run();
}

export async function sber(req, env, ctx) {
  const ok = new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  const origin = req.headers.get('origin') || '';
  if (req.method !== 'POST' || !env.DB) return ok;
  const ip = req.headers.get('cf-connecting-ip') || '', ua = req.headers.get('user-agent') || '';
  if (!ip || BOT.test(ua) || !ua) return ok;
  if (env.LIMIT && !(await env.LIMIT.limit({ key: 'n:' + ip })).success) return ok;
  let d; try { const t = await req.text(); if (t.length > 1000) return ok; d = JSON.parse(t) || {}; } catch { return ok; }
  const web = kteryWeb(origin, d, env);
  if (!web) return ok;
  const prace = zapis(env, ip, ua, req.cf, d, web).catch((e) => console.log('firmy-web', e.message));
  if (ctx?.waitUntil) ctx.waitUntil(prace); else await prace;
  return ok;
}

