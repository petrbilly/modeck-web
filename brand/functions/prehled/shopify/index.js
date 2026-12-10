/* Propojení obchodu Shopify pro kartu Objednávky (jen po přihlášení do brand manuálu). */
import { shopifyStart, shopifyPripraveno } from '../../../lib/shopify.js';
import { html } from '../../../lib/spolecne.js';
export const onRequestGet = ({ request, env }) => shopifyPripraveno(env) ? shopifyStart(request, env)
  : html('<!doctype html><meta charset="utf-8"><p style="font:17px Inter,Arial;margin:40px">Chybí SHOPIFY_CLIENT_ID (wrangler.toml) nebo secret SHOPIFY_CLIENT_SECRET v Cloudflare.</p>', 503);
