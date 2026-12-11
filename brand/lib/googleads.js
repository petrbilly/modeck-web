/* Google Ads přímo přes Google Ads API (projekt Google Cloud modeck-prehled, úroveň přístupu Explorer).
 * Bez developer tokenu a bez manažerského účtu: od 9. 9. 2026 se přístup řídí projektem Google Cloud.
 * Přihlášení = stejný Google účet jako GA4 (KV ga:oauth), jen s oprávněním adwords (KV ga:oauth:scope).
 * Účet: proměnná GADS_ZAKAZNIK (číslo účtu bez pomlček, 678-067-5874 → 6780675874).
 * Vrací stejný tvar jako Google část v reklamy.js: { ted, pred, dny, kampane, propojeno, mena } + konverze a hodnota. */
import { oauthPripraveno, tokenOAuth, ADS_SCOPE } from './ga.js';

export const VERZE = 'v26';
const datum = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);

/* Je Google Ads pro Přehled připravené? (účet nastavený a Petr povolil adwords při propojení Google) */
export async function adsPripraveno(env) {
  const id = String(env.GADS_ZAKAZNIK || '').replace(/\D/g, '');
  if (!id || !oauthPripraveno(env)) return null;
  const [rt, scope] = await Promise.all([env.KV.get('ga:oauth'), env.KV.get('ga:oauth:scope')]);
  if (!rt) return null;
  return { id, rt, povoleno: String(scope || '').includes(ADS_SCOPE) };
}

/* Jeden GAQL dotaz (googleAds:search vrací max. 10 000 řádků na stránku, stránkujeme). */
export async function hledej(env, tok, id, query) {
  const vysledky = [];
  let pageToken;
  do {
    const r = await fetch(`https://googleads.googleapis.com/${VERZE}/customers/${id}/googleAds:search`, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json', ...(env.GADS_LOGIN ? { 'login-customer-id': String(env.GADS_LOGIN).replace(/\D/g, '') } : {}) },
      body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
      signal: AbortSignal.timeout(20000)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = d.error || (Array.isArray(d) && d[0]?.error) || {};
      const det = (e.details || []).flatMap((x) => x.errors || []).map((x) => Object.values(x.errorCode || {})[0] + (x.message ? ': ' + x.message : '')).join('; ');
      throw new Error('Google Ads API: ' + String(det || e.message || r.status).slice(0, 240));
    }
    vysledky.push(...(d.results || []));
    pageToken = d.nextPageToken;
  } while (pageToken);
  return vysledky;
}

const mikro = (x) => (+x || 0) / 1e6;

export async function googleAds(env, dni) {
  const p = await adsPripraveno(env);
  if (!p) return null;
  if (!p.povoleno) return { nastavit: true, duvod: 'Google účet je propojený bez oprávnění Google Ads. Propoj ho znovu (Přehled → Návštěvnost e-shopu → Propojit Google znovu) a povol i Google Ads.' };
  const tok = await tokenOAuth(env, p.rt);
  const od = datum(2 * dni), hranice = datum(dni), doo = datum(1);
  const [info, radky] = await Promise.all([
    hledej(env, tok, p.id, 'SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1'),
    hledej(env, tok, p.id, `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${od}' AND '${doo}' AND metrics.impressions > 0`)
  ]);
  const nula = () => ({ utrata: 0, kliky: 0, zobrazeni: 0, konverze: 0, hodnota: 0 });
  const s = { ted: nula(), pred: nula() }, dny = {}, kamp = new Map();
  for (const x of radky) {
    const m = x.metrics || {}, d = x.segments?.date, k = d >= hranice ? 'ted' : 'pred';
    const v = { utrata: mikro(m.costMicros), kliky: +m.clicks || 0, zobrazeni: +m.impressions || 0, konverze: +m.conversions || 0, hodnota: +m.conversionsValue || 0 };
    for (const n in v) s[k][n] += v[n];
    if (k !== 'ted') continue;
    dny[d] = (dny[d] || 0) + v.utrata;
    const c = x.campaign || {}, a = kamp.get(c.id) || { nazev: c.name, stav: c.status, typ: c.advertisingChannelType, ...nula() };
    for (const n in v) a[n] += v[n];
    kamp.set(c.id, a);
  }
  const kampane = [...kamp.values()].filter((x) => x.utrata > 0 || x.kliky > 0).sort((a, b) => b.utrata - a.utrata).slice(0, 20);
  const c = info[0]?.customer || {};
  return { zdroj: 'ads', ucet: { id: p.id, nazev: c.descriptiveName || '', mena: c.currencyCode || 'CZK' }, mena: c.currencyCode || 'CZK', ...s, dny, kampane, propojeno: s.ted.zobrazeni + s.pred.zobrazeni > 0 };
}
