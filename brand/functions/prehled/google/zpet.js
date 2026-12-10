/* Návrat od Googlu: ověří stav, vymění kód za refresh token a uloží ho do KV. */
import { oauthSecret } from '../../../lib/ga.js';
import { html } from '../../../lib/spolecne.js';

const str = (t, ok) => html(`<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Google Analytics</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4F1;font:400 17px/1.5 Inter,Arial,sans-serif;color:#111"><div style="max-width:440px;background:#fff;border:1px solid #E4DED7;border-radius:22px;padding:32px"><h1 style="font:600 28px/1.1 Inter,Arial;margin:0 0 10px">${ok ? 'Google Analytics propojené' : 'Propojení se nepovedlo'}</h1><p style="color:#5A5550;margin:0 0 20px">${t}</p><a href="/prehled/" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#C89D7C;color:#111;text-decoration:none;font-weight:600">Zpět na Přehled</a></div></body></html>`, ok ? 200 : 400);

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), kod = u.searchParams.get('code'), stav = u.searchParams.get('state') || '';
  const c = (request.headers.get('cookie') || '').match(/(?:^|; )__Secure-modeck_ga=([\w-]+)/);
  if (u.searchParams.get('error')) return str('Google přístup nepovolil (' + String(u.searchParams.get('error')).replace(/[^\w ]/g, '') + ').');
  if (!kod || !c || c[1] !== stav) return str('Odkaz vypršel. Zkus to znovu z Přehledu.');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: kod, client_id: env.GA_OAUTH_ID, client_secret: oauthSecret(env), redirect_uri: u.origin + '/prehled/google/zpet' }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.refresh_token) return str('Google nevrátil trvalý přístup (' + String(j.error || r.status).replace(/[^\w ]/g, '') + '). Zkus to znovu.');
  await env.KV.put('ga:oauth', j.refresh_token);
  const k = await env.KV.list({ prefix: 'ga:5' }); await Promise.all(k.keys.map((x) => env.KV.delete(x.name)));
  return str('Přehled teď čte návštěvnost e-shopu pod tvým Google účtem, jen pro čtení. Přístup zrušíš v Google účtu → Zabezpečení → Aplikace třetích stran.', true);
}
