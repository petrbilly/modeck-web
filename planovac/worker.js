/* modeck-planovac: každé 2 minuty zavolá plánovač publikace v brand manuálu.
 * Nasazení: Cloudflare → Workers & Pages → Create → Worker „modeck-planovac“ → vložit tento kód →
 * Settings → Trigger events → Cron: *\/2 * * * *  (nebo z repozitáře: cd planovac && npx wrangler deploy). */
export default {
  async scheduled(_e, _env, ctx) {
    ctx.waitUntil(fetch('https://brand.modeck.cz/planovac', { method: 'POST', headers: { 'user-agent': 'modeck-planovac' } }).then((r) => r.text()).then((t) => console.log(t)));
  },
  async fetch() { return new Response('modeck-planovac: běží přes cron, ručně nic nedělá.'); }
};
