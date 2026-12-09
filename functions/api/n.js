/* Záznam o zobrazené stránce pro „Firmy na webu“ (posílá mereni.js po souhlasu s cookies). Vždy vrací 204. */
import { sber } from '../../lib/firmy.js';

export const onRequestPost = ({ request, env, waitUntil }) => sber(request, env, { waitUntil });
export const onRequest = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
