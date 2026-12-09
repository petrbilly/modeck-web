/*
 * Modeck web – kontaktní formulář (Cloudflare Pages Function, POST /api/kontakt).
 * Zprávu pošle přes Resend na info@modeck.cz, odpověď jde rovnou odesílateli (Reply-To).
 *
 * Proměnné v Cloudflare (Pages → modeck-web → Settings → Variables and secrets):
 *   RESEND_API_KEY  (Secret, povinné)  API klíč z resend.com
 *   KONTAKT_TO      (nepovinné)        příjemce, výchozí info@modeck.cz
 *   KONTAKT_FROM    (nepovinné)        odesílatel, výchozí "Web Modeck <web@modeck.cz>"
 *                                      (doména musí být ověřená v Resendu)
 * Vazba DB (D1 `modeck`, viz wrangler.toml): každá zpráva se uloží do tabulky formulare,
 *   brand.modeck.cz/prehled/ ji ukáže ve widgetu Odeslané formuláře. Záznamy starší 13 měsíců se mažou.
 */

async function ulozit(env, d, request) {
  if (!env.DB) return null;
  try {
    let stranka = '', utm = '';
    try {
      const u = new URL(request.headers.get('referer') || '');
      stranka = u.pathname.slice(0, 200);
      utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) => u.searchParams.get(k)).filter(Boolean).join(' / ').slice(0, 200);
    } catch {}
    const r = await env.DB.prepare('INSERT INTO formulare(kdy,web,jmeno,email,telefon,tema,zprava,stranka,utm,odeslano) VALUES(?,?,?,?,?,?,?,?,?,0)')
      .bind(new Date().toISOString(), 'web.modeck.cz', d.jmeno, d.email, d.telefon, d.tema || 'Dotaz', d.zprava, stranka, utm).run();
    if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM formulare WHERE kdy < datetime('now','-13 months')").run();
    return r.meta.last_row_id;
  } catch (e) { console.log('formulare', e.message); return null; }
}
const oznacit = (env, id, v) => id && env.DB.prepare('UPDATE formulare SET odeslano=? WHERE id=?').bind(v, id).run().catch(() => {});

const MAX = { jmeno: 120, email: 200, telefon: 40, tema: 60, zprava: 5000 };

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function onRequestPost({ request, env }) {
  let f;
  try {
    const ct = request.headers.get('Content-Type') || '';
    if (ct.includes('application/json')) f = await request.json();
    else f = Object.fromEntries(await request.formData());
  } catch {
    return json(400, { ok: false, error: 'bad_request' });
  }

  // Past na roboty: skryté pole „web“ vyplní jen robot. Tváříme se, že je to v pořádku.
  if (f.web) return json(200, { ok: true });

  const d = {};
  for (const k of Object.keys(MAX)) d[k] = String(f[k] || '').trim().slice(0, MAX[k]);
  if (!d.jmeno || !d.zprava || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || f.souhlas !== 'ano') {
    return json(422, { ok: false, error: 'invalid' });
  }
  const id = await ulozit(env, d, request);
  if (!env.RESEND_API_KEY) return json(500, { ok: false, error: 'not_configured' });

  const tema = d.tema || 'Dotaz';
  const radky = [
    ['Jméno', d.jmeno],
    ['E-mail', d.email],
    ['Telefon', d.telefon || '–'],
    ['Téma', tema],
  ];
  const text = radky.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\n${d.zprava}\n\n— odesláno z web.modeck.cz`;
  const html =
    '<table style="font:15px/1.5 Arial,sans-serif;border-collapse:collapse">' +
    radky.map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#777">${k}</td><td>${esc(v)}</td></tr>`).join('') +
    `</table><p style="font:15px/1.6 Arial,sans-serif;white-space:pre-wrap">${esc(d.zprava)}</p>` +
    '<p style="font:12px Arial,sans-serif;color:#999">Odesláno z web.modeck.cz</p>';

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.KONTAKT_FROM || 'Web Modeck <web@modeck.cz>',
      to: [env.KONTAKT_TO || 'info@modeck.cz'],
      reply_to: d.email,
      subject: `Web Modeck: ${tema} – ${d.jmeno}`,
      text,
      html,
    }),
  });
  if (!r.ok) {
    const t = await r.text();
    console.log('Resend', r.status, t);
    let detail = '';
    try { const e = JSON.parse(t); detail = String(e.name || '') + ': ' + String(e.message || '').slice(0, 200); } catch {}
    await oznacit(env, id, -1);
    return json(502, { ok: false, error: 'send_failed', status: r.status, detail });
  }
  await oznacit(env, id, 1);
  return json(200, { ok: true });
}

export function onRequest() {
  return json(405, { ok: false, error: 'method_not_allowed' });
}
