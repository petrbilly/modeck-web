/* Běžící kampaně pro widget statistik: co je právě zapnuté na Metě a v Google Ads.
 * Meta: kampaně s effective_status ACTIVE (Marketing API, token z Publikace), denní rozpočet z kampaně nebo součet aktivních sad.
 * Google: kampaně se stavem ENABLED (Google Ads API, lib/googleads.js), denní rozpočet z campaign_budget.
 * Ke každé útrata dnes a za posledních N dní (do včerejška), kliky, zobrazení, nákupy/konverze.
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
  return { kampane: k.map((c) => {
    const i = c.insights?.data?.[0] || {}, sady = (c.adsets?.data || []).filter((s) => s.effective_status === 'ACTIVE');
    const rozp = c.daily_budget ? +c.daily_budget / 100 : sady.reduce((a, s) => a + (+s.daily_budget || 0) / 100, 0);
    return { sit: 'Meta', id: c.id, nazev: c.name, typ: CIL[c.objective] || '', rozpocetDen: rozp || null,
      dnes: { utrata: +(D[c.id]?.spend) || 0, kliky: +(D[c.id]?.inline_link_clicks) || 0 },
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
    hledej(env, tok, p.id, `SELECT campaign.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions ${zakl} AND segments.date BETWEEN '${datum(dni)}' AND '${datum(1)}'`),
    hledej(env, tok, p.id, `SELECT campaign.id, metrics.cost_micros, metrics.clicks ${zakl} AND segments.date DURING TODAY`)
  ]);
  const soucet = (rows) => { const o = {}; for (const x of rows) { const id = x.campaign.id, m = x.metrics || {}, a = o[id] || (o[id] = { utrata: 0, kliky: 0, zobrazeni: 0, nakupy: 0 }); a.utrata += (+m.costMicros || 0) / 1e6; a.kliky += +m.clicks || 0; a.zobrazeni += +m.impressions || 0; a.nakupy += +m.conversions || 0; } return o; };
  const O = soucet(obd), T = soucet(dnes), nula = { utrata: 0, kliky: 0, zobrazeni: 0, nakupy: 0 };
  return { kampane: seznam.filter((x) => x.campaign.servingStatus !== 'ENDED').map((x) => ({
    sit: 'Google', id: x.campaign.id, nazev: x.campaign.name, typ: TYP[x.campaign.advertisingChannelType] || '',
    rozpocetDen: x.campaignBudget?.amountMicros ? +x.campaignBudget.amountMicros / 1e6 : null,
    dnes: { utrata: T[x.campaign.id]?.utrata || 0, kliky: T[x.campaign.id]?.kliky || 0 }, ted: O[x.campaign.id] || nula })) };
}

export async function bezici(env, dni) {
  if (![7, 28, 90].includes(dni)) throw new Error('Neplatné období');
  const klic = 'bezi:' + dni, c = await env.KV.get(klic, 'json');
  if (c) return c;
  const [m, g] = await Promise.allSettled([meta(env, dni), google(env, dni)]);
  const chyby = [], kampane = [];
  for (const [n, x] of [['Meta', m], ['Google Ads', g]]) {
    if (x.status === 'rejected') chyby.push(n + ': ' + String(x.reason?.message || x.reason).slice(0, 160));
    else if (!x.value.nastavit) kampane.push(...x.value.kampane);
  }
  kampane.sort((a, b) => b.dnes.utrata - a.dnes.utrata || b.ted.utrata - a.ted.utrata);
  const o = { dni, kdy: new Date().toISOString(), kampane, chyby };
  if (!chyby.length) await env.KV.put(klic, JSON.stringify(o), { expirationTtl: 600 });
  return o;
}
