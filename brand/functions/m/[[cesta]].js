/* Soubory pro sítě: /m/<klíč v R2>?e=<platnost>&s=<podpis>. Veřejné jen s platným podpisem (Instagram a Facebook
 * si video a fotky stahují sami). Podporuje Range, aby šlo video stahovat po částech. */
import { overitMedia, jeKlic } from '../../lib/pub/zaklad.js';

export async function onRequest({ request: req, env, params }) {
  if (!['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 405 });
  const u = new URL(req.url), klic = (params.cesta || []).map(decodeURIComponent).join('/');
  if (!jeKlic(klic) || !env.MEDIA || !(await overitMedia(env, klic, u.searchParams.get('e'), u.searchParams.get('s')))) return new Response('Nenalezeno', { status: 404 });
  const o = await env.MEDIA.get(klic, { range: req.headers, onlyIf: req.headers });
  if (!o) return new Response('Nenalezeno', { status: 404 });
  const h = new Headers({ 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'x-robots-tag': 'noindex', etag: o.httpEtag });
  o.writeHttpMetadata(h);
  if (!('body' in o)) return new Response(null, { status: 304, headers: h });
  let status = 200;
  if (o.range && req.headers.has('range')) {
    const r = o.range, od = r.offset ?? (r.suffix != null ? o.size - r.suffix : 0), delka = r.length ?? (r.suffix ?? o.size - od);
    h.set('content-range', `bytes ${od}-${od + delka - 1}/${o.size}`); h.set('content-length', String(delka)); status = 206;
  } else h.set('content-length', String(o.size));
  return new Response(req.method === 'HEAD' ? null : o.body, { status, headers: h });
}
