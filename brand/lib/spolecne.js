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
/* Relace: Petr (hlavní heslo) = „doKdy.podpis“, pomocník = „doKdy.u<id>.podpis“ (vlastní přístup, lib/pristupy.js). */
export const podpis = async (env, doKdy, kdo = '') => b64(await hmac(env.BRAND_HESLO, 'relace:' + doKdy + (kdo ? ':' + kdo : '')));

/* Vrací null, { spravce: true } (Petr) nebo { spravce: false, id } (pomocník – middleware ještě ověří v D1, že přístup platí). */
export async function prihlasen(req, env) {
  if (!env.BRAND_HESLO) return null;
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + COOKIE + '=(\\d+)(?:\\.(u\\d+))?\\.([\\w-]+)'));
  if (!m || +m[1] < Date.now()) return null;
  if (!stejne(enc.encode(await podpis(env, m[1], m[2] || '')), enc.encode(m[3]))) return null;
  return m[2] ? { spravce: false, id: +m[2].slice(1) } : { spravce: true };
}
/* Cookie relace; Petr navíc dostane neškodný příznak SPRAVCE (bez tajemství), podle kterého úvod ukáže zvoneček. */
export const SPRAVCE = 'modeck_spravce';
export async function relace(env, kdo = '') {
  const doKdy = Date.now() + HODIN * 36e5, h = new Headers();
  h.append('set-cookie', `${COOKIE}=${doKdy}.${kdo ? kdo + '.' : ''}${await podpis(env, String(doKdy), kdo)}; Path=/; Max-Age=${HODIN * 3600}; HttpOnly; Secure; SameSite=Lax`);
  h.append('set-cookie', kdo ? `${SPRAVCE}=; Path=/; Max-Age=0; Secure; SameSite=Lax` : `${SPRAVCE}=1; Path=/; Max-Age=${HODIN * 3600}; Secure; SameSite=Lax`);
  return h;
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

const CSS = `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4F1;color:#111;font:400 16px/1.5 Inter,system-ui,sans-serif;padding:20px}form{width:min(400px,100%);background:#fff;border:1px solid #E4DED7;border-radius:22px;padding:36px}img{height:26px;display:block;margin-bottom:28px}.e{font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8A5E3E;margin:0 0 8px}h1{font:600 34px/1.05 'Inter Tight',Inter,sans-serif;letter-spacing:-.03em;margin:0 0 10px}.s{color:#6B6660;margin:0 0 24px}label{display:block;font-weight:600;font-size:14px;margin-bottom:6px}input,button{width:100%;font:inherit;min-height:50px;border-radius:12px;padding:0 16px}input{border:1px solid #CFC8C0;background:#fff;font-size:17px}input:focus{outline:none;border-color:#111}button{margin-top:12px;border:0;border-radius:999px;background:#C89D7C;color:#111;font-weight:600;cursor:pointer}button:hover{background:#D9B293}:focus-visible{outline:3px solid #C89D7C;outline-offset:2px}p[role=alert]{color:#B4443A;margin:12px 0 0;min-height:1.5em;font-size:14px}a{color:#6B6660;font-size:14px}.k{display:block;margin:14px 0 0;color:#6B6660;font-size:14px}.k a{color:#8A5E3E;font-weight:600}label small{font-weight:400;color:#8C8680}input+label{margin-top:14px}textarea{width:100%;font:inherit;font-size:16px;min-height:90px;border:1px solid #CFC8C0;border-radius:12px;padding:12px 16px;resize:vertical}textarea:focus{outline:none;border-color:#111}textarea+label,input+small+label{margin-top:14px}.np{position:absolute;left:-9999px}p.ok{color:#2F6B3A;margin:0 0 18px}`;
/* Stránka ve stylu přihlášení (bílá karta na světlém pozadí). */
export const STRANKA = (titulek, telo) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Modeck – brand manuál · ${titulek}</title><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@600&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>${telo}</body></html>`;
const LOGO = '<a href="/"><img src="/assets/ostatni/modeck-logo-tmave.svg" alt="Modeck – zpět do brand manuálu"></a>';
export const LOGIN = (chyba = '', kam = '/prehled/') => STRANKA('přihlášení', `<form method="post" action="/prihlaseni">${LOGO}<p class="e">Interní část</p><h1>Přehled a publikace</h1><p class="s">Návštěvnost webu, firmy, formuláře a publikace na Facebook, Instagram a YouTube.</p><input type="hidden" name="kam" value="${kam}"><label for="m">E-mail <small>· jen pomocníci, jinak nech prázdné</small></label><input id="m" name="email" type="email" autocomplete="username"><label for="h">Heslo</label><input id="h" name="heslo" type="password" autocomplete="current-password" required autofocus><button>Vstoupit</button><p role="alert">${chyba}</p><span class="k">Nemáš přístup? <a href="/prihlaseni/zadost">Požádej o něj →</a></span><span class="k"><a href="/" style="color:#6B6660;font-weight:400">← Zpět do brand manuálu</a></span></form>`);
export const ZADOST = (chyba = '', d = {}, e = (x) => x) => STRANKA('žádost o přístup', `<form method="post" action="/prihlaseni/zadost">${LOGO}<p class="e">Interní část</p><h1>Požádat o přístup</h1><p class="s">Petr žádost uvidí a schválí. Pak ti na e-mail přijde odkaz, kterým si nastavíš vlastní heslo.</p><label for="j">Jméno a příjmení</label><input id="j" name="jmeno" autocomplete="name" maxlength="80" required autofocus value="${e(d.jmeno || '')}"><label for="m">E-mail</label><input id="m" name="email" type="email" autocomplete="email" maxlength="160" required value="${e(d.email || '')}"><label for="p">K čemu přístup potřebuješ <small>· nepovinné</small></label><textarea id="p" name="poznamka" maxlength="400">${e(d.poznamka || '')}</textarea><input class="np" name="web" tabindex="-1" autocomplete="off" aria-hidden="true"><button>Odeslat žádost</button><p role="alert">${chyba}</p><span class="k"><a href="/prehled/" style="color:#6B6660;font-weight:400">← Zpět na přihlášení</a></span></form>`);
export const ZADOST_OK = (email) => STRANKA('žádost odeslána', `<form>${LOGO}<p class="e">Interní část</p><h1>Žádost odešla</h1><p class="s">Petr ji uvidí ve zvonečku. Jakmile ji schválí, přijde ti na <b>${email}</b> odkaz na nastavení hesla.</p><span class="k"><a href="/">← Zpět do brand manuálu</a></span></form>`);
export const HESLO = (chyba = '', t = '', jmeno = '', email = '') => STRANKA('nastavení hesla', t ? `<form method="post" action="/prihlaseni/heslo">${LOGO}<p class="e">Interní část</p><h1>Ahoj ${jmeno}, nastav si heslo</h1><p class="s">Přihlašovat se budeš e-mailem <b>${email}</b> a tímhle heslem. Aspoň 10 znaků.</p><input type="hidden" name="t" value="${t}"><input type="email" name="email" value="${email}" autocomplete="username" hidden><label for="h">Nové heslo</label><input id="h" name="heslo" type="password" autocomplete="new-password" minlength="10" maxlength="200" required autofocus><label for="h2">Heslo ještě jednou</label><input id="h2" name="heslo2" type="password" autocomplete="new-password" minlength="10" maxlength="200" required><button>Uložit a vstoupit</button><p role="alert">${chyba}</p></form>`
  : `<form>${LOGO}<p class="e">Interní část</p><h1>Odkaz už neplatí</h1><p class="s">Platí 7 dní a jen jednou. Napiš Petrovi (petr@modeck.cz), pošle ti nový.</p><span class="k"><a href="/prehled/">Přihlásit se →</a></span></form>`);
