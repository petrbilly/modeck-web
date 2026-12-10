/* Propojení YouTube kanálu (Google OAuth, stejný klient jako GA). */
import { ytStart, ytPripraveno } from '../../../lib/pub/ucty.js';
import { html } from '../../../lib/spolecne.js';
export const onRequestGet = ({ request, env }) => ytPripraveno(env) ? ytStart(request, env)
  : html('<!doctype html><meta charset="utf-8"><p style="font:17px Inter,Arial;margin:40px">Chybí GA_OAUTH_ID nebo secret GA_OAUTH_SECRET.</p>', 503);
