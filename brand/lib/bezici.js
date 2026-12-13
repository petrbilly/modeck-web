/* Běžící kampaně pro widget statistik: co je právě zapnuté na Metě a v Google Ads.
 * Meta: kampaně s effective_status ACTIVE (Marketing API, token z Publikace), denní rozpočet z kampaně nebo součet aktivních sad.
 * Google: kampaně se stavem ENABLED (Google Ads API, lib/googleads.js), denní rozpočet z campaign_budget.
 * Ke každé útrata dnes a za posledních N dní (do včerejška), kliky, zobrazení, nákupy/konverze.
 * K tomu útrata každé kampaně po dnech (graf v Přehledu) a jednotlivé běžící reklamy s náhledem (Přehled → Reklamy, které běží).
 * Výsledek se drží 10 minut v KV (bezi:<dni>). Chyba jedné sítě nezastaví druhou. */
import { graph, metaUcet } from './pub/ucty.js';
import { adsPripraveno, hledej } from './googleads.js';
import { tokenOAuth } from './ga.js';

const datum = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const NAKUP = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'];
const akce = (a) => { for (const t of NAKUP) { const x = (a || []).find((y) => y.action_type === t); if (x) return +x.value; } return 0; };
const CIL = { OUTCOME_TRAFFIC: 'návštěvnost', OUTCOME_SALES: 'prodej', OUTCOME_AWARENESS: 'povědomí', OUTCOME_ENGAGEMENT: 'interakce', OUTCOME_LEADS: 'kontakty', LINK_CLICKS: 'návštěvnost', CONVERSIONS: 'prodej' };
const TYP = { SEARCH: 'vyhledávání', PERFORMANCE_MAX: 'Performance Max', DEMAND_GEN: 'Demand Gen', SHOPPING: 'Shopping', DISPLAY: 'obsahová síť', VIDEO: 'video' };

async function meta(env, dni) {
  const m = await metaUcet(env), tok = m?.uzivatel?.token, act = env.META_AD_ACCOUNT || m?.reklamy?.ucet;
  if (!tok || !act) return { nastavit: true };
  const r = await graph(`/${act}/campaigns`, { token: tok, param: {
    fields: `name,objective,effective_status,daily_budget,lifetime_budget,adsets.limit(50){effective_status,daily_budget},insights.time_range({"since":"${datum(dni)}","until":"${datum(1)}"}){spend,impressions,inline_link_clicks,actions}`,
    effective_status: ['ACTIVE'], limit: 50 } });
  const k = r.data || [];
  const dnes = k.length ? await graph(`/${act}/insights`, { token: tok, param: { fields: 'campaign_id,spend,inline_link_clicks', level: 'campaign', date_preset: 'today', limit: 100 } }).catch(() => ({ data: [] })) : { data: [] };
  const D = Object.fromEntries((dnes.data || []).map((x) => [x.campaign_id, x]));
  const ads = k.length ? await graph(`/${act}/ads`, { token: tok, param: {
    fields: `name,campaign_id,creative.thumbnail_width(600).thumbnail_height(600){thumbnail_url,image_url,object_type,video_id,title,body},insights.time_range({"since":"${datum(dni)}","until":"${datum(1)}"}){spend,impressions,inline_link_clicks,actions}`,
    effective_status: ['ACTIVE'], limit: 50 } }).catch(() => ({ data: [] })) : { data: [] };
  const kn = Object.fromEntries(k.map((c) => [c.id, c.name]));
  const pd = k.length ? await graph(`/${act}/insights`, { token: tok, param: { fields: 'campaign_id,spend', level: 'campaign', time_increment: 1,
    time_range: { since: datum(dni), until: datum(0) }, filtering: [{ field: 'campaign.id', operator: 'IN', value: k.map((c) => c.id) }], limit: 500 } }).catch(() => ({ data: [] })) : { data: [] };
  const DNY = {}; for (const x of pd.data || []) (DNY[x.campaign_id] || (DNY[x.campaign_id] = {}))[x.date_start] = +x.spend || 0;
  const reklamy = (ads.data || []).map((x) => { const c = x.creative || {}, i = x.insights?.data?.[0] || {};
    return { sit: 'Meta', id: x.id, nazev: x.name, kampan: kn[x.campaign_id] || '', druh: c.video_id || c.object_type === 'VIDEO' ? 'video' : 'obrazek',
      nahled: c.image_url || c.thumbnail_url || '', text: c.title || c.body || '',
      ted: { utrata: +i.spend || 0, zobrazeni: +i.impressions || 0, kliky: +i.inline_link_clicks || 0, nakupy: akce(i.actions) },
      odkaz: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${String(act).replace('act_', '')}&selected_ad_ids=${x.id}` }; });
  return { reklamy, kampane: k.map((c) => {
    const i = c.insights?.data?.[0] || {}, sady = (c.adsets?.data || []).filter((s) => s.effective_status === 'ACTIVE');
    const rozp = c.daily_budget ? +c.daily_budget / 100 : sady.reduce((a, s) => a + (+s.daily_budget || 0) / 100, 0);
    return { sit: 'Meta', id: c.id, nazev: c.name, typ: CIL[c.objective] || '', rozpocetDen: rozp || null,
      dnes: { utrata: +(D[c.id]?.spend) || 0, kliky: +(D[c.id]?.inline_link_clicks) || 0 },
      dny: DNY[c.id] || {},
      ted: { utrata: +i.spend || 0, zobrazeni: +i.impressions || 0, kliky: +i.inline_link_clicks || 0, nakupy: akce(i.actions) } };
  }) };
}

async function google(env, dni) {
  const p = await adsPripraveno(env);
  if (!p || !p.povoleno) return { nastavit: true };
  const tok = await tokenOAuth(env, p.rt);
  const zakl = "FROM campaign WHERE campaign.status = 'ENABLED'";
  const [seznam, obd, dnes] = await Promise.all([
    hledej(env, tok, p.id, `SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.serving_status, campaign_budget.amount_micros ${zakl}`),
    hledej(env, tok, p.id, `SELECT campaign.id, segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions ${zakl} AND segments.date BETWEEN '${datum(dni)}' AND '${datum(1)}'`),
    hledej(env, tok, p.id, `SELECT campaign.id, metrics.cost_micros, metrics.clicks ${zakl} AND segments.date DURING TODAY`)
  ]);
  const soucet = (rows) => { const o = {}; for (const x of rows) { const id = x.campaign.id, m = x.metrics || {}, a = o[id] || (o[id] = { utrata: 0, kliky: 0, zobrazeni: 0, nakupy: 0 }); a.utrata += (+m.costMicros || 0) / 1e6; a.kliky += +m.clicks || 0; a.zobrazeni += +m.impressions || 0; a.nakupy += +m.conversions || 0; } return o; };
  const O = soucet(obd), T = soucet(dnes), nula = { utrata: 0, kliky: 0, zobrazeni: 0, nakupy: 0 };
  const DNY = {}, dnesD = datum(0);
  for (const x of obd) { const m = DNY[x.campaign.id] || (DNY[x.campaign.id] = {}); m[x.segments.date] = (m[x.segments.date] || 0) + (+x.metrics?.costMicros || 0) / 1e6; }
  for (const [id, v] of Object.entries(T)) if (v.utrata) (DNY[id] || (DNY[id] = {}))[dnesD] = v.utrata;
  const reklamy = await googleReklamy(env, tok, p.id, dni).catch(() => []);
  return { reklamy, kampane: seznam.filter((x) => x.campaign.servingStatus !== 'ENDED').map((x) => ({
    sit: 'Google', id: x.campaign.id, nazev: x.campaign.name, typ: TYP[x.campaign.advertisingChannelType] || '',
    rozpocetDen: x.campaignBudget?.amountMicros ? +x.campaignBudget.amountMicros / 1e6 : null,
    dnes: { utrata: T[x.campaign.id]?.utrata || 0, kliky: T[x.campaign.id]?.kliky || 0 }, dny: DNY[x.campaign.id] || {}, ted: O[x.campaign.id] || nula })) };
}

/* Google: jednotlivé reklamy s náhledem. Performance Max = skupina podkladů (první fotka), Demand Gen a obsahová síť = první
 * obrázek reklamy, Vyhledávání = první nadpis a popis, Shopping = jen štítek (fotky produktů jsou v Merchant Center). */
async function googleReklamy(env, tok, id, dni) {
  const obd = `segments.date BETWEEN '${datum(dni)}' AND '${datum(1)}'`, ok = "campaign.status = 'ENABLED'";
  const met = (m = {}) => ({ utrata: (+m.costMicros || 0) / 1e6, zobrazeni: +m.impressions || 0, kliky: +m.clicks || 0, nakupy: +m.conversions || 0 });
  const odkaz = (c) => `https://ads.google.com/aw/ads?campaignId=${c}&__e=${id}`;
  const [ads, adsM, ag, agM] = await Promise.all([
    hledej(env, tok, id, `SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.demand_gen_multi_asset_ad.marketing_images, ad_group_ad.ad.demand_gen_multi_asset_ad.square_marketing_images, ad_group_ad.ad.demand_gen_multi_asset_ad.headlines, ad_group_ad.ad.responsive_display_ad.marketing_images, ad_group_ad.ad.responsive_display_ad.headlines FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND ${ok}`),
    hledej(env, tok, id, `SELECT ad_group_ad.ad.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ${ok} AND ${obd}`).catch(() => []),
    hledej(env, tok, id, `SELECT campaign.id, campaign.name, asset_group.id, asset_group.name, asset.image_asset.full_size.url, asset_group_asset.field_type FROM asset_group_asset WHERE asset_group.status = 'ENABLED' AND asset_group_asset.status = 'ENABLED' AND asset_group_asset.field_type IN ('MARKETING_IMAGE', 'SQUARE_MARKETING_IMAGE', 'PORTRAIT_MARKETING_IMAGE') AND ${ok}`).catch(() => []),
    hledej(env, tok, id, `SELECT asset_group.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM asset_group WHERE asset_group.status = 'ENABLED' AND ${ok} AND ${obd}`).catch(() => [])
  ]);
  const secti = (rows, klic) => { const o = {}; for (const x of rows) { const k = klic(x), v = met(x.metrics), a = o[k] || (o[k] = { utrata: 0, zobrazeni: 0, kliky: 0, nakupy: 0 }); for (const n in v) a[n] += v[n]; } return o; };
  const MA = secti(adsM, (x) => x.adGroupAd.ad.id), MG = secti(agM, (x) => x.assetGroup.id), nula = { utrata: 0, zobrazeni: 0, kliky: 0, nakupy: 0 };
  /* Obrázky reklam (Demand Gen, obsahová síť) jsou odkazy na podklady – dohledáme jejich adresy. */
  const prvni = (a) => (a || []).map((x) => x.asset).filter(Boolean)[0];
  const potreba = [...new Set(ads.map((x) => { const d = x.adGroupAd.ad; return prvni(d.demandGenMultiAssetAd?.marketingImages) || prvni(d.demandGenMultiAssetAd?.squareMarketingImages) || prvni(d.responsiveDisplayAd?.marketingImages); }).filter(Boolean))].slice(0, 50);
  const url = {};
  if (potreba.length) for (const x of await hledej(env, tok, id, `SELECT asset.resource_name, asset.image_asset.full_size.url FROM asset WHERE asset.resource_name IN (${potreba.map((r) => "'" + r + "'").join(',')})`).catch(() => [])) url[x.asset.resourceName] = x.asset.imageAsset?.fullSize?.url;
  const out = [];
  for (const x of ads) {
    const d = x.adGroupAd.ad, c = x.campaign, typ = d.type;
    if (c.advertisingChannelType === 'PERFORMANCE_MAX') continue;
    const dg = d.demandGenMultiAssetAd, rd = d.responsiveDisplayAd, rsa = d.responsiveSearchAd;
    const obr = url[prvni(dg?.marketingImages) || prvni(dg?.squareMarketingImages) || prvni(rd?.marketingImages)] || '';
    const text = rsa ? [rsa.headlines?.[0]?.text, rsa.descriptions?.[0]?.text].filter(Boolean).join(' – ') : (dg?.headlines?.[0]?.text || rd?.headlines?.[0]?.text || d.name || '');
    out.push({ sit: 'Google', id: d.id, nazev: d.name || (typ === 'SHOPPING_PRODUCT_AD' ? 'Produkty z Merchant Center' : c.name), kampan: c.name,
      druh: obr ? 'obrazek' : typ === 'SHOPPING_PRODUCT_AD' ? 'shopping' : 'text', nahled: obr, text, ted: MA[d.id] || nula, odkaz: odkaz(c.id) });
  }
  const skup = {};
  for (const x of ag) { const g = x.assetGroup, s = skup[g.id] || (skup[g.id] = { sit: 'Google', id: g.id, nazev: g.name, kampan: x.campaign.name, druh: 'obrazek', nahled: '', fotek: 0, text: 'Performance Max', ted: MG[g.id] || nula, odkaz: odkaz(x.campaign.id) }); s.fotek++; if (!s.nahled || x.assetGroupAsset.fieldType === 'SQUARE_MARKETING_IMAGE') s.nahled = x.asset.imageAsset?.fullSize?.url || s.nahled; }
  return out.concat(Object.values(skup));
}

export async function bezici(env, dni) {
  if (![7, 28, 90].includes(dni)) throw new Error('Neplatné období');
  const klic = 'bezi:' + dni, c = await env.KV.get(klic, 'json');
  if (c) return c;
  const [m, g] = await Promise.allSettled([meta(env, dni), google(env, dni)]);
  const chyby = [], kampane = [], reklamy = [];
  for (const [n, x] of [['Meta', m], ['Google Ads', g]]) {
    if (x.status === 'rejected') chyby.push(n + ': ' + String(x.reason?.message || x.reason).slice(0, 160));
    else if (!x.value.nastavit) { kampane.push(...x.value.kampane); reklamy.push(...(x.value.reklamy || [])); }
  }
  kampane.sort((a, b) => b.dnes.utrata - a.dnes.utrata || b.ted.utrata - a.ted.utrata);
  reklamy.sort((a, b) => b.ted.utrata - a.ted.utrata || b.ted.zobrazeni - a.ted.zobrazeni);
  const o = { dni, kdy: new Date().toISOString(), kampane, reklamy, chyby };
  if (!chyby.length) await env.KV.put(klic, JSON.stringify(o), { expirationTtl: 600 }).catch(() => {});
  return o;
}
