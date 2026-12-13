/* Propagovat → Google Ads: pozastavená kampaň z textů a fotek brand manuálu (Google Ads API v26, účet GADS_ZAKAZNIK).
 *
 * Typy kampaní (YouTube zatím vynecháváme):
 *  - search     Vyhledávání: responzivní textová reklama + klíčová slova (frázová shoda), Maximalizace kliků
 *  - pmax       Performance Max: skupina podkladů z fotek (1,91:1, 1:1, 4:5), logo a název firmy (zásady značky), Maximalizace konverzí
 *  - demandgen  Demand Gen z fotek: reklama s více podklady v Discover, Gmailu a Display (bez YouTube), Maximalizace kliků
 * Vždy: Česko (geoTargetConstants/2203), čeština (languageConstants/1021), prohlášení „neobsahuje politickou reklamu EU“.
 * KAMPAŇ SE ZAKLÁDÁ POZASTAVENÁ (PAUSED), skupiny a reklamy uvnitř aktivní, aby po zapnutí kampaně hned běžely.
 * Vše jde jedním požadavkem googleAds:mutate s dočasnými ID, takže se založí celé, nebo nic
 * (u PMax se předem zvlášť zakládají jen texty nadpisů a popisů, jak to Google vyžaduje).
 *
 *  moznosti(env)        – účet, fotky, kampaně bez prohlášení o politické reklamě EU (ty blokují zakládání)
 *  prohlasit(env)       – doplní u starých kampaní „neobsahuje politickou reklamu EU“ (jen na Petrův klik)
 *  zalozit(env, d, org) – založí kampaň podle d.typ */
import { adsPripraveno, hledej, VERZE } from './googleads.js';
import { tokenOAuth } from './ga.js';

const CZ = 'geoTargetConstants/2203', CESTINA = 'languageConstants/1021', NEPOLIT = 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING';
const FIRMA = 'Modeck', ESHOP = 'https://www.modeck.cz';

async function pripojeni(env) {
  const p = await adsPripraveno(env);
  if (!p) throw new Error('Google Ads není nastavené (Přehled → propojit Google účet).');
  if (!p.povoleno) throw new Error('Google účet je propojený bez oprávnění Google Ads. V Přehledu dej „propojit Google účet znovu“ a povol i Google Ads.');
  return { id: p.id, tok: await tokenOAuth(env, p.rt) };
}

async function mutate(env, { id, tok }, ops) {
  const r = await fetch(`https://googleads.googleapis.com/${VERZE}/customers/${id}/googleAds:mutate`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json', ...(env.GADS_LOGIN ? { 'login-customer-id': String(env.GADS_LOGIN).replace(/\D/g, '') } : {}) },
    body: JSON.stringify({ mutateOperations: ops }),
    signal: AbortSignal.timeout(60000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = d.error || {};
    const det = (e.details || []).flatMap((x) => x.errors || []).map((x) => {
      const kod = Object.values(x.errorCode || {})[0] || '';
      const kde = (x.location?.fieldPathElements || []).map((f) => f.fieldName + (f.index != null ? `[${f.index}]` : '')).join('.');
      const min = x.details?.budgetPerDayMinimumErrorDetails;
      const pol = [...(x.details?.policyFindingDetails?.policyTopicEntries || []).map((t) => t.topic + (t.type ? ' (' + t.type + ')' : '')),
        ...(x.details?.policyViolationDetails ? [x.details.policyViolationDetails.externalPolicyName || x.details.policyViolationDetails.externalPolicyDescription] : [])].filter(Boolean);
      const txt = x.trigger?.stringValue ? ' – text „' + x.trigger.stringValue + '“' : '';
      if (pol.length) return `Google zamítl reklamu kvůli pravidlu: ${pol.join(', ')}${txt}${kde ? ' (' + kde + ')' : ''}`;
      if (kod === 'BUDGET_BELOW_PER_DAY_MINIMUM') return `Google pro tento typ kampaně chce vyšší denní rozpočet${min?.budgetPerDayMinimumMicros ? ': aspoň ' + Math.ceil(+min.budgetPerDayMinimumMicros / 1e6) + ' ' + (min.currencyCode || 'Kč') : ''}.`;
      return `${kod}${x.message ? ': ' + x.message : ''}${kde ? ' (' + kde + ')' : ''}`;
    });
    throw new Error('Google Ads: ' + (det.slice(0, 3).join('; ') || e.message || r.status).toString().slice(0, 600));
  }
  return d.mutateOperationResponses || [];
}

/* ---------- kontrola vstupů ---------- */
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim();
function texty(a, { min, max, delka, co }) {
  const v = [...new Set((Array.isArray(a) ? a : String(a || '').split('\n')).map(txt).filter(Boolean))];
  if (v.length < min) throw new Error(`${co}: potřeba aspoň ${min}.`);
  if (v.length > max) throw new Error(`${co}: nejvýš ${max}.`);
  const dl = v.find((x) => x.length > delka);
  if (dl) throw new Error(`${co}: „${dl}“ má ${dl.length} znaků, limit je ${delka}.`);
  return v;
}
function rozpocet(d) {
  const kc = Math.round(+d.rozpocet);
  if (!(kc >= 50 && kc <= 5000)) throw new Error('Denní rozpočet musí být 50–5 000 Kč.');
  return kc * 1e6;
}
function odkaz(u) {
  let x; try { x = new URL(String(u || '').trim() || ESHOP); } catch { throw new Error('Neplatný odkaz.'); }
  if (!/(^|\.)modeck\.cz$/.test(x.hostname) || x.protocol !== 'https:') throw new Error('Odkaz musí vést na https://…modeck.cz.');
  return x.href;
}
const nazev = (d, typ) => txt(d.nazev).slice(0, 200) || `Modeck | ${typ} | ${new Date().toISOString().slice(0, 10)}`;

/* ---------- fotky z brand manuálu (výřezy z src/google_obrazky.py) ---------- */
async function seznamFotek(env, origin) {
  const r = await env.ASSETS.fetch(new URL('/assets/google/seznam.json', origin));
  return r.ok ? r.json() : [];
}
async function obrazek(env, origin, cesta) {
  const r = await env.ASSETS.fetch(new URL(cesta, origin));
  if (!r.ok) throw new Error('Chybí obrázek ' + cesta);
  const b = new Uint8Array(await r.arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function fotky(env, origin, vybrane) {
  const sez = await seznamFotek(env, origin), ok = new Set(sez.map((x) => x.id));
  const ids = [...new Set((vybrane || []).map(String))].filter((x) => ok.has(x)).slice(0, 5);
  if (!ids.length) throw new Error('Vyber aspoň jednu fotku.');
  return ids;
}

/* ---------- možnosti a prohlášení EU ---------- */
export async function moznosti(env, origin) {
  const c = await pripojeni(env);
  const [info, bez] = await Promise.all([
    hledej(env, c.tok, c.id, 'SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1'),
    hledej(env, c.tok, c.id, "SELECT campaign.id, campaign.name FROM campaign WHERE campaign.missing_eu_political_advertising_declaration = TRUE AND campaign.status != 'REMOVED'").catch(() => [])
  ]);
  const cu = info[0]?.customer || {};
  return {
    ucet: { id: c.id, nazev: cu.descriptiveName || '', mena: cu.currencyCode || 'CZK' },
    fotky: await seznamFotek(env, origin),
    bezProhlaseni: bez.map((x) => ({ id: x.campaign.id, nazev: x.campaign.name }))
  };
}

export async function prohlasit(env) {
  const c = await pripojeni(env);
  const bez = await hledej(env, c.tok, c.id, "SELECT campaign.resource_name FROM campaign WHERE campaign.missing_eu_political_advertising_declaration = TRUE AND campaign.status != 'REMOVED'");
  if (!bez.length) return { hotovo: 0 };
  await mutate(env, c, bez.map((x) => ({ campaignOperation: { update: { resourceName: x.campaign.resourceName, containsEuPoliticalAdvertising: NEPOLIT }, updateMask: 'containsEuPoliticalAdvertising' } })));
  return { hotovo: bez.length };
}

/* ---------- společné části ---------- */
const rn = (id, typ, n) => `customers/${id}/${typ}/${n}`;
function zaklad(c, d, typ, kanal, bidding) {
  const B = rn(c.id, 'campaignBudgets', -1), C = rn(c.id, 'campaigns', -2);
  return {
    B, C, ops: [
      { campaignBudgetOperation: { create: { resourceName: B, name: nazev(d, typ) + ' – rozpočet ' + Date.now().toString(36), amountMicros: String(rozpocet(d)), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
      { campaignOperation: { create: { resourceName: C, name: nazev(d, typ), status: 'PAUSED', advertisingChannelType: kanal, campaignBudget: B, containsEuPoliticalAdvertising: NEPOLIT, ...bidding } } }
    ]
  };
}
const kriteriaKampane = (C) => [
  { campaignCriterionOperation: { create: { campaign: C, location: { geoTargetConstant: CZ } } } },
  { campaignCriterionOperation: { create: { campaign: C, language: { languageConstant: CESTINA } } } }
];
const vysledek = (c, odp, typ) => {
  const kamp = odp.map((x) => x.campaignResult?.resourceName).find(Boolean) || '';
  const idk = kamp.split('/').pop();
  return { typ, kampan: idk, odkaz: `https://ads.google.com/aw/campaigns?campaignId=${idk}&__e=${c.id}`, pozastaveno: true };
};

/* ---------- Vyhledávání ---------- */
async function search(env, c, d) {
  const nadpisy = texty(d.nadpisy, { min: 3, max: 15, delka: 30, co: 'Nadpisy' });
  const popisy = texty(d.popisy, { min: 2, max: 4, delka: 90, co: 'Popisy' });
  const slova = texty(d.slova, { min: 1, max: 30, delka: 80, co: 'Klíčová slova' }).map((s) => s.replace(/["\[\]+]/g, '').toLowerCase());
  const cesta = [txt(d.cesta1).slice(0, 15), txt(d.cesta2).slice(0, 15)];
  const { C, ops } = zaklad(c, d, 'Vyhledávání', 'SEARCH', {
    targetSpend: {},
    networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false }
  });
  const G = rn(c.id, 'adGroups', -3);
  ops.push(...kriteriaKampane(C),
    { adGroupOperation: { create: { resourceName: G, name: 'Modeck – ' + slova[0], campaign: C, status: 'ENABLED', type: 'SEARCH_STANDARD' } } },
    ...slova.map((s) => ({ adGroupCriterionOperation: { create: { adGroup: G, status: 'ENABLED', keyword: { text: s, matchType: 'PHRASE' } } } })),
    { adGroupAdOperation: { create: { adGroup: G, status: 'ENABLED', ad: { finalUrls: [odkaz(d.odkaz)], responsiveSearchAd: { headlines: nadpisy.map((text) => ({ text })), descriptions: popisy.map((text) => ({ text })), ...(cesta[0] ? { path1: cesta[0] } : {}), ...(cesta[0] && cesta[1] ? { path2: cesta[1] } : {}) } } } } });
  return vysledek(c, await mutate(env, c, ops), 'search');
}

/* ---------- obrázkové podklady (PMax, Demand Gen) ---------- */
async function obrazkoveAssety(env, origin, c, ids, start) {
  let n = start; const ops = [], A = { l: [], s: [], p: [], logo: '' };
  const pridej = async (cesta, jmeno) => {
    const R = rn(c.id, 'assets', n--);
    ops.push({ assetOperation: { create: { resourceName: R, name: jmeno + ' ' + Date.now().toString(36), type: 'IMAGE', imageAsset: { data: await obrazek(env, origin, cesta) } } } });
    return R;
  };
  for (const f of ids) for (const k of ['l', 's', 'p']) A[k].push(await pridej(`/assets/google/${f}-${k}.jpg`, `Modeck ${f} ${k}`));
  A.logo = await pridej('/assets/google/logo-1x1.png', 'Modeck logo');
  return { ops, A, dalsi: n };
}

/* ---------- Performance Max ---------- */
async function pmax(env, origin, c, d) {
  const nadpisy = texty(d.nadpisy, { min: 3, max: 15, delka: 30, co: 'Nadpisy' });
  const dlouhe = texty(d.dlouheNadpisy, { min: 1, max: 5, delka: 90, co: 'Dlouhé nadpisy' });
  const popisy = texty(d.popisy, { min: 2, max: 5, delka: 90, co: 'Popisy' });
  if (!popisy.some((x) => x.length <= 60)) throw new Error('Popisy: aspoň jeden musí mít nejvýš 60 znaků.');
  const ids = await fotky(env, origin, d.fotky);
  /* Nadpisy a popisy Google chce založit předem, samostatně. */
  const textove = await mutate(env, c, [...nadpisy, ...popisy].map((text) => ({ assetOperation: { create: { textAsset: { text } } } })));
  const tr = textove.map((x) => x.assetResult.resourceName), H = tr.slice(0, nadpisy.length), D = tr.slice(nadpisy.length);
  const { C, ops } = zaklad(c, d, 'Performance Max', 'PERFORMANCE_MAX', { maximizeConversions: {}, brandGuidelinesEnabled: true });
  const AG = rn(c.id, 'assetGroups', -3);
  const img = await obrazkoveAssety(env, origin, c, ids, -10);
  let n = img.dalsi; const FN = rn(c.id, 'assets', n--);
  const dl = dlouhe.map((t) => ({ R: rn(c.id, 'assets', n--), t }));
  const link = (asset, fieldType) => ({ assetGroupAssetOperation: { create: { assetGroup: AG, asset, fieldType } } });
  ops.push(...kriteriaKampane(C),
    ...img.ops,
    { assetOperation: { create: { resourceName: FN, textAsset: { text: FIRMA } } } },
    ...dl.map((x) => ({ assetOperation: { create: { resourceName: x.R, textAsset: { text: x.t } } } })),
    { campaignAssetOperation: { create: { campaign: C, asset: FN, fieldType: 'BUSINESS_NAME' } } },
    { campaignAssetOperation: { create: { campaign: C, asset: img.A.logo, fieldType: 'LOGO' } } },
    { assetGroupOperation: { create: { resourceName: AG, name: 'Modeck – ' + ids.join(', ').slice(0, 100), campaign: C, finalUrls: [odkaz(d.odkaz)], finalMobileUrls: [odkaz(d.odkaz)], status: 'ENABLED' } } },
    ...H.map((r) => link(r, 'HEADLINE')),
    ...D.map((r) => link(r, 'DESCRIPTION')),
    ...dl.map((x) => link(x.R, 'LONG_HEADLINE')),
    ...img.A.l.map((r) => link(r, 'MARKETING_IMAGE')),
    ...img.A.s.map((r) => link(r, 'SQUARE_MARKETING_IMAGE')),
    ...img.A.p.map((r) => link(r, 'PORTRAIT_MARKETING_IMAGE')));
  return vysledek(c, await mutate(env, c, ops), 'pmax');
}

/* ---------- Demand Gen z fotek (bez YouTube) ---------- */
async function demandgen(env, origin, c, d) {
  const nadpisy = texty(d.nadpisy, { min: 1, max: 5, delka: 40, co: 'Nadpisy' });
  const popisy = texty(d.popisy, { min: 1, max: 5, delka: 90, co: 'Popisy' });
  const ids = await fotky(env, origin, d.fotky);
  const { C, ops } = zaklad(c, d, 'Demand Gen', 'DEMAND_GEN', { targetSpend: {} });
  const G = rn(c.id, 'adGroups', -3);
  const img = await obrazkoveAssety(env, origin, c, ids, -10);
  const a = (r) => ({ asset: r });
  ops.push(
    { adGroupOperation: { create: { resourceName: G, name: 'Modeck – fotky', campaign: C, status: 'ENABLED',
      demandGenAdGroupSettings: { channelControls: { selectedChannels: { gmail: true, discover: true, display: true, youtubeInFeed: false, youtubeInStream: false, youtubeShorts: false } } } } } },
    { adGroupCriterionOperation: { create: { adGroup: G, location: { geoTargetConstant: CZ } } } },
    { adGroupCriterionOperation: { create: { adGroup: G, language: { languageConstant: CESTINA } } } },
    ...img.ops,
    { adGroupAdOperation: { create: { adGroup: G, status: 'ENABLED', ad: { name: 'Modeck – fotky', finalUrls: [odkaz(d.odkaz)], demandGenMultiAssetAd: {
      marketingImages: img.A.l.map(a), squareMarketingImages: img.A.s.map(a), portraitMarketingImages: img.A.p.map(a), logoImages: [a(img.A.logo)],
      headlines: nadpisy.map((text) => ({ text })), descriptions: popisy.map((text) => ({ text })), businessName: FIRMA } } } } });
  return vysledek(c, await mutate(env, c, ops), 'demandgen');
}

export async function zalozit(env, d, origin) {
  const c = await pripojeni(env);
  if (d.typ === 'search') return search(env, c, d);
  if (d.typ === 'pmax') return pmax(env, origin, c, d);
  if (d.typ === 'demandgen') return demandgen(env, origin, c, d);
  throw new Error('Neznámý typ kampaně.');
}
