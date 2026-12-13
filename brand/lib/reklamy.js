/* Reklamy: Meta (Facebook + Instagram) přes Marketing API a Google Ads přes propojení s GA4.
 * Meta: uživatelský token z propojení v Publikaci (oprávnění ads_read, platí 60 dní) a reklamní účet z KV `pub:meta`.
 *   Volitelně proměnná META_AD_ACCOUNT (act_…) přebije automatický výběr účtu.
 * Google Ads: přednostně přímo z Google Ads API (lib/googleads.js, i konverze). Když API není povolené nebo selže,
 *   záloha přes GA4: metriky advertiserAdCost / Clicks / Impressions z GA4 (služba GA_SLUZBA), funguje jen když je
 *   Google Ads účet propojený s GA4 (GA → Správce → Propojení služeb → Google Ads). Bez developer tokenu.
 * Výsledek se drží hodinu v KV (rek:<dni>). Období: posledních N dní do včerejška, srovnání s předchozími N dny. */
import { graph, metaUcet } from './pub/ucty.js';
import { gaDotaz } from './ga.js';
import { googleAds } from './googleads.js';

export const DNI = [7, 28, 90];
const datum = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const NAKUP = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'];
const akce = (a, typy) => { for (const t of typy) { const x = (a || []).find((y) => y.action_type === t); if (x) return +x.value; } return 0; };

async function meta(env, dni) {
  const m = await metaUcet(env);
  const tok = m?.uzivatel?.token, ucet = env.META_AD_ACCOUNT || m?.reklamy?.ucet;
  if (!tok || !ucet) return { nastavit: true, duvod: !tok ? 'Facebook je potřeba propojit znovu s oprávněním ads_read (Publikace → Účty → Znovu).' : 'Meta nevrátila žádný reklamní účet.' };
  const vyprsi = m.uzivatel.vyprsi, ted = { since: datum(dni), until: datum(1) }, pred = { since: datum(2 * dni), until: datum(dni + 1) };
  const F = 'spend,impressions,reach,clicks,inline_link_clicks,actions,action_values';
  const [a, b, dny, kamp, info] = await Promise.all([
    graph(`/${ucet}/insights`, { token: tok, param: { fields: F, time_range: ted, level: 'account' } }),
    graph(`/${ucet}/insights`, { token: tok, param: { fields: F, time_range: pred, level: 'account' } }),
    graph(`/${ucet}/insights`, { token: tok, param: { fields: 'spend', time_range: ted, time_increment: 1, level: 'account', limit: 100 } }),
    graph(`/${ucet}/insights`, { token: tok, param: { fields: 'campaign_name,spend,impressions,inline_link_clicks,actions', time_range: ted, level: 'campaign', limit: 50, sort: 'spend_descending' } }),
    graph(`/${ucet}`, { token: tok, param: { fields: 'name,currency' } })
  ]);
  const souhrn = (x) => { const r = x.data?.[0] || {}; return { utrata: +r.spend || 0, zobrazeni: +r.impressions || 0, dosah: +r.reach || 0, kliky: +r.inline_link_clicks || 0, nakupy: akce(r.actions, NAKUP), hodnota: akce(r.action_values, NAKUP) }; };
  return {
    ucet: { id: ucet, nazev: info.name, mena: info.currency }, vyprsi,
    ted: souhrn(a), pred: souhrn(b),
    dny: Object.fromEntries((dny.data || []).map((x) => [x.date_start, +x.spend || 0])),
    kampane: (kamp.data || []).map((x) => ({ nazev: x.campaign_name, utrata: +x.spend || 0, zobrazeni: +x.impressions || 0, kliky: +x.inline_link_clicks || 0, nakupy: akce(x.actions, NAKUP) })).filter((x) => x.utrata > 0)
  };
}

async function google(env, dni) {
  let tip;
  try { const a = await googleAds(env, dni); if (a && !a.nastavit) return a; tip = a?.duvod; }
  catch (e) { tip = e.message + ' Data jsou zatím z GA4.'; }
  const g = await googleGa(env, dni);
  return tip && !g.nastavit ? { ...g, tip } : g;
}

async function googleGa(env, dni) {
  const ted = { startDate: dni + 'daysAgo', endDate: 'yesterday', name: 'ted' }, pred = { startDate: 2 * dni + 'daysAgo', endDate: dni + 1 + 'daysAgo', name: 'pred' };
  const M = [{ name: 'advertiserAdCost' }, { name: 'advertiserAdClicks' }, { name: 'advertiserAdImpressions' }];
  /* GA4 vrací reklamní metriky jen spolu s dimenzí kampaně (sessionCampaignName), součty děláme sami. */
  const K = [{ name: 'sessionCampaignName' }];
  const r = await gaDotaz(env, [
    { dateRanges: [ted, pred], dimensions: K, metrics: M, limit: 500 },
    { dateRanges: [ted], dimensions: [{ name: 'date' }, ...K], metrics: [{ name: 'advertiserAdCost' }], limit: 5000 },
    { dateRanges: [ted], dimensions: K, metrics: M, orderBys: [{ metric: { metricName: 'advertiserAdCost' }, desc: true }], limit: 20 }
  ]);
  if (!r) return { nastavit: true, duvod: 'Google Analytics nejsou propojené (Přehled → Návštěvnost e-shopu).' };
  const s = { ted: { utrata: 0, kliky: 0, zobrazeni: 0 }, pred: { utrata: 0, kliky: 0, zobrazeni: 0 } };
  for (const x of r[0]?.rows || []) { const dv = x.dimensionValues || [], k = dv[dv.length - 1]?.value === 'pred' ? 'pred' : 'ted'; s[k].utrata += +x.metricValues[0].value; s[k].kliky += +x.metricValues[1].value; s[k].zobrazeni += +x.metricValues[2].value; }
  const dny = {}; for (const x of r[1]?.rows || []) { const d = x.dimensionValues[0].value, k = d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6); dny[k] = (dny[k] || 0) + +x.metricValues[0].value; }
  const kampane = (r[2]?.rows || []).map((x) => ({ nazev: x.dimensionValues[0].value, utrata: +x.metricValues[0].value, kliky: +x.metricValues[1].value, zobrazeni: +x.metricValues[2].value })).filter((x) => x.utrata > 0 && x.nazev !== '(not set)');
  const propojeno = s.ted.utrata + s.pred.utrata + s.ted.zobrazeni > 0;
  return { ...s, dny, kampane, propojeno, mena: 'CZK', zdroj: 'ga' };
}

export async function reklamy(env, dni) {
  if (!DNI.includes(dni)) throw new Error('Neplatné období');
  const k = 'rek:' + dni, ulozene = await env.KV.get(k, 'json');
  if (ulozene) return ulozene;
  const [m, g] = await Promise.all([meta(env, dni).catch((e) => ({ chyba: e.message })), google(env, dni).catch((e) => ({ chyba: e.message }))]);
  const o = { dni, kdy: new Date().toISOString(), meta: m, google: g };
  if (!m.chyba && !g.chyba && !g.tip && !m.nastavit) await env.KV.put(k, JSON.stringify(o), { expirationTtl: 3600 }).catch(() => {});
  return o;
}
