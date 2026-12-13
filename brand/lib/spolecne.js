/* Společné pro interní část brand manuálu: přihlášení heslem (secret BRAND_HESLO), odpovědi, ochrana. */
export const COOKIE = '__Secure-modeck_brand', HODIN = 12;
const enc = new TextEncoder();
export const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const HL = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff', 'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'" };
export const html = (t, status = 200, h = {}) => new Response(t, { status, headers: { ...HL, 'content-type': 'text/html; charset=utf-8', ...h } });
export const json = (o, status = 200) => Response.json(o, { status, headers: HL });
export const txt = (x, n = 300) => String(x ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);

export async function hmac(klic, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(klic), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}
export const stejne = (a, b) => { let x = a.length ^ b.length; for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i]; return x === 0; };
export const podpis = async (env, doKdy) => b64(await hmac(env.BRAND_HESLO, 'relace:' + doKdy));

export async function prihlasen(req, env) {
  if (!env.BRAND_HESLO) return false;
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + COOKIE + '=(\\d+)\\.([\\w-]+)'));
  if (!m || +m[1] < Date.now()) return false;
  return stejne(enc.encode(await podpis(env, m[1])), enc.encode(m[2]));
}
/* POST z vlastní stránky (ochrana proti CSRF) */
export const zMeho = (req) => req.headers.get('origin') === new URL(req.url).origin;

/* Jednoduchý limit pokusů přes KV: n pokusů za minutu na IP. */
export async function limit(env, klic, n = 10) {
  if (!env.KV) return true;
  const k = 'lim:' + klic, v = +(await env.KV.get(k).catch(() => 0)) || 0;
  if (v >= n) return false;
  await env.KV.put(k, String(v + 1), { expirationTtl: 60 }).catch(() => {}); /* plná KV nesmí zablokovat přihlášení */
  return true;
}

export const LOGIN = (chyba = '', kam = '/prehled/') => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Modeck – brand manuál · přihlášení</title><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@600&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4F1;color:#111;font:400 16px/1.5 Inter,system-ui,sans-serif;padding:20px}form{width:min(400px,100%);background:#fff;border:1px solid #E4DED7;border-radius:22px;padding:36px}img{height:26px;display:block;margin-bottom:28px}.e{font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8A5E3E;margin:0 0 8px}h1{font:600 34px/1.05 'Inter Tight',Inter,sans-serif;letter-spacing:-.03em;margin:0 0 10px}.s{color:#6B6660;margin:0 0 24px}label{display:block;font-weight:600;font-size:14px;margin-bottom:6px}input,button{width:100%;font:inherit;min-height:50px;border-radius:12px;padding:0 16px}input{border:1px solid #CFC8C0;background:#fff;font-size:17px}input:focus{outline:none;border-color:#111}button{margin-top:12px;border:0;border-radius:999px;background:#C89D7C;color:#111;font-weight:600;cursor:pointer}button:hover{background:#D9B293}:focus-visible{outline:3px solid #C89D7C;outline-offset:2px}p[role=alert]{color:#B4443A;margin:12px 0 0;min-height:1.5em;font-size:14px}a{color:#6B6660;font-size:14px}</style></head>
<body><form method="post" action="/prihlaseni"><a href="/"><img src="/assets/ostatni/modeck-logo-tmave.svg" alt="Modeck – zpět do brand manuálu"></a><p class="e">Interní část</p><h1>Přehled a publikace</h1><p class="s">Návštěvnost webu, firmy, formuláře a publikace na Facebook, Instagram a YouTube.</p><input type="hidden" name="kam" value="${kam}"><label for="h">Heslo</label><input id="h" name="heslo" type="password" autocomplete="current-password" required autofocus><button>Vstoupit</button><p role="alert">${chyba}</p><a href="/">← Zpět do brand manuálu</a></form></body></html>`;
