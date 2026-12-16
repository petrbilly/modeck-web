/* Modeck web – kontaktní formulář (Cloudflare Pages Function /api/kontakt → Resend) a mobilní menu. */
(function () {
  'use strict';
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.matches || !f.matches('form[data-kontakt]')) return;
    e.preventDefault();
    var b = f.querySelector('button'), st = f.querySelector('[role=status]');
    if (b.disabled) return;
    var d = {};
    new FormData(f).forEach(function (v, k) { d[k] = v; });
    b.disabled = true;
    b.textContent = 'Odesílám…';
    st.textContent = '';
    fetch('/api/kontakt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        f.reset();
        st.style.color = '#1E6B3A';
        st.textContent = 'Díky, máme to. Ozveme se ti.';
      })
      .catch(function () {
        st.style.color = '#B3261E';
        st.textContent = 'Zprávu se nepodařilo odeslat. Napiš nám na info@modeck.cz nebo zavolej Petrovi na +420 774 789 054.';
      })
      .then(function () { b.disabled = false; b.textContent = 'Odeslat zprávu'; });
  });
  document.addEventListener('click', function (e) {
    var m = document.querySelector('.hd-m[open]');
    if (m && (e.target.closest('.hd-m a') || !e.target.closest('.hd-m'))) m.removeAttribute('open');
  });
  document.addEventListener('keydown', function (e) {
    var m = document.querySelector('.hd-m[open]');
    if (m && e.key === 'Escape') { m.removeAttribute('open'); m.querySelector('summary').focus(); }
  });
})();

/* Video z YouTube (Jak vznikl Modeck): tlačítka s data-yt otevřou přehrávač v překryvu.
 * YouTube se načte až po kliknutí (youtube-nocookie.com), do té doby web nic od YouTube nestahuje. */
(function () {
  'use strict';
  var box = null, last = null;
  function zavrit() {
    if (!box) return;
    box.remove(); box = null; document.documentElement.style.overflow = '';
    if (last) last.focus();
  }
  function otevrit(id, btn) {
    last = btn;
    box = document.createElement('div');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Video Jak vznikl Modeck');
    box.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:clamp(16px,4vw,56px);background:rgba(13,12,11,.92);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)';
    box.innerHTML = '<div style="position:relative;width:min(1200px,100%);aspect-ratio:16/9;max-height:calc(100vh - 120px);border-radius:16px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.6)">' +
      '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&modestbranding=1&playsinline=1" title="Jak vznikl Modeck" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe></div>' +
      '<button type="button" data-yt-x style="position:absolute;top:18px;right:18px;display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(13,12,11,.6);color:#fff;font:600 14px Inter,system-ui,sans-serif;cursor:pointer">Zavřít ✕</button>';
    document.body.appendChild(box); document.documentElement.style.overflow = 'hidden';
    box.querySelector('[data-yt-x]').focus();
    if (window.fbq) try { window.fbq('trackCustom', 'VideoPrehrat', { video: 'jak-vznikl-modeck' }); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-yt]');
    if (b) { e.preventDefault(); otevrit(b.getAttribute('data-yt'), b); return; }
    if (box && (e.target === box || e.target.closest('[data-yt-x]'))) zavrit();
  });
  document.addEventListener('keydown', function (e) { if (box && e.key === 'Escape') zavrit(); });
})();
