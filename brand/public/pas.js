/* Úvod brand manuálu: pás s nejdůležitějšími čísly z Přehledu webu (mezi hlavičkou a „Co tu najdeš“).
   Stránka je veřejná, čísla jdou jen z /prehled/api/* a ta hlídá přihlášení (functions/_middleware.js).
   Nepřihlášený vidí jen odkaz na přihlášení. První dotaz (weby) ověří přihlášení, až pak jdou ostatní. */
(function () {
  'use strict';
  var el = document.getElementById('pas'); if (!el) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cz = function (n) { return Math.round(n || 0).toLocaleString('cs-CZ'); }, kc = function (n) { return cz(n) + ' Kč'; };
  var tvar = function (n, a, b, c) { return cz(n) + ' ' + (n === 1 ? a : n > 1 && n < 5 ? b : c); };
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  var D = +ls('modeck:pas:dni') === 7 ? 7 : 28, beh = 0;
  var T = [['obj', 'Objednávky', 's-hsh'], ['web', 'Lidé na webech', 's-hwe'], ['esh', 'E-shop', 's-hga'], ['rek', 'Reklamy', 's-hrk'], ['for', 'Formuláře', 's-hfo'], ['kom', 'Čeká na odpověď', 's-hss']];

  function delta(a, b, obracene) {
    if (b == null || !isFinite(a) || !isFinite(b)) return '';
    if (!b) return a ? '<i class="up">nové</i>' : '';
    var p = Math.round((a - b) / b * 100); if (!p) return '';
    return '<i class="' + ((obracene ? p < 0 : p > 0) ? 'up' : 'dn') + '">' + (p > 0 ? '+' : '') + cz(p) + ' %</i>';
  }
  function api(c) {
    return fetch('/prehled/api/' + c, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status === 401) { var e = new Error('Přihlášení vypršelo'); e.login = true; throw e; }
      return r.json().catch(function () { throw new Error('Data teď nejdou načíst'); }).then(function (d) { if (!r.ok || d.chyba) throw new Error(d.chyba || 'Chyba ' + r.status); return d; });
    });
  }
  function odhlaseny() {
    ls('modeck:pas:ano', '0');
    el.innerHTML = '<div class="pas-in pas-lo"><span><b>Statistiky webu</b> Objednávky, návštěvy a reklamy uvidíš po přihlášení.</span><a class="pas-cta" href="/prehled/">Přihlásit se →</a></div>';
  }
  function kostra() {
    var q = '/prehled/?dni=' + D;
    el.innerHTML = '<div class="pas-in"><div class="pas-h"><h2>Jak se nám daří</h2><div class="pas-seg" role="group" aria-label="Období">' +
      [7, 28].map(function (d) { return '<button type="button" data-d="' + d + '" aria-pressed="' + (d === D) + '">' + d + ' dní</button>'; }).join('') +
      '</div><a class="pas-cta" href="' + q + '">Všechny analýzy →</a></div><div class="pas-g">' +
      T.map(function (t) { return '<a class="pas-k ceka" id="pas-' + t[0] + '" href="' + q + '#' + t[2] + '"><small>' + t[1] + '<em aria-hidden="true">→</em></small><b>…</b><span>&nbsp;</span></a>'; }).join('') + '</div></div>';
  }
  function dl(id, b, s) { var k = document.getElementById('pas-' + id); if (!k) return; k.classList.remove('ceka'); k.querySelector('b').innerHTML = b; k.querySelector('span').innerHTML = s; }

  function nacti() {
    var ja = ++beh, plati = function (f) { return function (d) { if (ja === beh) f(d); }; };
    var chyba = function (id) { return plati(function (e) { if (e.login) odhlaseny(); else dl(id, '–', esc(e.message).slice(0, 80)); }); };
    api('weby?dni=' + D).then(plati(function (d) {
      if (ls('modeck:pas:ano') !== '1') ls('modeck:pas:ano', '1');
      if (!document.getElementById('pas-web')) kostra();
      var l = function (w) { return cz(((d.ted || {})[w] || {}).l); };
      dl('web', cz(d.lide.ted) + delta(d.lide.ted, d.lide.pred), 'e-shop ' + l('modeck.cz') + ' · web ' + l('web.modeck.cz') + ' · bio ' + l('bio.modeck.cz'));
      ostatni();
    })).catch(plati(function (e) {
      if (e.login) return odhlaseny();
      if (!document.getElementById('pas-web')) return; /* neznámý návštěvník: zůstane řádek s přihlášením */
      dl('web', '–', esc(e.message).slice(0, 80)); ostatni();
    }));

    function ostatni() {
      var shop = null, rek = null;
      var reklamy = function () {
        if (!rek) return;
        var s = function (k) { return ['meta', 'google'].reduce(function (a, x) { var r = rek[x]; return a + (r && !r.chyba && !r.nastavit && r[k] ? r[k].utrata || 0 : 0); }, 0); };
        var u = s('ted'), n = shop ? shop.ted.pocet : 0, ch = ['meta', 'google'].filter(function (x) { return rek[x] && rek[x].chyba; }).map(function (x) { return x === 'meta' ? 'Meta' : 'Google'; });
        dl('rek', kc(u) + (ch.length ? '' : delta(u, s('pred'), true)), ch.length ? 'bez dat: ' + ch.join(', ') : !u ? 'nic neutrácíme' : !shop ? 'útrata' : n ? kc(u / n) + ' na objednávku' : 'zatím bez objednávek');
      };
      api('shopify?dni=' + D).then(plati(function (d) {
        if (d.nastavit) return dl('obj', '–', 'Shopify není propojený');
        shop = d; dl('obj', cz(d.ted.pocet) + (d.pred ? delta(d.ted.pocet, d.pred.pocet) : ''), 'tržby ' + kc(d.ted.trzby)); reklamy();
      })).catch(chyba('obj'));
      api('reklamy?dni=' + D).then(plati(function (d) { rek = d; reklamy(); })).catch(chyba('rek'));
      api('ga?dni=' + D).then(plati(function (d) {
        if (d.nastavit) return dl('esh', '–', 'Google Analytics nepropojené');
        var t = d.souhrn.ted || [0], p = d.souhrn.pred || [], u = (d.udalosti || {}).ted || {};
        dl('esh', cz(t[0]) + delta(t[0], p[0]), 'návštěvníků · ' + cz(u.add_to_cart) + ' do košíku');
      })).catch(chyba('esh'));
      api('formulare?dni=' + D).then(plati(function (d) {
        var n = (d.dny || []).reduce(function (a, x) { return a + x.n; }, 0), nv = (d.celkem || {}).nevyrizeno || 0;
        dl('for', cz(n), nv ? '<mark>nevyřízeno ' + cz(nv) + '</mark>' : 'vše vyřízeno');
      })).catch(chyba('for'));
      api('komunikace').then(plati(function (d) {
        var ch = 0, c = function (co) { var n = 0, o = d[co] || {}; Object.keys(o).forEach(function (s) { if (o[s].chyba) ch++; (o[s].polozky || []).forEach(function (x) { if (!x.odpovezeno && !x.vyrizeno) n++; }); }); return n; };
        var k = c('komentare'), z = c('zpravy');
        dl('kom', k + z ? '<mark>' + cz(k + z) + '</mark>' : '0', k + z ? tvar(k, 'komentář', 'komentáře', 'komentářů') + ' · ' + tvar(z, 'zpráva', 'zprávy', 'zpráv') : ch ? 'některá síť neodpověděla' : 'všem jsme odpověděli');
      })).catch(chyba('kom'));
    }
  }

  el.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-d]'); if (!b || +b.dataset.d === D) return;
    D = +b.dataset.d; ls('modeck:pas:dni', String(D)); kostra(); nacti();
    el.querySelector('button[data-d="' + D + '"]').focus();
  });
  if (ls('modeck:pas:ano') === '1') kostra(); else odhlaseny();
  nacti();
})();
