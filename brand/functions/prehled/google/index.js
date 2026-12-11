/* Propojení Google účtu pro čtení GA4 a Google Ads (jen po přihlášení do brand manuálu, hlídá _middleware.js).
 * /prehled/google → souhlas u Googlu → /prehled/google/zpet uloží refresh token do KV (ga:oauth). */
import { OAUTH_SCOPE, oauthPripraveno } from '../../../lib/ga.js';
import { b64, html } from '../../../lib/spolecne.js';

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (!oauthPripraveno(env)) return html('<!doctype html><meta charset="utf-8"><p style="font:17px Inter,Arial;margin:40px">Chybí GA_OAUTH_ID (wrangler.toml) nebo secret GA_OAUTH_SECRET v Cloudflare.</p>', 503);
  const stav = b64(crypto.getRandomValues(new Uint8Array(18)));
  const q = new URLSearchParams({ client_id: env.GA_OAUTH_ID, redirect_uri: u.origin + '/prehled/google/zpet', response_type: 'code', scope: OAUTH_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: stav });
  return new Response(null, { status: 302, headers: { location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'cache-control': 'no-store', 'set-cookie': `__Secure-modeck_ga=${stav}; Path=/prehled/google; Max-Age=600; HttpOnly; Secure; SameSite=Lax` } });
}
