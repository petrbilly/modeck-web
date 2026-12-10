import { ytZpet } from '../../../lib/pub/ucty.js';
import { vysledek } from '../../../lib/pub/stranka.js';
export async function onRequestGet({ request, env }) {
  try { const k = await ytZpet(request, env); return vysledek(true, 'YouTube propojený', `Videa půjdou na kanál <b>${k.nazev}</b>.`); }
  catch (e) { return vysledek(false, 'Propojení se nepovedlo', e.message); }
}
