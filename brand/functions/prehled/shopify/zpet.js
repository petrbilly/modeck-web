import { shopifyZpet } from '../../../lib/shopify.js';
import { html } from '../../../lib/spolecne.js';
const str = (ok, t) => html(`<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shopify</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4F1;font:400 17px/1.5 Inter,Arial,sans-serif;color:#111;padding:20px"><div style="max-width:440px;background:#fff;border:1px solid #E4DED7;border-radius:22px;padding:32px"><h1 style="font:600 28px/1.1 Inter,Arial;margin:0 0 10px">${ok ? 'Shopify propojený' : 'Propojení se nepovedlo'}</h1><p style="color:#5A5550;margin:0 0 20px">${String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])}</p><a href="/prehled/" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#C89D7C;color:#111;text-decoration:none;font-weight:600">Zpět na Přehled</a></div></body></html>`, ok ? 200 : 400);
export async function onRequestGet({ request, env }) {
  try { const s = await shopifyZpet(request, env); return str(true, `Přehled teď čte objednávky z obchodu ${s} a SEO může zapisovat popisy, titulky a popisky fotek (jen po tvém kliknutí). Přístup se sám obnovuje.`); }
  catch (e) { return str(false, e.message); }
}
