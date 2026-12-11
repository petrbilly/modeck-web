/* Nová reklama z brand manuálu (tlačítko Propagovat u videí v Reels a Online kampaních).
 *
 * Meta Marketing API, token z propojení v Publikaci (oprávnění ads_management), reklamní účet z KV pub:meta.
 * VŠECHNO SE ZAKLÁDÁ POZASTAVENÉ (status PAUSED): kampaň, sada reklam i reklama. Nic se neutrácí,
 * dokud reklamu člověk v Ads Manageru sám nezapne.
 *
 * Postup (klient volá po krocích, server si nic nepamatuje):
 *  1. moznosti()  – reklamní účet, existující sady reklam, stránka, Instagram, pixel
 *  2. video(url)   – nahraje video z brand manuálu do reklamního účtu (file_url) → video_id
 *  3. stavVidea(id) – počká na zpracování, vrátí náhled
 *  4. zalozit(d)   – kreativa → (nová kampaň + sada reklam) nebo existující sada → reklama, vše PAUSED
 */
import { graph, metaUcet } from './pub/ucty.js';

const PIXEL = '4045924759045423';
const CTA = ['SHOP_NOW', 'LEARN_MORE', 'ORDER_NOW', 'CONTACT_US'];

async function ucet(env) {
  const m = await metaUcet(env), tok = m?.uzivatel?.token, act = env.META_AD_ACCOUNT || m?.reklamy?.ucet;
  if (!tok) throw new Error('Facebook není propojený (Publikace → Účty).');
  if (!act) throw new Error('Meta nevrátila reklamní účet. V Publikaci → Účty dej Propojit znovu a vyber i reklamní účet.');
  return { tok, act, stranka: m.stranka };
}
/* Povolené adresy videí: jen soubory z brand manuálu. */
function overUrl(u, origin) {
  let x; try { x = new URL(u); } catch { throw new Error('Neplatná adresa videa.'); }
  if (x.origin !== origin || !x.pathname.startsWith('/assets/') || !/\.(mp4|mov)$/i.test(x.pathname)) throw new Error('Video musí být z brand manuálu.');
  return x.href;
}

export async function moznosti(env) {
  const { tok, act, stranka } = await ucet(env);
  const [info, sady] = await Promise.all([
    graph(`/${act}`, { token: tok, param: { fields: 'name,currency,account_status,amount_spent' } }),
    graph(`/${act}/adsets`, { token: tok, param: { fields: 'id,name,status,effective_status,daily_budget,lifetime_budget,campaign{id,name,objective,status}', limit: 50,
      filtering: [{ field: 'effective_status', operator: 'IN', value: ['ACTIVE', 'PAUSED', 'CAMPAIGN_PAUSED'] }] } }).catch(() => ({ data: [] }))
  ]);
  return {
    ucet: { id: act, nazev: info.name, mena: info.currency, aktivni: info.account_status === 1 },
    stranka: stranka ? { id: stranka.id, nazev: stranka.nazev } : null, instagram: stranka?.ig || null, pixel: PIXEL,
    sady: (sady.data || []).map((s) => ({ id: s.id, nazev: s.name, stav: s.effective_status || s.status, kampan: s.campaign?.name || '', cil: s.campaign?.objective || '',
      rozpocet: s.daily_budget ? +s.daily_budget / 100 : null }))
  };
}

export async function video(env, d, origin) {
  const { tok, act } = await ucet(env);
  const r = await graph(`/${act}/advideos`, { metoda: 'POST', token: tok, cas: 60000, param: { file_url: overUrl(d.url, origin), name: String(d.nazev || 'Modeck video').slice(0, 100) } });
  return { video: r.id };
}

export async function stavVidea(env, id) {
  if (!/^\d+$/.test(id || '')) throw new Error('Neplatné video.');
  const { tok } = await ucet(env);
  const v = await graph(`/${id}`, { token: tok, param: { fields: 'status,picture,thumbnails{uri,is_preferred}' } });
  const st = v.status?.video_status, th = (v.thumbnails?.data || []).find((t) => t.is_preferred) || v.thumbnails?.data?.[0];
  if (st === 'error') throw new Error('Meta video nezpracovala: ' + (v.status?.processing_progress ?? '') );
  return { hotovo: st === 'ready', nahled: th?.uri || v.picture || '' };
}

export async function zalozit(env, d, origin) {
  const { tok, act, stranka } = await ucet(env);
  if (!stranka?.id) throw new Error('Chybí facebooková stránka.');
  if (!/^\d+$/.test(d.video || '')) throw new Error('Chybí video.');
  const text = String(d.text || '').trim().slice(0, 2200), nadpis = String(d.nadpis || '').trim().slice(0, 40);
  let odkaz; try { odkaz = new URL(d.odkaz); } catch { throw new Error('Neplatný odkaz.'); }
  if (!/(^|\.)modeck\.cz$/.test(odkaz.hostname)) throw new Error('Odkaz musí vést na modeck.cz.');
  const cta = CTA.includes(d.cta) ? d.cta : 'SHOP_NOW', nazev = String(d.nazev || 'Modeck').slice(0, 80);
  const nahled = String(d.nahled || '');
  if (!/^https:\/\//.test(nahled)) throw new Error('Chybí náhled videa.');
  const vytvoreno = [];

  /* Kreativa jako první: když ji Meta odmítne (např. aplikace ve vývojovém režimu), nezůstane prázdná kampaň. */
  const kr = await graph(`/${act}/adcreatives`, { metoda: 'POST', token: tok, param: {
    name: nazev + ' · kreativa',
    object_story_spec: { page_id: stranka.id, ...(stranka.ig?.id ? { instagram_user_id: stranka.ig.id } : {}),
      video_data: { video_id: d.video, image_url: nahled, message: text, title: nadpis || undefined, call_to_action: { type: cta, value: { link: odkaz.href } } } } } });
  vytvoreno.push({ co: 'kreativa', id: kr.id });

  let sada = d.sada;
  if (d.rezim === 'nova') {
    const denne = Math.round(+d.rozpocet || 0), cil = d.cil === 'prodej' ? 'prodej' : 'provoz';
    if (denne < 50 || denne > 5000) throw new Error('Denní rozpočet zadej mezi 50 a 5 000 Kč.');
    const od = Date.parse(d.od), dok = d.do ? Date.parse(d.do) : null;
    if (!od || od < Date.now() - 36e5) throw new Error('Začátek musí být dnes nebo později.');
    if (dok && dok <= od + 864e5 - 1) throw new Error('Konec musí být aspoň den po začátku.');
    const vekOd = Math.min(65, Math.max(18, +d.vekOd || 22)), vekDo = Math.min(65, Math.max(vekOd, +d.vekDo || 55));
    const k = await graph(`/${act}/campaigns`, { metoda: 'POST', token: tok, param: {
      name: nazev, objective: cil === 'prodej' ? 'OUTCOME_SALES' : 'OUTCOME_TRAFFIC', status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false } });
    vytvoreno.push({ co: 'kampaň', id: k.id });
    const s = await graph(`/${act}/adsets`, { metoda: 'POST', token: tok, param: {
      name: nazev + ' · CZ ' + vekOd + '–' + vekDo, campaign_id: k.id, status: 'PAUSED', daily_budget: denne * 100,
      billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      optimization_goal: cil === 'prodej' ? 'OFFSITE_CONVERSIONS' : 'LANDING_PAGE_VIEWS',
      promoted_object: cil === 'prodej' ? { pixel_id: PIXEL, custom_event_type: 'PURCHASE' } : undefined,
      destination_type: 'WEBSITE',
      targeting: { geo_locations: { countries: ['CZ'] }, age_min: vekOd, age_max: vekDo, targeting_automation: { advantage_audience: 0 } },
      start_time: new Date(od).toISOString(), end_time: dok ? new Date(dok).toISOString() : undefined } });
    sada = s.id; vytvoreno.push({ co: 'sada reklam', id: s.id });
  } else if (!/^\d+$/.test(sada || '')) throw new Error('Vyber sadu reklam.');

  const ad = await graph(`/${act}/ads`, { metoda: 'POST', token: tok, param: { name: nazev, adset_id: sada, creative: { creative_id: kr.id }, status: 'PAUSED' } });
  vytvoreno.push({ co: 'reklama', id: ad.id });
  const a = act.replace(/^act_/, '');
  return { ok: true, vytvoreno, odkaz: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${a}&selected_ad_ids=${ad.id}` };
}
