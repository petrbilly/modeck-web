/* Zvoneček u loga v levém menu brand manuálu (na mobilu v horní liště): žádosti pomocníků o přístup do interní části.
 * Ukáže se jen Petrovi – po přihlášení hlavním heslem dostane prohlížeč příznak modeck_spravce=1
 * (bez tajemství, skutečné oprávnění hlídá API /prehled/api/pristupy). Ostatní návštěvníci nic nenačítají. */
(function () {
  if (!/(?:^|; )modeck_spravce=1/.test(document.cookie)) return;
  var API = '/prehled/api/pristupy', d = null, otevreno = false, potvrd = {};

  var css = document.createElement('style');
  css.textContent = [
    '.zv{position:absolute;top:18px;right:12px;z-index:60;font-family:Inter,system-ui,sans-serif;color:#111}.zv *{box-sizing:border-box}',
    '.mnu-top .zv{position:static;margin:0 10px 0 auto}.mnu-top .zv .zv-b{display:grid;padding:0;min-height:0;gap:0;width:40px;height:40px;border:1px solid #E4DED7;border-radius:50%;background:#fff}',
    '.zv-b{position:relative;width:40px;height:40px;border-radius:50%;border:1px solid #E4DED7;background:#fff;display:grid;place-items:center;cursor:pointer;color:#111}',
    '.zv-b:hover{border-color:#C89D7C;background:#F4F0EB}.zv-b svg{width:20px;height:20px}',
    '.zv-b.ma svg{animation:zvh 1.2s ease 2;transform-origin:50% 8%}@keyframes zvh{0%,100%{transform:rotate(0)}20%{transform:rotate(14deg)}40%{transform:rotate(-12deg)}60%{transform:rotate(8deg)}80%{transform:rotate(-4deg)}}',
    '.zv-n{position:absolute;top:-5px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#B4443A;color:#fff;font:600 11px/16px Inter,sans-serif;text-align:center;border:2px solid #fff}',
    '.zv-p{position:fixed;top:72px;left:16px;z-index:70;width:min(400px,calc(100vw - 28px));max-height:calc(100vh - 96px);overflow:auto;background:#fff;border:1px solid #E4DED7;border-radius:18px;box-shadow:0 24px 60px rgba(17,17,17,.16);padding:18px}',
    '.zv-p h2{font:600 18px/1.2 "Inter Tight",Inter,sans-serif;margin:0 0 4px;letter-spacing:-.01em}',
    '.zv-p h3{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#8C8680;margin:18px 0 8px}',
    '.zv-s{color:#6B6660;font-size:13.5px;margin:0}',
    '.zv-k{border:1px solid #E4DED7;border-radius:14px;padding:12px 14px;margin-bottom:8px;font-size:14px}',
    '.zv-k b{font-weight:600}.zv-k .m{color:#6B6660;font-size:13px;word-break:break-all}.zv-k .po{margin:6px 0 0;padding:8px 10px;background:#F6F4F1;border-radius:10px;font-size:13px;color:#3F3A35}',
    '.zv-a{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}',
    '.zv-a button,.zv-c{font:600 13px Inter,sans-serif;min-height:36px;padding:0 14px;border-radius:999px;cursor:pointer;border:1px solid #D9D4CE;background:#fff;color:#111}',
    '.zv-a button.h{background:#C89D7C;border-color:#C89D7C}.zv-a button.h:hover{background:#D9B293}.zv-a button:hover{border-color:#111}',
    '.zv-a button.r{color:#B4443A}.zv-a button:disabled{opacity:.5;cursor:default}',
    '.zv-i{font-size:13px;margin-top:8px;color:#2F6B3A}.zv-i.e{color:#B4443A}.zv-i input{width:100%;margin-top:6px;font:12px ui-monospace,monospace;padding:8px;border:1px solid #D9D4CE;border-radius:8px}',
    '.zv-o{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px;color:#6B6660}.zv-o code{flex:1;font:12.5px ui-monospace,monospace;background:#F6F4F1;padding:8px 10px;border-radius:8px;color:#111;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.zv :focus-visible{outline:3px solid #C89D7C;outline-offset:2px}',
    '@media (max-width:900px){.zv-p{top:68px;left:14px;right:14px;width:auto}}',
    '@media (prefers-reduced-motion:reduce){.zv-b.ma svg{animation:none}}'
  ].join('');
  document.head.appendChild(css);

  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  var el = document.createElement('div');
  el.className = 'zv';
  el.innerHTML = '<button type="button" class="zv-b" aria-expanded="false" aria-controls="zv-p">' + BELL + '</button><div class="zv-p" id="zv-p" role="dialog" aria-label="Žádosti o přístup" hidden></div>';
  var mnu = document.querySelector('.mnu'), top = document.querySelector('.mnu-top');
  if (!mnu) return;
  var uzky = matchMedia('(max-width:900px)');
  var umisti = function () { if (uzky.matches && top) top.insertBefore(el, top.querySelector('button')); else mnu.appendChild(el); };
  umisti(); uzky.addEventListener('change', umisti);
  var btn = el.querySelector('.zv-b'), panel = el.querySelector('.zv-p');

  var e = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var kdy = function (iso) {
    if (!iso) return '';
    var m = Math.round((Date.now() - new Date(iso)) / 6e4);
    if (m < 1) return 'právě teď'; if (m < 60) return 'před ' + m + ' min';
    var h = Math.round(m / 60); if (h < 24) return 'před ' + h + ' h';
    return new Date(iso).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });
  };

  function nacti() {
    return fetch(API, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (x) {
        if (!x) { el.hidden = true; return; } /* nepřihlášen nebo není Petr */
        el.hidden = false; d = x; vykresli();
      }).catch(function () {});
  }

  function vykresli() {
    var n = d.ceka.length;
    btn.classList.toggle('ma', n > 0);
    btn.setAttribute('aria-label', n ? 'Žádosti o přístup: ' + n + ' čeká na schválení' : 'Žádosti o přístup');
    var s = btn.querySelector('.zv-n');
    if (n) { if (!s) { s = document.createElement('span'); s.className = 'zv-n'; s.setAttribute('aria-hidden', 'true'); btn.appendChild(s); } s.textContent = n; }
    else if (s) s.remove();
    if (!otevreno) return;
    var odkaz = location.origin + '/prihlaseni/zadost', h = '<h2>Přístupy pro pomocníky</h2><p class="zv-s">Kdo má vlastní přístup do Přehledu a Publikace.</p>';
    h += '<h3>Čeká na schválení' + (n ? ' · ' + n : '') + '</h3>';
    if (!n) h += '<p class="zv-s">Nikdo nečeká.</p>';
    d.ceka.forEach(function (x) {
      h += '<div class="zv-k" data-id="' + x.id + '"><b>' + e(x.jmeno) + '</b> <span class="zv-s">· ' + kdy(x.vytvoreno) + '</span><div class="m">' + e(x.email) + '</div>' +
        (x.poznamka ? '<p class="po">' + e(x.poznamka) + '</p>' : '') +
        '<div class="zv-a"><button class="h" data-a="schvalit">Schválit a poslat e-mail</button><button class="r" data-a="zamitnout">' + (potvrd[x.id + 'zamitnout'] ? 'Opravdu zamítnout?' : 'Zamítnout') + '</button></div><div class="zv-v"></div></div>';
    });
    h += '<h3>Mají přístup' + (d.schvaleni.length ? ' · ' + d.schvaleni.length : '') + '</h3>';
    if (!d.schvaleni.length) h += '<p class="zv-s">Zatím nikdo.</p>';
    d.schvaleni.forEach(function (x) {
      h += '<div class="zv-k" data-id="' + x.id + '"><b>' + e(x.jmeno) + '</b><div class="m">' + e(x.email) + '</div><div class="zv-s">' +
        (x.ma_heslo ? 'Naposledy přihlášen ' + kdy(x.prihlaseni) : 'Heslo si ještě nenastavil') + '</div>' +
        '<div class="zv-a"><button data-a="znovu">Poslat nový odkaz na heslo</button><button class="r" data-a="zrusit">' + (potvrd[x.id + 'zrusit'] ? 'Opravdu zrušit přístup?' : 'Zrušit přístup') + '</button></div><div class="zv-v"></div></div>';
    });
    if (!d.email) h += '<p class="zv-i e">E-maily teď neodcházejí (chybí RESEND_API_KEY v modeck-brand). Po schválení ukážu odkaz, který pošleš sám.</p>';
    h += '<h3>Odkaz pro pomocníky</h3><div class="zv-o"><code>' + e(odkaz) + '</code><button class="zv-c" data-kopie="' + e(odkaz) + '">Kopírovat</button></div>';
    panel.innerHTML = h;
  }

  function akce(k, id, a) {
    var b = k.querySelectorAll('button'), v = k.querySelector('.zv-v');
    if ((a === 'zamitnout' || a === 'zrusit') && !potvrd[id + a]) { potvrd[id + a] = 1; vykresli(); return; }
    for (var i = 0; i < b.length; i++) b[i].disabled = true;
    fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: +id, akce: a }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        delete potvrd[id + a];
        if (r.chyba) { v.className = 'zv-i e'; v.textContent = r.chyba; for (var i = 0; i < b.length; i++) b[i].disabled = false; return; }
        if (r.odkaz) {
          /* E-mail neodešel – Petr dostane odkaz k ručnímu poslání. */
          v.className = 'zv-i e';
          v.innerHTML = 'Schváleno, ale e-mail neodešel (' + e(r.chyba_emailu) + '). Pošli tenhle odkaz sám (platí 7 dní):<input readonly value="' + e(r.odkaz) + '" onclick="this.select()">';
          setTimeout(nacti, 60000); return;
        }
        v.className = 'zv-i';
        v.textContent = r.odeslano ? 'Hotovo, e-mail odešel na ' + r.odeslano + '.' : 'Hotovo.';
        setTimeout(nacti, 1800);
      })
      .catch(function () { v.className = 'zv-i e'; v.textContent = 'Nepovedlo se, zkus to znovu.'; for (var i = 0; i < b.length; i++) b[i].disabled = false; });
  }

  function prepni(o) {
    otevreno = o; panel.hidden = !o; btn.setAttribute('aria-expanded', o);
    if (o) { potvrd = {}; vykresli(); nacti(); }
  }
  btn.addEventListener('click', function () { prepni(!otevreno); });
  panel.addEventListener('click', function (ev) {
    var t = ev.target.closest('button'); if (!t) return;
    if (t.dataset.kopie) { navigator.clipboard && navigator.clipboard.writeText(t.dataset.kopie); t.textContent = 'Zkopírováno'; return; }
    var k = t.closest('.zv-k'); if (k && t.dataset.a) akce(k, k.dataset.id, t.dataset.a);
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && otevreno) { prepni(false); btn.focus(); } });
  /* composedPath: tlačítko v panelu se po kliknutí překreslí, ale klik pořád patří do panelu */
  document.addEventListener('click', function (ev) { if (otevreno && ev.composedPath().indexOf(el) < 0) prepni(false); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) nacti(); });
  el.hidden = true;
  nacti();
  setInterval(function () { if (!document.hidden) nacti(); }, 120000);
})();
