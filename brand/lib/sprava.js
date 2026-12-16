/* Správa kampaní z brand manuálu (Publikace → Správa kampaní): Meta i Google Ads na jednom místě.
 *
 *  seznam(env, dni) – kampaně, které nejsou smazané: Meta (ACTIVE, PAUSED…) a Google (ENABLED, PAUSED), s rozpočtem a výsledky za období
 *  akce(env, d)     – d = { sit: 'Meta'|'Google', id, akce, hodnota }
 *                     akce: zapnout | pozastavit | rozpocet (Kč/den) | nazev | smazat
 *
 * Bezpečnost: každá akce nejdřív ověří, že kampaň patří našemu reklamnímu účtu (Meta act_…, Google GADS_ZAKAZNIK).
 * Rozpočet 20–20 000 Kč/den. Meta: rozpočet kampaně (CBO), nebo jediné sady reklam; víc sad = upravit v Ads Manageru.
 * Google: sdílený rozpočet se nemění (ovlivnil by víc kampaní). Smazání: Meta status DELETED, Google remove (nevratné).
 * Po každé akci se maže mezipaměť Přehledu (rek:*, bezi:*). */
import { graph, metaUcet } from './pub/ucty.js';
import { adsPripraveno, hledej, VERZE } from './googleads.js';
import { tokenOAuth } from './ga.js';

const datum = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const NAKUP = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'];
const akceT = (a, typy) => { for (const t of typy) { const x = (a || []).find((y) => y.action_type === t); if (x) return +x.value; } return 0; };
const akceN = (a) => akceT(a, NAKUP);
const KOSIK = ['omni_add_to_cart', 'add_to_cart', 'offsite_conversion.fb_pixel_add_to_cart'];
const LEAD = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead', 'offsite_conversion.fb_pixel_complete_registration'];
const CIL = { OUTCOME_TRAFFIC: 'Návštěvnost', OUTCOME_SALES: 'Prodej', OUTCOME_AWARENESS: 'Povědomí', OUTCOME_ENGAGEMENT: 'Interakce', OUTCOME_LEADS: 'Kontakty', OUTCOME_APP_PROMOTION: 'Aplikace', LINK_CLICKS: 'Návštěvnost', CONVERSIONS: 'Prodej' };
const TYP = { SEARCH: 'Vyhledávání', PERFORMANCE_MAX: 'Performance Max', DEMAND_GEN: 'Demand Gen', SHOPPING: 'Shopping', DISPLAY: 'Obsahová síť', VIDEO: 'Video' };
const MIN = 20, MAX = 20000;

async function meta(env) {
  const m = await metaUcet(env), tok = m?.uzivatel?.token, act = env.META_AD_ACCOUNT || m?.reklamy?.ucet;
  if (!tok || !act) throw new Error('Meta není propojená (Publikace → Účty).');
  return { tok, act };
}
async function google(env) {
  const p = await adsPripraveno(env);
  if (!p || !p.povoleno) throw new Error('Google Ads není propojené s oprávněním Google Ads (Přehled → propojit Google účet znovu).');
  return { id: p.id, tok: await tokenOAuth(env, p.rt) };
}
async function gMutate(env, g, ops) {
  const r = await fetch(`https://googleads.googleapis.com/${VERZE}/customers/${g.id}/googleAds:mutate`, {
    method: 'POST', headers: { authorization: 'Bearer ' + g.tok, 'content-type': 'application/json' },
    body: JSON.stringify({ mutateOperations: ops }), signal: AbortSignal.timeout(30000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = d.error || {}, x = (e.details || []).flatMap((y) => y.errors || [])[0];
    const kod = x ? Object.values(x.errorCode || {})[0] : '';
    const min = x?.details?.budgetPerDayMinimumErrorDetails;
    if (kod === 'BUDGET_BELOW_PER_DAY_MINIMUM') throw new Error('Google pro tuto kampaň chce vyšší denní rozpočet' + (min?.budgetPerDayMinimumMicros ? ': aspoň ' + Math.ceil(+min.budgetPerDayMinimumMicros / 1e6) + ' Kč.' : '.'));
    throw new Error('Google Ads: ' + String((kod ? kod + ': ' : '') + (x?.message || e.message || r.status)).slice(0, 300));
  }
  return d;
}

/* ---------- seznam ---------- */
async function seznamMeta(env, dni) {
  const { tok, act } = await meta(env);
  const r = await graph(`/${act}/campaigns`, { token: tok, param: {
    fields: `name,objective,status,effective_status,daily_budget,lifetime_budget,created_time,adsets.limit(50){name,status,effective_status,daily_budget,lifetime_budget},insights.time_range({"since":"${datum(dni)}","until":"${datum(0)}"}){spend,impressions,reach,frequency,inline_link_clicks,actions,video_thruplay_watched_actions}`,
    effective_status: ['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES', 'CAMPAIGN_PAUSED', 'PENDING_REVIEW', 'DISAPPROVED', 'PREAPPROVED', 'PENDING_BILLING_INFO', 'ADSET_PAUSED'], limit: 100 } });
  const ucet = String(act).replace('act_', '');
  return (r.data || []).map((c) => {
    const sady = (c.adsets?.data || []).filter((s) => s.status !== 'DELETED' && s.status !== 'ARCHIVED'), i = c.insights?.data?.[0] || {};
    const cbo = !!(c.daily_budget || c.lifetime_budget);
    const jedna = !cbo && sady.length === 1 && sady[0].daily_budget ? sady[0] : null;
    const rozp = c.daily_budget ? +c.daily_budget / 100 : jedna ? +jedna.daily_budget / 100 : sady.reduce((a, s) => a + (+s.daily_budget || 0) / 100, 0) || null;
    return {
      sit: 'Meta', id: c.id, nazev: c.name, typ: CIL[c.objective] || c.objective || '',
      stav: c.status === 'ACTIVE' ? 'zapnuta' : 'pozastavena', detail: c.effective_status,
      rozpocetDen: rozp, rozpocetUprava: c.daily_budget ? 'kampan' : jedna ? 'sada' : c.lifetime_budget ? 'celkovy' : sady.length > 1 ? 'vic-sad' : 'zadny',
      sady: sady.length, vytvoreno: c.created_time,
      ted: { utrata: +i.spend || 0, zobrazeni: +i.impressions || 0, kliky: +i.inline_link_clicks || 0, nakupy: akceN(i.actions),
        dosah: +i.reach || 0, frekvence: +i.frequency || 0, lp: akceT(i.actions, ['landing_page_view']), kosik: akceT(i.actions, KOSIK),
        leady: akceT(i.actions, LEAD), thruplay: akceT(i.video_thruplay_watched_actions, ['video_view']) },
      odkaz: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${ucet}&selected_campaign_ids=${c.id}`
    };
  });
}

async function seznamGoogle(env, dni) {
  const g = await google(env);
  const z = "FROM campaign WHERE campaign.status IN ('ENABLED', 'PAUSED')";
  const [k, m] = await Promise.all([
    hledej(env, g.tok, g.id, `SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.primary_status, campaign.advertising_channel_type, campaign_budget.resource_name, campaign_budget.amount_micros, campaign_budget.explicitly_shared ${z}`),
    hledej(env, g.tok, g.id, `SELECT campaign.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions ${z} AND segments.date BETWEEN '${datum(dni)}' AND '${datum(0)}'`).catch(() => [])
  ]);
  const M = {};
  for (const x of m) { const a = M[x.campaign.id] || (M[x.campaign.id] = { utrata: 0, zobrazeni: 0, kliky: 0, nakupy: 0 }), y = x.metrics || {}; a.utrata += (+y.costMicros || 0) / 1e6; a.zobrazeni += +y.impressions || 0; a.kliky += +y.clicks || 0; a.nakupy += +y.conversions || 0; }
  return k.map((x) => ({
    sit: 'Google', id: x.campaign.id, nazev: x.campaign.name, typ: TYP[x.campaign.advertisingChannelType] || x.campaign.advertisingChannelType,
    stav: x.campaign.status === 'ENABLED' ? 'zapnuta' : 'pozastavena', detail: x.campaign.primaryStatus || x.campaign.servingStatus || '',
    rozpocetDen: x.campaignBudget?.amountMicros ? +x.campaignBudget.amountMicros / 1e6 : null,
    rozpocetUprava: x.campaignBudget?.explicitlyShared ? 'sdileny' : 'kampan',
    ted: M[x.campaign.id] || { utrata: 0, zobrazeni: 0, kliky: 0, nakupy: 0 },
    odkaz: `https://ads.google.com/aw/campaigns?campaignId=${x.campaign.id}&__e=${g.id}`
  }));
}

export async function seznam(env, dni) {
  if (![7, 28, 90].includes(dni)) throw new Error('Neplatné období');
  const [m, g] = await Promise.allSettled([seznamMeta(env, dni), seznamGoogle(env, dni)]);
  const v = (x) => (x.status === 'fulfilled' ? { kampane: x.value } : { kampane: [], chyba: String(x.reason?.message || x.reason).slice(0, 200) });
  return { dni, kdy: new Date().toISOString(), meta: v(m), google: v(g) };
}

/* ---------- akce ---------- */
async function vycistit(env) {
  const k = [...(await env.KV.list({ prefix: 'rek:' })).keys, ...(await env.KV.list({ prefix: 'bezi:' })).keys];
  await Promise.all(k.map((x) => env.KV.delete(x.name)));
}
const kc = (h) => { const n = Math.round(+h); if (!(n >= MIN && n <= MAX)) throw new Error(`Denní rozpočet musí být ${MIN}–${MAX.toLocaleString('cs-CZ')} Kč.`); return n; };
const jmeno = (h) => { const s = String(h || '').replace(/\s+/g, ' ').trim(); if (!s || s.length > 200) throw new Error('Název musí mít 1–200 znaků.'); return s; };

async function akceMeta(env, d) {
  const { tok, act } = await meta(env);
  const c = await graph(`/${d.id}`, { token: tok, param: { fields: 'account_id,name,status,daily_budget,lifetime_budget,adsets.limit(50){id,status,daily_budget}' } });
  if ('act_' + c.account_id !== String(act) && c.account_id !== String(act)) throw new Error('Kampaň nepatří reklamnímu účtu Modecku.');
  const post = (cesta, param) => graph(cesta, { metoda: 'POST', token: tok, param });
  if (d.akce === 'zapnout') await post(`/${d.id}`, { status: 'ACTIVE' });
  else if (d.akce === 'pozastavit') await post(`/${d.id}`, { status: 'PAUSED' });
  else if (d.akce === 'nazev') await post(`/${d.id}`, { name: jmeno(d.hodnota) });
  else if (d.akce === 'smazat') await post(`/${d.id}`, { status: 'DELETED' });
  else if (d.akce === 'rozpocet') {
    const halere = kc(d.hodnota) * 100;
    if (c.daily_budget) await post(`/${d.id}`, { daily_budget: halere });
    else {
      const sady = (c.adsets?.data || []).filter((s) => s.status !== 'DELETED' && s.status !== 'ARCHIVED');
      if (sady.length !== 1 || !sady[0].daily_budget) throw new Error('Rozpočet je rozdělený do víc sad reklam nebo je celkový – uprav ho v Ads Manageru.');
      await post(`/${sady[0].id}`, { daily_budget: halere });
    }
  } else throw new Error('Neznámá akce.');
}

async function akceGoogle(env, d) {
  const g = await google(env);
  if (!/^\d+$/.test(String(d.id))) throw new Error('Neplatná kampaň.');
  const k = await hledej(env, g.tok, g.id, `SELECT campaign.resource_name, campaign.status, campaign_budget.resource_name, campaign_budget.explicitly_shared FROM campaign WHERE campaign.id = ${d.id}`);
  if (!k.length) throw new Error('Kampaň v Google Ads účtu Modecku není.');
  const rn = k[0].campaign.resourceName, upd = (pole, mask) => ({ campaignOperation: { update: { resourceName: rn, ...pole }, updateMask: mask } });
  if (d.akce === 'zapnout') await gMutate(env, g, [upd({ status: 'ENABLED' }, 'status')]);
  else if (d.akce === 'pozastavit') await gMutate(env, g, [upd({ status: 'PAUSED' }, 'status')]);
  else if (d.akce === 'nazev') await gMutate(env, g, [upd({ name: jmeno(d.hodnota) }, 'name')]);
  else if (d.akce === 'smazat') await gMutate(env, g, [{ campaignOperation: { remove: rn } }]);
  else if (d.akce === 'rozpocet') {
    if (k[0].campaignBudget?.explicitlyShared) throw new Error('Kampaň má sdílený rozpočet s jinými kampaněmi – uprav ho v Google Ads.');
    await gMutate(env, g, [{ campaignBudgetOperation: { update: { resourceName: k[0].campaignBudget.resourceName, amountMicros: String(kc(d.hodnota) * 1e6) }, updateMask: 'amountMicros' } }]);
  } else throw new Error('Neznámá akce.');
}

export async function akce(env, d) {
  if (!d || !d.id || !['Meta', 'Google'].includes(d.sit)) throw new Error('Chybí kampaň.');
  await (d.sit === 'Meta' ? akceMeta(env, d) : akceGoogle(env, d));
  await vycistit(env);
  return { ok: true };
}
