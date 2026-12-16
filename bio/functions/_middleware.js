// Bio: při každém zobrazení úvodní stránky doplní do statického HTML nejnovější video a článek.
// Statické HTML zůstává zálohou – když YouTube nebo Shopify neodpoví, ukáže se to, co je v index.html.
// Háčky (id a data-n) přidává build_bio.py.
import { nactiNovinky, kratce, stariDni, NOVE_DNI, CERSTVE_DNI } from '../lib/novinky.js';

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  if (ctx.request.method !== 'GET' || !(url.pathname === '/' || url.pathname === '/index.html')) return ctx.next();

  // Bez podmíněných hlaviček: obsah se mění, i když se soubor index.html nezměnil.
  const req = new Request(ctx.request);
  req.headers.delete('if-none-match');
  req.headers.delete('if-modified-since');
  const res = await ctx.next(req);
  if (res.status !== 200 || !(res.headers.get('content-type') || '').includes('text/html')) return res;

  let d;
  try { d = await nactiNovinky(ctx); } catch (e) { return res; }

  const hlavicky = new Headers(res.headers);
  hlavicky.delete('etag');
  hlavicky.delete('last-modified');
  const zaklad = new Response(res.body, { status: 200, headers: hlavicky });

  const v = d.video;
  const c = d.clanek;
  let jineVideo = false;
  let jinyClanek = false;

  // Kolik videí (i Shorts) přibylo za posledních NOVE_DNI dní – číslo v kolečku u ikony YouTube.
  const casy = (d.videa || []).filter((x) => stariDni(x.datum) <= NOVE_DNI).map((x) => x.datum);

  return new HTMLRewriter()
    .on('#yt-kolecko', {
      element(el) {
        if (!casy.length) return;
        el.setAttribute('data-casy', casy.join(','));
        el.setInnerContent(casy.length > 9 ? '9+' : String(casy.length));
        el.removeAttribute('hidden');
      },
    })
    // ===== Video (karta 16 : 9, jen dlouhá videa, ne Shorts) =====
    .on('#novinka-video', {
      element(el) {
        if (!v) return;
        jineVideo = el.getAttribute('data-id') !== v.id;
        if (!jineVideo) return;
        el.setAttribute('data-id', v.id);
        el.setAttribute('href', 'https://youtu.be/' + v.id);
      },
    })
    .on('[data-n="video-obr"]', {
      element(el) {
        if (!jineVideo) return;
        el.setAttribute('src', 'https://i.ytimg.com/vi/' + v.id + '/maxresdefault.jpg');
        el.setAttribute('onerror', "this.onerror=null;this.src='https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg'");
        el.setAttribute('alt', 'Náhled videa: ' + v.nazev);
        el.setAttribute('style', (el.getAttribute('style') || '').replace(/object-position:[^;"]*/, 'object-position: center'));
      },
    })
    .on('[data-n="video-nazev"]', {
      element(el) { if (jineVideo) el.setInnerContent(kratce(v.nazev, 42)); },
    })
    .on('[data-n="video-stitek"]', {
      element(el) { if (v) el.setInnerContent(stariDni(v.datum) <= CERSTVE_DNI ? 'Nové video' : 'Video'); },
    })
    // ===== Článek (štítek vedle ikon) =====
    .on('#novinka-clanek', {
      element(el) {
        if (!c) return;
        const cerstvy = stariDni(c.datum) <= CERSTVE_DNI;
        jinyClanek = el.getAttribute('data-id') !== c.handle;
        el.setAttribute('aria-label', (cerstvy ? 'Nový článek na blogu: ' : 'Článek na blogu: ') + kratce(c.nazev));
        if (!jinyClanek) return;
        el.setAttribute('data-id', c.handle);
        el.setAttribute('href', 'https://modeck.cz/blog/' + encodeURIComponent(c.handle));
      },
    })
    .on('[data-n="clanek-obr"]', {
      element(el) {
        if (!jinyClanek || !c.obrazek) return;
        const u = new URL(c.obrazek);
        u.searchParams.set('width', '96');
        u.searchParams.set('height', '96');
        u.searchParams.set('crop', 'center');
        el.setAttribute('src', u.toString());
      },
    })
    .on('[data-n="clanek-nazev"]', {
      element(el) { if (jinyClanek) el.setInnerContent(kratce(c.nazev, 24)); },
    })
    .on('[data-n="clanek-stitek"]', {
      element(el) { if (c) el.setInnerContent(stariDni(c.datum) <= CERSTVE_DNI ? 'Nový článek' : 'Z blogu'); },
    })
    .on('[data-n="clanek-nove"]', {
      element(el) { if (c && stariDni(c.datum) > CERSTVE_DNI) el.remove(); },
    })
    .transform(zaklad);
}
