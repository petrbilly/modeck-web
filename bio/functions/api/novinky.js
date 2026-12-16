// Kontrola: https://bio.modeck.cz/api/novinky – co bio právě bere za poslední video a článek.
import { nactiNovinky } from '../../lib/novinky.js';

export async function onRequestGet(ctx) {
  const d = await nactiNovinky(ctx);
  return new Response(JSON.stringify(d, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
