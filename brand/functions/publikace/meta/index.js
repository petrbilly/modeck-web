/* Propojení Facebook stránky a Instagramu (Meta OAuth). */
import { metaStart, metaPripraveno } from '../../../lib/pub/ucty.js';
import { html } from '../../../lib/spolecne.js';
export const onRequestGet = ({ request, env }) => metaPripraveno(env) ? metaStart(request, env)
  : html('<!doctype html><meta charset="utf-8"><p style="font:17px Inter,Arial;margin:40px">Chybí META_APP_ID (brand/wrangler.toml) nebo secret META_APP_SECRET v Cloudflare → modeck-brand.</p>', 503);
