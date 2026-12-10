import { metaZpet } from '../../../lib/pub/ucty.js';
import { vysledek } from '../../../lib/pub/stranka.js';
export async function onRequestGet({ request, env }) {
  try { const s = await metaZpet(request, env); return vysledek(true, 'Facebook a Instagram propojené', `Stránka <b>${s.nazev}</b>` + (s.ig ? ` a Instagram <b>${s.ig.nazev}</b>.` : '. Instagram ale není ke stránce připojený jako firemní účet – propoj ho v nastavení stránky a zkus to znovu.')); }
  catch (e) { return vysledek(false, 'Propojení se nepovedlo', e.message); }
}
