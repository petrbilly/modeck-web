/* Modeck web – cookie lišta a měření.
   - Meta Pixel (a později GTM) se načte až po souhlasu a jen na web.modeck.cz.
     Na náhledech a lokálně se nic neodesílá, události se vypíší do konzole a window.modeckLog.
   - Klik na Koupit posílá vlastní událost KoupitKlik. Standardní AddToCart ne,
     tu měří až modeck.cz a počítala by se dvakrát.
   - UTM z reklamy se přenáší do odkazu na e-shop. */
(function () {
  'use strict';
  var CFG = {
    pixel: '4045924759045423', // stejný pixel jako modeck.cz
    gtm: '',                   // vlastní GTM pro web.modeck.cz, doplnit (GTM-XXXXXXX)
    host: 'web.modeck.cz',
    zasady: 'https://modeck.cz/zasady-ochrany-a-zpracovani-osobnich-udaju',
    klic: 'modeck-souhlas',
    dni: 180
  };
  var OSTRE = location.hostname === CFG.host;
  var q = new URLSearchParams(location.search);
  var nacteno = false;
  window.modeckLog = [];

  function cti() {
    try {
      var s = JSON.parse(localStorage.getItem(CFG.klic));
      if (s && Date.now() - s.t < CFG.dni * 864e5) return s.v;
    } catch (e) {}
    return null;
  }
  function uloz(v) {
    try { localStorage.setItem(CFG.klic, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }
  var souhlas = cti(); // 'ano' | 'ne' | null

  function nactiMereni() {
    if (nacteno) return;
    nacteno = true;
    if (!OSTRE) { zaznam('PageView', {}); return; }
    /* Statistika návštěv pro brand manuál (Firmy na webu): bez cookies, jen stránka a odkud návštěva přišla. */
    try {
      var r = q.get('utm_source') || (document.referrer ? new URL(document.referrer).hostname : '');
      if (r === location.hostname) r = '';
      if (navigator.sendBeacon && !navigator.webdriver) navigator.sendBeacon('/api/n', JSON.stringify({ s: location.pathname, r: r }));
    } catch (e) {}
    /* Meta Pixel */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('set', 'autoConfig', false, CFG.pixel);
    window.fbq('init', CFG.pixel);
    window.fbq('track', 'PageView');
    if (CFG.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      var g = document.createElement('script');
      g.async = true;
      g.src = 'https://www.googletagmanager.com/gtm.js?id=' + CFG.gtm;
      document.head.appendChild(g);
    }
  }
  function zaznam(nazev, data) {
    window.modeckLog.push({ udalost: nazev, data: data });
    console.info('[měření – náhled, neodesílá se]', nazev, data);
  }
  function udalost(nazev, data) {
    if (souhlas !== 'ano') return;
    if (!OSTRE) { zaznam(nazev, data); return; }
    window.fbq('trackCustom', nazev, data);
    if (CFG.gtm) window.dataLayer.push(Object.assign({ event: nazev }, data));
  }

  /* Odkazy na produkt: UTM z reklamy mají přednost, jinak zůstane výchozí z odkazu. */
  function upravOdkaz(a) {
    var u = new URL(a.href);
    var utm = [];
    q.forEach(function (v, k) { if (/^utm_/.test(k)) utm.push(k); });
    if (utm.length) {
      var misto = u.searchParams.get('utm_content');
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) { u.searchParams.delete(k); });
      utm.forEach(function (k) { u.searchParams.set(k, q.get(k)); });
      if (misto) u.searchParams.set('tlacitko', misto);
    }
    if (souhlas === 'ano' && q.get('fbclid')) u.searchParams.set('fbclid', q.get('fbclid'));
    else u.searchParams.delete('fbclid');
    return u;
  }
  function klik(e) {
    var a = e.target.closest && e.target.closest('a[href*="modeck.cz/produkty/"], a.buy[href*="/cart/"]');
    if (!a || a.getAttribute('aria-disabled') === 'true' || (e.type === 'auxclick' && e.button !== 1)) return;
    var u = upravOdkaz(a);
    a.href = u.href;
    if (souhlas !== 'ano') return;
    udalost('KoupitKlik', { tlacitko: u.searchParams.get('tlacitko') || u.searchParams.get('utm_content') || '' });
    if (e.type === 'click' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault(); // krátce počkat, ať se událost stihne odeslat
      setTimeout(function () { location.href = u.href; }, 250);
    }
  }
  document.addEventListener('click', klik, true);
  document.addEventListener('auxclick', klik, true);

  /* Sekce s výběrem produktu */
  function sledujVyber() {
    var el = document.getElementById('vyber');
    if (!el || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) {
      if (souhlas === 'ano' && es[0].isIntersecting) { io.disconnect(); udalost('ZobrazeniVyberu', {}); }
    }, { rootMargin: '-30% 0px -30% 0px' });
    io.observe(el);
  }

  /* Cookie lišta */
  var lista, odkaz;
  var css = '.ck{position:fixed;z-index:1000;left:16px;right:16px;bottom:16px;max-width:560px;box-sizing:border-box;padding:22px;border-radius:18px;background:#1A1715;border:1px solid #3A322C;color:#E5E5E5;font:400 15px/1.5 Inter,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6)}.ck p{margin:0 0 16px}.ck a{color:#C89D7C}.ck div{display:flex;flex-wrap:wrap;gap:10px}.ck button{flex:1 1 120px;min-height:48px;padding:12px 18px;border-radius:999px;border:1px solid #C89D7C;background:#C89D7C;color:#111;font:600 15px Inter,sans-serif;cursor:pointer}.ck button:focus-visible,.ck-o:focus-visible{outline:3px solid #fff;outline-offset:2px}.ck-o{display:block;width:100%;padding:16px;border:0;background:#0D0C0B;color:#A3A3A3;font:400 13px Inter,sans-serif;text-decoration:underline;cursor:pointer}.ck[hidden]{display:none}';
  function rozhodni(v) {
    var drive = souhlas;
    souhlas = v;
    uloz(v);
    lista.hidden = true;
    if (v === 'ano') { nactiMereni(); return; }
    if (drive === 'ano') { // odvolání souhlasu
      ['_fbp', '_fbc'].forEach(function (c) { document.cookie = c + '=; Max-Age=0; path=/; domain=.modeck.cz'; });
      location.reload();
    }
  }
  function start() {
    var st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    lista = document.createElement('section');
    lista.className = 'ck';
    lista.setAttribute('aria-label', 'Nastavení cookies');
    lista.innerHTML = '<p>Pomůžeš nám poznat, které reklamy fungují? Povol nám marketingové cookies od Mety (Facebook a Instagram) a anonymní statistiku návštěv. Bez nich web funguje úplně stejně. <a href="' + CFG.zasady + '" target="_blank" rel="noopener">Více o zpracování údajů</a></p><div><button type="button" data-v="ne">Odmítnout</button><button type="button" data-v="ano">Povolit</button></div>';
    lista.hidden = souhlas !== null;
    lista.addEventListener('click', function (e) {
      var v = e.target.getAttribute('data-v');
      if (v) rozhodni(v);
    });
    document.body.appendChild(lista);
    odkaz = document.createElement('button');
    odkaz.type = 'button';
    odkaz.className = 'ck-o';
    odkaz.textContent = 'Nastavení cookies';
    odkaz.addEventListener('click', function () { lista.hidden = false; lista.querySelector('button').focus(); });
    document.body.appendChild(odkaz);
    if (souhlas === 'ano') nactiMereni();
    sledujVyber();
  }
  start();
})();
