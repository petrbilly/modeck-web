/* Vlastní přístupy pro pomocníky do interní části (Přehled, Publikace).
 * 1) Pomocník požádá na /prihlaseni/zadost (jméno, e-mail, k čemu).
 * 2) Petr to uvidí ve zvonečku na úvodu brand manuálu a schválí.
 * 3) Pomocníkovi přijde e-mail (Resend) s odkazem na nastavení hesla (platí 7 dní).
 * 4) Pomocník se přihlašuje e-mailem a svým heslem. Petr může přístup kdykoli zrušit.
 * Heslo vybírá až pomocník přes odkaz z e-mailu – tím je ověřené, že e-mail patří jemu.
 * Proměnné: RESEND_API_KEY (Secret, už je), volitelně PRISTUP_FROM, PRISTUP_REPLY (výchozí petr@modeck.cz). */
import { b64, stejne, txt } from './spolecne.js';

const enc = new TextEncoder();
const DNY_ODKAZ = 7, MAX_CEKA = 40, ITERACE = 100000;
export const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let tab;
export const pripravit = (db) => (tab ||= db.prepare(`CREATE TABLE IF NOT EXISTS pristupy(id INTEGER PRIMARY KEY, jmeno TEXT, email TEXT UNIQUE,
  poznamka TEXT, stav TEXT, vytvoreno TEXT, vyrizeno TEXT, heslo TEXT, token TEXT, token_do INTEGER, prihlaseni TEXT)`).run().catch((e) => { tab = null; throw e; }));

/* --- hesla a odkazy --- */
const zB64 = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)); };
async function pbkdf2(heslo, sul, n) {
  const k = await crypto.subtle.importKey('raw', enc.encode(heslo), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sul, iterations: n }, k, 256));
}
async function hashHesla(heslo) {
  const sul = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERACE}$${b64(sul)}$${b64(await pbkdf2(heslo, sul, ITERACE))}`;
}
async function sedi(heslo, ulozene) {
  const [typ, n, s, x] = String(ulozene || '').split('$');
  if (typ !== 'pbkdf2' || !x) return false;
  return stejne(await pbkdf2(heslo, zB64(s), +n), zB64(x));
}
const sha = async (t) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t))));
const tedIso = () => new Date().toISOString();

/* --- žádost (veřejná) --- */
export async function zadost(env, d) {
  const jmeno = txt(d.jmeno, 80), email = txt(d.email, 160).toLowerCase(), poznamka = txt(d.poznamka, 400);
  if (!jmeno || !EMAIL.test(email)) return { chyba: 'Vyplň jméno a e-mail.' };
  await pripravit(env.DB);
  const r = await env.DB.prepare('SELECT id, stav FROM pristupy WHERE email=?').bind(email).first();
  if (r?.stav === 'schvaleno' || r?.stav === 'ceka') return { ok: true }; /* nic nepřepisujeme a nic neprozrazujeme */
  const ceka = await env.DB.prepare("SELECT COUNT(*) n FROM pristupy WHERE stav='ceka'").first();
  if ((ceka?.n || 0) >= MAX_CEKA) return { chyba: 'Teď to nejde, napiš prosím Petrovi přímo.' };
  if (r) await env.DB.prepare("UPDATE pristupy SET jmeno=?, poznamka=?, stav='ceka', vytvoreno=?, vyrizeno=NULL, heslo=NULL, token=NULL, token_do=NULL WHERE id=?").bind(jmeno, poznamka, tedIso(), r.id).run();
  else await env.DB.prepare("INSERT INTO pristupy(jmeno, email, poznamka, stav, vytvoreno) VALUES(?,?,?,'ceka',?)").bind(jmeno, email, poznamka, tedIso()).run();
  return { ok: true };
}

/* --- pro Petra (zvoneček) --- */
export async function seznam(env) {
  await pripravit(env.DB);
  const { results } = await env.DB.prepare("SELECT id, jmeno, email, poznamka, stav, vytvoreno, vyrizeno, prihlaseni, heslo IS NOT NULL ma_heslo FROM pristupy WHERE stav IN ('ceka','schvaleno') ORDER BY vytvoreno DESC").all();
  const r = results.map((x) => ({ ...x, ma_heslo: !!x.ma_heslo }));
  return { ceka: r.filter((x) => x.stav === 'ceka'), schvaleni: r.filter((x) => x.stav === 'schvaleno'), email: !!env.RESEND_API_KEY };
}

export async function akce(env, origin, d) {
  await pripravit(env.DB);
  const id = +d.id, co = String(d.akce || '');
  const r = id && (await env.DB.prepare('SELECT * FROM pristupy WHERE id=?').bind(id).first());
  if (!r) return { chyba: 'Žádost nenalezena.' };
  if (co === 'zamitnout' && r.stav === 'ceka') {
    await env.DB.prepare("UPDATE pristupy SET stav='zamitnuto', vyrizeno=? WHERE id=?").bind(tedIso(), id).run();
    return { ok: true };
  }
  if (co === 'zrusit' && r.stav === 'schvaleno') {
    await env.DB.prepare("UPDATE pristupy SET stav='zruseno', vyrizeno=?, heslo=NULL, token=NULL, token_do=NULL WHERE id=?").bind(tedIso(), id).run();
    return { ok: true };
  }
  if ((co === 'schvalit' && r.stav === 'ceka') || (co === 'znovu' && r.stav === 'schvaleno')) {
    const token = b64(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("UPDATE pristupy SET stav='schvaleno', vyrizeno=COALESCE(?, vyrizeno), token=?, token_do=? WHERE id=?")
      .bind(co === 'schvalit' ? tedIso() : null, await sha(token), Date.now() + DNY_ODKAZ * 864e5, id).run();
    const odkaz = `${origin}/prihlaseni/heslo?t=${token}`;
    const e = await poslat(env, r, odkaz, origin, co === 'znovu').catch((x) => x.message);
    /* Když e-mail nevyjde, Petr dostane odkaz a pošle ho sám. */
    return e === true ? { ok: true, odeslano: r.email } : { ok: true, odeslano: false, chyba_emailu: String(e), odkaz };
  }
  return { chyba: 'Tohle teď nejde (stav: ' + r.stav + ').' };
}

/* --- nastavení hesla z odkazu --- */
export async function podleOdkazu(env, token) {
  if (!token || token.length > 100) return null;
  await pripravit(env.DB);
  const r = await env.DB.prepare("SELECT id, jmeno, email, token_do FROM pristupy WHERE token=? AND stav='schvaleno'").bind(await sha(token)).first();
  return r && r.token_do > Date.now() ? r : null;
}
export async function nastavitHeslo(env, token, heslo) {
  const r = await podleOdkazu(env, token);
  if (!r) return null;
  await env.DB.prepare('UPDATE pristupy SET heslo=?, token=NULL, token_do=NULL, prihlaseni=? WHERE id=?').bind(await hashHesla(heslo), tedIso(), r.id).run();
  return r;
}

/* --- přihlášení a kontrola relace --- */
export async function overit(env, email, heslo) {
  await pripravit(env.DB);
  const r = await env.DB.prepare("SELECT id, jmeno, heslo FROM pristupy WHERE email=? AND stav='schvaleno'").bind(txt(email, 160).toLowerCase()).first();
  if (!r || !(await sedi(heslo, r.heslo))) return null;
  await env.DB.prepare('UPDATE pristupy SET prihlaseni=? WHERE id=?').bind(tedIso(), r.id).run().catch(() => {});
  return r;
}
export async function aktivni(env, id) {
  await pripravit(env.DB);
  return env.DB.prepare("SELECT id, jmeno, email FROM pristupy WHERE id=? AND stav='schvaleno' AND heslo IS NOT NULL").bind(id).first();
}

/* --- e-mail přes Resend --- */
async function poslat(env, r, odkaz, origin, znovu) {
  if (!env.RESEND_API_KEY) throw new Error('Chybí RESEND_API_KEY v modeck-brand.');
  const jmeno = r.jmeno.split(/\s+/)[0], web = origin.replace(/^https?:\/\//, '');
  const predmet = znovu ? 'Nový odkaz na heslo do brand manuálu Modeck' : 'Máš přístup do brand manuálu Modeck';
  const uvod = znovu ? 'posílám ti nový odkaz, kterým si nastavíš heslo do interní části brand manuálu Modeck.'
    : 'Petr ti právě schválil přístup do interní části brand manuálu Modeck (Přehled webu a Publikace na sítě).';
  const text = `Ahoj ${jmeno},\n\n${uvod}\n\nNastav si heslo tady (odkaz platí ${DNY_ODKAZ} dní):\n${odkaz}\n\nPak se přihlásíš na ${origin}/prehled/ svým e-mailem (${r.email}) a heslem.\n\nKdyby něco, stačí odpovědět na tenhle e-mail.\n\nPetr, Modeck`;
  const htmlE = `<!doctype html><html lang="cs"><body style="margin:0;background:#F6F4F1;padding:32px 16px;font:16px/1.55 Inter,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E4DED7;border-radius:18px"><tr><td style="padding:32px">
<p style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8A5E3E">Brand manuál Modeck</p>
<h1 style="margin:0 0 16px;font-size:26px;line-height:1.15">Ahoj ${esc(jmeno)}, ${znovu ? 'tady je nový odkaz' : 'máš přístup'}.</h1>
<p style="margin:0 0 22px">${esc(uvod.charAt(0).toUpperCase() + uvod.slice(1))}</p>
<p style="margin:0 0 22px"><a href="${esc(odkaz)}" style="display:inline-block;background:#C89D7C;color:#111;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:999px">Nastavit heslo</a></p>
<p style="margin:0 0 8px;color:#6B6660;font-size:14px">Odkaz platí ${DNY_ODKAZ} dní. Potom se přihlásíš na <a href="${esc(origin)}/prehled/" style="color:#8A5E3E">${esc(web)}/prehled/</a> e-mailem <b>${esc(r.email)}</b> a svým heslem.</p>
<p style="margin:22px 0 0">Kdyby něco, stačí odpovědět.<br>Petr, Modeck</p></td></tr></table></body></html>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.PRISTUP_FROM || 'Brand manuál Modeck <brand@modeck.cz>', to: [r.email], reply_to: env.PRISTUP_REPLY || 'petr@modeck.cz', subject: predmet, text, html: htmlE }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(`Resend ${res.status}${j.name ? ' ' + j.name : ''}`); }
  return true;
}
