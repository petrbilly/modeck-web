/* Publikace na sítě přes Buffer (převzato z brand manuálu AMiT, upraveno pro Modeck: Facebook, Instagram, YouTube).
 * Secret BUFFER_API_KEY (publish.buffer.com/settings/api), volitelně proměnná BUFFER_ORG (organizace v Bufferu).
 * Kanály se načítají z Bufferu: nový kanál se tu objeví sám, jakmile ho v Bufferu připojíš.
 * Soubory jdou z prohlížeče přes funkci rovnou do Bufferu (tus, po částech), u nás se nic neukládá.
 * Historie: KV, klíče h:<obrácený čas>, posledních 30 záznamů je vidět v aplikaci. */
const API = 'https://api.buffer.com', UPLOADS = 'https://uploads.buffer.com';
const enc = new TextEncoder();
const b64t = (s) => btoa(String.fromCharCode(...enc.encode(s)));
const txt = (x, n) => String(x ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);

/* Limity sítí (znaky). Kontroluje je i aplikace, tady jen pojistka. */
export const LIMITY = { instagram: 2200, facebook: 63206, youtube: 5000 };
export const SITE = ['instagram', 'facebook', 'youtube'];

/* ---- Buffer ---- */
/* Klíč očištěný o mezery, uvozovky a případné „Bearer“ vložené omylem. */
const klic = (env) => String(env.BUFFER_API_KEY || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '').trim();
async function gql(env, query, variables = {}) {
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'Modeck-brand-manual/1.0', authorization: 'Bearer ' + klic(env) }, body: JSON.stringify({ query, variables }) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = null; }
  const k = klic(env), info = `klíč ${k.length} znaků, začíná „${k.slice(0, 4)}…“`;
  if (r.status === 401 || r.status === 403) throw new Error(`Buffer odmítl API klíč (HTTP ${r.status}: ${txt(d?.errors?.[0]?.message || d?.message || t, 160) || 'bez popisu'}). ${info}. Zkontrolujte secret BUFFER_API_KEY.`);
  if (!d) throw new Error(`Buffer neodpověděl (HTTP ${r.status}) ${txt(t, 160)}`);
  if (d.errors?.length) throw new Error('Buffer: ' + d.errors.map((e) => e.message).join('; '));
  return d.data;
}
let ORG = null;
async function organizace(env) {
  if (env.BUFFER_ORG) return env.BUFFER_ORG;
  if (ORG) return ORG;
  const d = await gql(env, 'query{account{organizations{id name}}}');
  const o = d.account.organizations[0];
  if (!o) throw new Error('V Bufferu není žádná organizace.');
  return (ORG = o.id);
}
export async function kanaly(env) {
  const org = await organizace(env);
  const d = await gql(env, 'query($o:OrganizationId!){channels(input:{organizationId:$o}){id name displayName service type avatar isDisconnected isLocked}}', { o: org });
  return d.channels.filter((c) => SITE.includes(c.service)).map((c) => ({ id: c.id, nazev: c.displayName || c.name, sit: c.service, typ: c.type, avatar: c.avatar, odpojeny: !!(c.isDisconnected || c.isLocked) }));
}
export async function stavSouboru(env, ids) {
  const org = await organizace(env);
  const d = await gql(env, 'query($i:AssetsInput!){assets(input:$i){edges{node{id status type source thumbnail}}}}', { i: { organizationId: org, ids } });
  return d.assets.edges.map((e) => e.node);
}

/* Nahrání: 1) zalozit → adresa tus u Bufferu, 2) cast → části souboru (PATCH), poslední vrátí soubor (asset). */
const tusH = (env, h = {}) => ({ authorization: 'Bearer ' + klic(env), 'tus-resumable': '1.0.0', ...h });
const jeTus = (l) => { try { const u = new URL(l); return u.origin === UPLOADS && u.pathname.startsWith('/uploads/'); } catch { return false; } };
export async function zalozit(env, d) {
  const velikost = Number(d.velikost), jmeno = txt(d.jmeno, 120).replace(/[^\w.\- ]+/g, '_') || 'soubor';
  if (!Number.isSafeInteger(velikost) || velikost < 1 || velikost > 1024 ** 3) throw new Error('Soubor je prázdný nebo větší než 1 GB.');
  const org = await organizace(env);
  const r = await fetch(UPLOADS + '/uploads', { method: 'POST', headers: tusH(env, { 'upload-length': String(velikost), 'upload-metadata': `filename ${b64t(jmeno)},organizationId ${b64t(org)}` }) });
  if (r.status === 429) throw new Error('Buffer: příliš mnoho nahrávání najednou, zkuste to za minutu.');
  if (r.status !== 201) throw new Error(`Buffer nepřijal soubor (HTTP ${r.status}) ${txt(await r.text(), 200)}`);
  const kam = new URL(r.headers.get('location') || '', UPLOADS).href;
  if (!jeTus(kam)) throw new Error('Buffer vrátil neočekávanou adresu pro nahrání.');
  return { kam };
}
export async function cast(req, env, u) {
  const kam = u.searchParams.get('kam') || '', od = u.searchParams.get('od') || '';
  if (!jeTus(kam) || !/^\d+$/.test(od)) throw new Error('Neplatný požadavek');
  const delka = req.headers.get('content-length');
  if (!delka || +delka > 60 * 1024 ** 2) throw new Error('Část souboru je příliš velká.');
  const r = await fetch(kam, { method: 'PATCH', body: req.body, headers: tusH(env, { 'content-type': 'application/offset+octet-stream', 'upload-offset': od, 'content-length': delka }) });
  if (r.status === 204) return { od: +(r.headers.get('upload-offset') || 0) };
  const t = await r.text();
  if (r.status === 200 || r.status === 201) { let a; try { a = JSON.parse(t); } catch { a = {}; } return { soubor: a.asset || a }; }
  throw new Error(`Nahrání do Bufferu selhalo (HTTP ${r.status}) ${txt(t, 200)}`);
}

/* Soubor z brand manuálu (assets/…): funkce ho vezme ze statických souborů a pošle rovnou do Bufferu. */
export const jeZdroj = (c) => typeof c === 'string' && c.length < 300 && !c.includes('..') && /^assets\/[\w\-./ ]+\.(mp4|mov|m4v|webm|jpe?g|png|webp)$/i.test(c);
export async function zWebu(env, u, d) {
  const cesta = String(d?.cesta || '');
  if (!jeZdroj(cesta) || !env.ASSETS) throw new Error('Tento soubor z brand manuálu nejde převzít.');
  const r = await env.ASSETS.fetch(new Request(new URL('/' + cesta.split('/').map(encodeURIComponent).join('/'), u.origin), { headers: { 'accept-encoding': 'identity' } }));
  if (!r.ok) throw new Error(`Soubor v brand manuálu nebyl nalezen (HTTP ${r.status}).`);
  /* Velikost hlavička někdy nemá: pak se soubor načte celý (v brand manuálu jsou soubory do 25 MiB). */
  let delka = +(r.headers.get('content-length') || 0), telo = r.body;
  if (!delka || r.headers.get('content-encoding')) { telo = await r.arrayBuffer(); delka = telo.byteLength; }
  if (!delka) throw new Error('Soubor v brand manuálu je prázdný.');
  const { kam } = await zalozit(env, { velikost: delka, jmeno: cesta.split('/').pop() });
  const p = await fetch(kam, { method: 'PATCH', body: telo, headers: tusH(env, { 'content-type': 'application/offset+octet-stream', 'upload-offset': '0', 'content-length': String(delka) }) });
  const t = await p.text();
  if (p.status !== 200 && p.status !== 201) throw new Error(`Předání souboru do Bufferu selhalo (HTTP ${p.status}) ${txt(t, 200)}`);
  let a; try { a = JSON.parse(t); } catch { a = {}; }
  return { soubor: a.asset || a };
}

/* ---- Stav příspěvků v Bufferu ----
 * st: plan = naplánováno, ok = zveřejňuje se, pub = zveřejněno, kon = koncept, err = chyba, smaz = smazáno v Bufferu.
 * Nehotové stavy (plan, ok, kon) se při zobrazení ověří v Bufferu, nejvýš jednou za minutu. */
const HOTOVO = new Set(['pub', 'err', 'smaz']);
const vychozi = (kdy) => (kdy === 'planovat' ? 'plan' : kdy === 'koncept' ? 'kon' : 'ok');
const POSLEDNI = {};
/* Každý příspěvek zvlášť: smazaný příspěvek vrací chybu, která by v hromadném dotazu zneplatnila i ostatní.
 * Výsledek: objekt příspěvku, null = v Bufferu už není, chybí = nepodařilo se zjistit. */
async function stavyPostu(env, ids) {
  const out = {};
  await Promise.all(ids.slice(0, 60).map(async (id) => {
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + klic(env) }, body: JSON.stringify({ query: 'query($i:PostId!){post(input:{id:$i}){id status dueAt sentAt externalLink}}', variables: { i: id } }) });
      const d = await r.json().catch(() => null);
      if (d?.data?.post) out[id] = d.data.post;
      else if (d?.errors?.some((e) => /not.?found|does not exist|no post/i.test((e.message || '') + ' ' + (e.extensions?.code || '')))) out[id] = null;
    } catch { /* zkusí se příště */ }
  }));
  return out;
}
/* Souhrn za všechny sítě jednoho odeslání. */
function souhrn(puvodni, stavy) {
  const x = stavy.filter((v) => v !== undefined);
  if (!x.length) return { st: puvodni };
  const zive = x.filter(Boolean);
  if (!zive.length) return { st: 'smaz' };
  const S = zive.map((p) => p.status), cas = zive.map((p) => p.sentAt).filter(Boolean).sort().pop();
  if (S.includes('error')) return { st: 'err' };
  if (S.every((t) => t === 'sent')) return { st: 'pub', zv: cas };
  if (S.includes('scheduled')) return { st: 'plan', na: zive.map((p) => p.dueAt).filter(Boolean).sort()[0] };
  if (S.includes('sending') || S.includes('sent')) return { st: 'ok' };
  if (S.every((t) => t === 'draft')) return { st: 'kon' };
  return { st: puvodni };
}
async function obnovit(env, polozky, vynutit, jmeno = 'x') {
  /* polozky: [{ids:[...], st}] – doplní st/kdy/na, vrátí true, když se něco změnilo */
  const cekaji = polozky.filter((p) => p.ids?.length && !HOTOVO.has(p.st));
  if (!cekaji.length || (!vynutit && Date.now() - (POSLEDNI[jmeno] || 0) < 60e3)) return false;
  POSLEDNI[jmeno] = Date.now();
  const stavy = await stavyPostu(env, [...new Set(cekaji.flatMap((p) => p.ids))]);
  let zmena = false;
  for (const p of cekaji) {
    const n = souhrn(p.st, p.ids.map((id) => (id in stavy ? stavy[id] : undefined)));
    if (n.st !== p.st || (n.zv && n.zv !== p.zv) || (n.na && n.na !== p.na)) { Object.assign(p, n); zmena = true; }
  }
  return zmena;
}

/* Co už z brand manuálu vyšlo: KV pz:<cesta>, údaje v metadatech (posledních 4 odeslání). */
export async function publikovano(env) {
  const out = {}, klice = []; let cursor;
  if (!env.KV) return out;
  do { const r = await env.KV.list({ prefix: 'pz:', cursor }); for (const k of r.keys) if (k.metadata?.z) { out[k.name.slice(3)] = k.metadata.z; klice.push(k.name); } cursor = r.list_complete ? null : r.cursor; } while (cursor);
  for (const z of Object.values(out)) for (const e of z) if (!e.st) e.st = e.k === 'plan' ? 'plan' : e.k === 'kon' ? 'kon' : 'ok';
  /* Starší záznamy bez čísel příspěvků: doplní se z historie podle času odeslání. */
  await Promise.all(Object.values(out).flat().filter((e) => !e.ids && !HOTOVO.has(e.st)).map(async (e) => { const h = await env.KV.get('h:' + String(1e13 - e.cas).padStart(13, '0'), 'json'); if (h) e.ids = h.vysledky.filter((v) => v.ok && v.id).map((v) => v.id); }));
  try {
    const vse = Object.values(out).flat();
    if (await obnovit(env, vse, false, 'pz')) await Promise.all(klice.map((k) => env.KV.put(k, '1', { metadata: { z: out[k.slice(3)] } })));
  } catch { /* Buffer nedostupný: ukáže se poslední známý stav */ }
  for (const c of Object.keys(out)) { out[c] = out[c].filter((e) => e.st !== 'smaz'); if (!out[c].length) delete out[c]; }
  return out;
}
async function zapsatZdroj(env, cesta, zaznam) {
  if (!env.KV || !jeZdroj(cesta)) return;
  const v = zaznam.vysledky.filter((x) => x.ok);
  if (!v.length) return;
  const k = 'pz:' + cesta, stary = await env.KV.getWithMetadata(k);
  const z = [{ cas: zaznam.cas, k: vychozi(zaznam.kdy), st: vychozi(zaznam.kdy), na: zaznam.planovano, s: v.map((x) => x.sit), ids: v.map((x) => x.id).filter(Boolean) }, ...((stary.metadata && stary.metadata.z) || [])].slice(0, 4);
  await env.KV.put(k, '1', { metadata: { z } });
  return z;
}

/* ---- Publikace ---- */
const REZIMY = { hned: 'shareNow', fronta: 'addToQueue', planovat: 'customScheduled', koncept: 'addToQueue' };
function metadata(sit, d, video) {
  const reel = d.format !== 'klasicke';
  if (sit === 'instagram') return { instagram: { type: video ? 'reel' : 'post', shouldShareToFeed: true } };
  if (sit === 'facebook') return { facebook: { type: video && reel ? 'reel' : 'post' } };
  if (sit === 'youtube') return { youtube: { title: txt(d.yt?.nazev, 100), categoryId: String(d.yt?.kategorie || '28'), privacy: ['public', 'unlisted', 'private'].includes(d.yt?.viditelnost) ? d.yt.viditelnost : 'public', type: reel ? 'short' : 'regularVideo', notifySubscribers: true, madeForKids: false } };
  return null;
}
const CREATE = 'mutation($i:CreatePostInput!){createPost(input:$i){__typename ... on PostActionSuccess{post{id status dueAt}} ... on MutationError{message}}}';
export async function publikovat(env, d) {
  if (!d || typeof d !== 'object') throw new Error('Neplatný požadavek');
  const rezim = REZIMY[d.kdy] ? d.kdy : 'hned';
  const soubory = Array.isArray(d.soubory) ? d.soubory.filter((s) => s && /^[\w-]{6,64}$/.test(s.id) && ['image', 'video'].includes(s.typ)).slice(0, 10) : [];
  const video = soubory.find((s) => s.typ === 'video');
  if (video && soubory.length > 1) throw new Error('Video se posílá samostatně, bez dalších souborů.');
  d.soubory = soubory;
  let dueAt;
  if (rezim === 'planovat') {
    const t = Date.parse(d.cas);
    if (!Number.isFinite(t) || t < Date.now() + 60e3) throw new Error('Čas zveřejnění musí být v budoucnosti.');
    dueAt = new Date(t).toISOString();
  }
  const zname = new Map((await kanaly(env)).map((c) => [c.id, c]));
  const cil = (Array.isArray(d.kanaly) ? d.kanaly : []).map((id) => zname.get(id)).filter(Boolean);
  if (!cil.length) throw new Error('Vyberte alespoň jednu síť.');
  const assets = video ? [{ video: { id: video.id, ...(typeof d.nahled === 'number' && d.nahled >= 0 ? { metadata: { thumbnailOffset: Math.round(d.nahled) } } : {}) } }] : soubory.map((s) => ({ image: { id: s.id } }));

  const vysledky = await Promise.all(cil.map(async (c) => {
    const text = txt(d.texty?.[c.sit] ?? d.text, LIMITY[c.sit]);
    const z = { kanal: c.id, sit: c.sit, nazev: c.nazev };
    if (c.odpojeny) return { ...z, ok: false, chyba: 'Kanál je v Bufferu odpojený.' };
    if (c.sit === 'instagram' && !assets.length) return { ...z, ok: false, chyba: 'Instagram potřebuje fotku nebo video.' };
    if (c.sit === 'youtube' && !video) return { ...z, ok: false, chyba: 'YouTube potřebuje video.' };
    if (c.sit === 'youtube' && !txt(d.yt?.nazev, 100).trim()) return { ...z, ok: false, chyba: 'Chybí název videa pro YouTube.' };
    if (!text.trim() && !assets.length) return { ...z, ok: false, chyba: 'Chybí text i soubor.' };
    const vstup = { channelId: c.id, text, schedulingType: 'automatic', mode: REZIMY[rezim], assets, ...(dueAt ? { dueAt } : {}), ...(rezim === 'koncept' ? { saveToDraft: true } : {}) };
    const m = metadata(c.sit, d, !!video); if (m) vstup.metadata = m;
    if (d.komentar && ['instagram', 'facebook'].includes(c.sit)) vstup.metadata = { ...(vstup.metadata || {}), [c.sit]: { ...((vstup.metadata || {})[c.sit] || {}), firstComment: txt(d.komentar, 2000) } };
    try {
      const r = (await gql(env, CREATE, { i: vstup })).createPost;
      if (r.__typename === 'PostActionSuccess') return { ...z, ok: true, id: r.post.id, stav: r.post.status, kdy: r.post.dueAt };
      return { ...z, ok: false, chyba: r.message || r.__typename };
    } catch (e) { return { ...z, ok: false, chyba: e.message }; }
  }));

  const ted = Date.now();
  const zaznam = { cas: ted, kdy: rezim, st: vychozi(rezim), planovano: dueAt || null, text: txt(d.text, 280), soubor: video ? 'video' : soubory.length ? `${soubory.length}× foto` : 'jen text', nahled: /^https:\/\//.test(d.nahledUrl || '') ? txt(d.nahledUrl, 500) : '', vysledky: vysledky.map(({ sit, nazev, ok, chyba, id }) => ({ sit, nazev, ok, chyba, id })), ...(jeZdroj(d.zdroj) ? { zdroj: d.zdroj, nazevZdroje: txt(d.nazevZdroje, 120) } : {}) };
  if (env.KV) await env.KV.put('h:' + String(1e13 - ted).padStart(13, '0'), JSON.stringify(zaznam), { expirationTtl: 400 * 86400 });
  FRONTA = null;
  const z = zaznam.zdroj ? await zapsatZdroj(env, zaznam.zdroj, zaznam) : null;
  return { vysledky, ...(z ? { zdroj: zaznam.zdroj, publikovano: z } : {}) };
}
/* Fronta Bufferu: kolik příspěvků je naplánováno, limit tarifu a kdy půjde naplánovat další kampaň na všechny sítě. */
let FRONTA = null;
export async function fronta(env, vynutit) {
  if (!vynutit && FRONTA && Date.now() - FRONTA.t < 60e3) return FRONTA.d;
  const org = await organizace(env);
  let limit = +(env.BUFFER_LIMIT || 0);
  if (!limit) { try { const a = await gql(env, 'query{account{organizations{id limits{scheduledPosts}}}}'); limit = a.account.organizations.find((o) => o.id === org)?.limits?.scheduledPosts || 10; } catch { limit = 10; } }
  const d = await gql(env, 'query($i:PostsInput!){posts(first:100,input:$i){edges{node{id dueAt channelService}}}}', { i: { organizationId: org, filter: { status: ['scheduled'] }, sort: [{ field: 'dueAt', direction: 'asc' }] } });
  const plan = d.posts.edges.map((e) => e.node).filter((p) => p.dueAt).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const site = (await kanaly(env)).filter((c) => !c.odpojeny).length || 1;
  const volno = Math.max(0, limit - plan.length), chybi = Math.max(0, site - volno);
  const out = { limit, naplanovano: plan.length, volno, site, plna: volno < site, odKdy: chybi ? plan[chybi - 1]?.dueAt || null : null, nejblizsi: plan[0]?.dueAt || null };
  FRONTA = { t: Date.now(), d: out };
  return out;
}

export async function historie(env, vynutit) {
  if (!env.KV) return [];
  const r = await env.KV.list({ prefix: 'h:', limit: 30 });
  const zaznamy = (await Promise.all(r.keys.map(async (k) => { const z = await env.KV.get(k.name, 'json'); if (z) { z._k = k.name; z.st = z.st || vychozi(z.kdy); z.ids = z.vysledky.filter((v) => v.ok && v.id).map((v) => v.id); } return z; }))).filter(Boolean);
  try {
    const pred = zaznamy.map((z) => z.st + (z.zv || '') + (z.planovano || ''));
    if (await obnovit(env, zaznamy, vynutit, 'h')) await Promise.all(zaznamy.filter((z, i) => pred[i] !== z.st + (z.zv || '') + (z.planovano || '')).map(({ _k, ids, ...z }) => env.KV.put(_k, JSON.stringify(z), { expirationTtl: 400 * 86400 })));
  } catch { /* Buffer nedostupný */ }
  return zaznamy.map(({ _k, ids, ...z }) => z);
}

