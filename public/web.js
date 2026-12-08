/* Modeck web – kontaktní formulář (Netlify Forms, formulář „kontakt“) a mobilní menu. */
(function () {
  'use strict';
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.matches || !f.matches('form[data-kontakt]')) return;
    e.preventDefault();
    var b = f.querySelector('button'), st = f.querySelector('[role=status]');
    if (b.disabled) return;
    var d = new URLSearchParams(new FormData(f));
    d.set('form-name', 'kontakt');
    d.set('subject', 'Web Modeck: ' + d.get('tema') + ' – ' + d.get('jmeno'));
    b.disabled = true;
    b.textContent = 'Odesílám…';
    st.textContent = '';
    fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: d.toString() })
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
