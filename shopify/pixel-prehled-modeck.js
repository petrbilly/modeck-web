// Modeck – počítadlo pro brand.modeck.cz/prehled (vlastní pixel v Shopify)
// Vložit do: Shopify admin → Nastavení → Zákaznické události → Přidat vlastní pixel („Prehled Modeck“).
// Posílá zobrazení stránek, vstup do pokladny a dokončený nákup na web.modeck.cz/api/n.
// Nic neukládá do zařízení, IP adresa se neukládá (jen síťový blok a firma, viz lib/firmy.js v repu modeck-web).
// Poznámka: na Hydrogen storefrontu chodí „page_viewed“ jen tehdy, když ho aplikace posílá do Shopify;
// pokladna a nákup chodí vždy (stránky pokladny hostuje Shopify).

const N = 'https://web.modeck.cz/api/n';

function odkud(ctx) {
  try {
    const q = new URLSearchParams(ctx.document.location.search || '');
    if (q.get('utm_source')) return q.get('utm_source');
    const r = ctx.document.referrer ? new URL(ctx.document.referrer).hostname : '';
    return /(^|\.)modeck\.cz$|myshopify\.com$/.test(r) ? '' : r;
  } catch (e) { return ''; }
}

function posli(event, akce, stranka) {
  try {
    const ctx = event.context || {};
    const body = JSON.stringify({ w: 'modeck.cz', a: akce, s: (stranka || ctx.document.location.pathname || '/').slice(0, 200), r: odkud(ctx) });
    fetch(N, { method: 'POST', body, keepalive: true, mode: 'no-cors', credentials: 'omit' });
  } catch (e) {}
}

// Stránky pokladny se nepočítají jako zobrazení, mají vlastní akci „pokladna“.
analytics.subscribe('page_viewed', (event) => {
  const p = (event.context && event.context.document && event.context.document.location.pathname) || '';
  if (!/^\/checkouts?\b|^\/\d+\/checkouts|\/thank[_-]?you/.test(p)) posli(event, '', '');
});
analytics.subscribe('checkout_started', (event) => posli(event, 'pokladna', '/pokladna'));
analytics.subscribe('checkout_completed', (event) => posli(event, 'nakup', '/nakup'));
