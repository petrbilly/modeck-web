/* Konfigurátor Modeck (vložený do onepageru, sekce #vyber) */
(function () {
var started = false;
function start() { if (!started) { started = true; konf(); } }

var sheet = document.getElementById('konfigurator'), hdr = document.querySelector('header'),
    pin = document.querySelector('.vy-pin'), root = document.documentElement;
var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// výška lišty menu a bloku nad konfigurátorem (kvůli přilepení)
function measure() {
  root.style.setProperty('--hdr', (matchMedia('(max-width:980px)').matches ? 0 : hdr.offsetHeight) + 'px');
  root.style.setProperty('--vyh', pin.offsetHeight + 'px');
}
measure();
new ResizeObserver(measure).observe(pin); new ResizeObserver(measure).observe(hdr);

// fotky konfigurátoru se stahují, až když se k němu návštěvník blíží
new IntersectionObserver(function (es, o) {
  if (es.some(function (e) { return e.isIntersecting; })) { o.disconnect(); start(); }
}, { rootMargin: '1800px 0px' }).observe(sheet);
new IntersectionObserver(function (es) {
  root.classList.toggle('in-konf', es[es.length - 1].isIntersecting);
}, { rootMargin: '-5% 0px -70% 0px' }).observe(sheet);
// spodní lišta s cenou na mobilu jen v konfigurátoru
new IntersectionObserver(function (es) {
  document.getElementById('kfBar').classList.toggle('show', es[es.length - 1].isIntersecting);
}, { rootMargin: '-45% 0px -45% 0px' }).observe(sheet);

if (!calm && !(window.CSS && CSS.supports('animation-timeline: view()') && CSS.supports('timeline-scope: --a')) && sheet.getBoundingClientRect().top > innerHeight) {
  sheet.classList.add('pre');
  new IntersectionObserver(function (es, o) {
    if (es.some(function (e) { return e.isIntersecting; })) { o.disconnect(); sheet.classList.remove('pre'); }
  }, { rootMargin: '0px 0px -30% 0px' }).observe(sheet);
}

// Odkazy v menu. Sekce, které se skládají až při scrollování, mají cíl posunutý na místo,
// kde je vidět celý obsah (podíl dráhy přilepené sekce). Na mobilu animace neběží, tam platí začátek sekce.
var FULL = { 'co-je': .54, 'doplnky': .79, 'video': .2 };
var moving = 0;
function start0(id) { // [začátek sekce, kde zastavit]
  var el = document.getElementById(id), y = el.getBoundingClientRect().top + scrollY;
  var pinned = FULL[id] && CSS.supports('animation-timeline: view()') && matchMedia('(min-width: 900px) and (max-height: 1600px)').matches;
  var run = el.offsetHeight - innerHeight;
  if (pinned && run > innerHeight * .5) return [y, y + run * (id === 'co-je' && innerHeight < 820 ? .315 : FULL[id])]; // na nízkém displeji zastavit, než desky dole překryjí rozpad
  var h = parseFloat(root.style.getPropertyValue('--hdr')) || 0;
  if (id === 'konfigurator') return [y - innerHeight, y - h];
  // pevné menu na mobilu nesmí zakrýt nadpis
  var pad = parseFloat(getComputedStyle(el).paddingTop) || 0;
  y -= Math.max(0, hdr.offsetHeight + 16 - pad);
  return [y, y];
}
function go(id) {
  if (id === 'konfigurator') start();
  var me = ++moving, g = start0(id);
  if (calm || g[0] === g[1]) { scrollTo({ top: g[1], behavior: 'instant' }); return; }
  if (scrollY < g[0] || scrollY > g[1] + innerHeight) scrollTo({ top: g[0], behavior: 'instant' });
  var from = scrollY, t0 = null, ms = id === 'konfigurator' ? 1300 : 1900;
  var halt = function () { if (me === moving) moving++; };
  ['wheel', 'touchstart', 'keydown'].forEach(function (n) { addEventListener(n, halt, { passive: true, once: true }); });
  requestAnimationFrame(function step(t) {
    if (me !== moving) return;
    if (t0 === null) t0 = t;
    var p = Math.min(1, (t - t0) / ms), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    scrollTo({ top: from + (start0(id)[1] - from) * e, behavior: 'instant' });
    if (p < 1) requestAnimationFrame(step);
  });
}
document.addEventListener('click', function (e) {
  var a = e.target.closest('a[href^="#"]'), id = a && a.getAttribute('href').slice(1);
  if (!id || id === 'hero' || !document.getElementById(id) || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); history.pushState(null, '', '#' + id); go(id);
});
var h0 = location.hash.slice(1);
if (h0 && document.getElementById(h0)) addEventListener('load', function () { setTimeout(function () { go(h0); }, 150); });

function konf() {
const SHOP = 'https://modeck.cz';
// Stránka modeck.cz/cart je rozbitá, proto jde nákup rovnou do pokladny Shopify. Po opravě košíku stačí vrátit SHOP.
const CHECKOUT = 'https://xmjjsu-hx.myshopify.com';
// ID variant z Shopify (modeck.cz). Dub zatím na e-shopu nemá variantu → id: null.
const BOARDS = [
  {k:'b', name:'Bříza', full:'překližka bříza', price:5399, id:'55463937868117', img:'assets/konf-1/material-preklizka.webp', scene:'modeck.preklizka', stock:'Skladem, odesíláme do 4 dnů', ship:'do 4 dnů', wait:false},
  {k:'c', name:'Černá', full:'překližka černá', price:5399, id:'55463937835349', img:'assets/konf-1/material-cerna.webp', scene:'modeck.cerna', layers:'modeck.preklizka', stock:'Skladem, odesíláme do 4 dnů', ship:'do 4 dnů', wait:false},
  {k:'d', name:'Masiv dub', full:'ručně olejovaný dub', price:7399, id:null, img:'assets/konf-1/material-masiv.webp', scene:'modeck.masiv', tag:'(na dotaz)', stock:'Napiš nám a Modeck v masivu ti vyrobíme. Dodání do 14 dní.', ship:null, wait:true}
];
const ACCS = [
  {k:'phone', short:'Mobil', name:'Magnetický držák na mobil', note:'Cvakne do lišty, posuneš ho kam chceš. Mobil máš na očích, ne pod papíry.', price:599, id:'54287871541589', max:3, pic:'mobil', pk:'assets/konf-1/mobil-0.webp', ly:[['mobil-drzak','mobil']]},
  {k:'tablet', short:'Tablet', name:'Magnetický držák na tablet', note:'Tablet jako druhý displej: poznámky, chat, kalendář.', price:699, id:'54287913746773', max:2, pic:'tablet', pk:'assets/konf-1/tablet-0.webp', ly:[['tablet-drzak','tablet']]},
  {k:'laptop', short:'Notebook', name:'Boční držák na notebook', note:'Zavřený notebook nastojato vedle Modecku. Stůl zůstane volný.', price:829, id:'54287893528917', max:2, pic:'notebook', pk:'assets/konf-1/notebook-0.webp', ly:[['notebook-drzak','notebook']]},
  {k:'shelf', short:'Polička', name:'Modulární polička', note:'Pod desku na drobnosti, které chceš mít po ruce. Vejde se jedna vlevo a jedna vpravo.', price:999, id:'54288000450901', max:2, pic:'policka', pk:'assets/konf-1/policka-0.webp', ly:[['policka','policka-kniha'],['policka2','policka2-kniha']]}
];
const st = {board:'b', own:false, clean:false, mon:false, open:null, side:[0,0], q:{phone:0,tablet:0,laptop:0,shelf:0}, view:{phone:1,tablet:1,laptop:1,shelf:1}};
const $ = s => document.getElementById(s);
const kc = n => n.toLocaleString('cs-CZ').replace(/\s/g,' ') + ' Kč';
const ks = n => n === 1 ? 'doplněk' : (n >= 2 && n <= 4 ? 'doplňky' : 'doplňků');

/* ---- deska: najetí ukáže info vpravo, kliknutí rovnou vybere ---- */
const card = (a, v) => `assets/konf-1/karta-${boardOf(st.board).scene.split('.')[1]}-${a.pic}-${v ? 's' : 'bez'}.webp`;
const boardOf = k => BOARDS.find(x => x.k === k), accOf = k => ACCS.find(x => x.k === k);
$('t1').innerHTML = BOARDS.map(b => `<button class="th" role="radio" data-k="${b.k}"><i><img src="${b.img}" alt=""></i><em>${b.name}${b.tag ? `<br>${b.tag}` : ''}</em></button>`).join('');
function infoBoard(k){
  const b = boardOf(k);
  $('i1').innerHTML = `<div><b>${b.name} ${b.tag || ''}</b>${b.full}<span class="st ${b.wait ? 'wait' : ''}"><i></i>${b.stock}</span><span class="p">${kc(b.price)}</span></div>`;
}
function pickBoard(k){ st.board = k; st.own = false; $('own').checked = false; render(); }
$('t1').addEventListener('click', e => { const t = e.target.closest('.th'); if (t) pickBoard(t.dataset.k); });
$('t1').addEventListener('keydown', e => {
  if (!['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const i = BOARDS.findIndex(b => b.k === st.board), d = (e.key==='ArrowRight'||e.key==='ArrowDown') ? 1 : -1;
  pickBoard(BOARDS[(i + d + 3) % 3].k);
  $('t1').querySelector(`[data-k="${st.board}"]`).focus();
});
$('own').addEventListener('change', e => { st.own = e.target.checked; render(); });

/* ---- doplňky: najetí = popis a cena vpravo, kliknutí = malé okno pod miniaturami ---- */
$('t2').innerHTML = ACCS.map(a => `<button class="th" data-k="${a.k}" aria-controls="det" aria-expanded="false"><i><img src="${card(a, 1)}" alt=""><b hidden></b></i><em>${a.short}</em></button>`).join('');
function infoAcc(k){
  k = k || st.open;
  const a = k && accOf(k), key = `${k}|${k === st.open}`;
  if (infoAcc.key === key) return; // nepřekreslovat, ať se neztratí klik na tlačítko
  infoAcc.key = key;
  $('i2').classList.toggle('on', !!k && k === st.open);
  if (k && k === st.open) { $('i2').innerHTML = `<div><b>${a.name}</b><span class="p">${kc(a.price)}${k === 'shelf' ? ' / ks' : ''}</span></div><span class="ctl"></span>`; drawCtl(); return; }
  $('i2').innerHTML = a ? `<div><b>${a.name}</b>${a.note} <span class="p">${kc(a.price)}</span></div>` : '<div>Najeď na doplněk a uvidíš popis s cenou. Kliknutím ho otevřeš a přidáš.</div>';
}
const hover = (box, on, off) => {
  box.addEventListener('pointerover', e => { const t = e.target.closest('.th'); if (t && e.pointerType === 'mouse') on(t.dataset.k); });
  box.addEventListener('focusin', e => { const t = e.target.closest('.th'); if (t) on(t.dataset.k); });
  box.addEventListener('pointerleave', off); box.addEventListener('focusout', off);
};
hover($('t1'), infoBoard, () => infoBoard(st.board));
hover($('t2'), infoAcc, () => infoAcc(null));
infoAcc(null);
function drawCtl(){
  const box = $('i2').querySelector('.ctl'), k = st.open;
  if (!box || !k) return;
  const a = accOf(k), n = st.q[k];
    box.innerHTML = k === 'shelf'
      ? `<span class="sides" role="group" aria-label="Kam poličku">${['Levá','Pravá'].map((t, i) => `<button data-s="${i}" aria-pressed="${!!st.side[i]}">${st.side[i] ? '✓' : '+'} ${t}</button>`).join('')}</span>`
      : n === 0 ? `<button class="add" data-d="1">Přidat</button>`
      : `<span class="qty"><button data-d="-1" aria-label="Ubrat ${a.name}">−</button><output>${n}</output><button data-d="1" aria-label="Přidat ${a.name}" ${n >= a.max ? 'disabled' : ''}>+</button></span>`;
}
function openAcc(k){
  st.open = k;
  infoAcc(k);
  $('sp').classList.toggle('open', !!k);
  if (k) {
    const a = accOf(k);
    $('det').innerHTML = `<div class="pic"><img src="${card(a, 1)}" alt="${a.name} s produktem" data-v="1"><img src="${card(a, 0)}" alt="${a.name} bez produktu" data-v="0">
      <div class="seg" role="group" aria-label="Fotka"><button data-v="1">S produktem</button><button data-v="0">Bez produktu</button></div></div>
      <div class="tx"><b>${a.name}</b><small>${a.note}</small></div>
      <button class="x" aria-label="Zavřít">×</button>`;
  }
  render();
}
$('t2').addEventListener('click', e => { const t = e.target.closest('.th'); if (t) openAcc(st.open === t.dataset.k ? null : t.dataset.k); });
const onAcc = e => {
  const k = st.open, bt = e.target.closest('button'); if (!bt || !k) return;
  if (bt.classList.contains('x')) { openAcc(null); $('t2').querySelector(`[data-k="${k}"]`).focus(); return; }
  st.clean = false;
  if (bt.dataset.v) st.view[k] = +bt.dataset.v;
  else if (bt.dataset.s) { st.side[+bt.dataset.s] ^= 1; st.q.shelf = st.side[0] + st.side[1]; }
  else if (bt.dataset.d) st.q[k] = Math.max(0, Math.min(accOf(k).max, st.q[k] + (+bt.dataset.d)));
  render();
  const sel = bt.dataset.s ? `[data-s="${bt.dataset.s}"]` : bt.dataset.d ? `.ctl [data-d="${bt.dataset.d}"]:not(:disabled)` : null;
  if (sel) ($('i2').querySelector(sel) || $('i2').querySelector('.ctl button') || $('t2').querySelector(`[data-k="${k}"]`)).focus({preventScroll:true});
};
$('det').addEventListener('click', onAcc); $('i2').addEventListener('click', onAcc);

/* ---- přepočet a souhrn ---- */
/* ---- scéna: základní fotka + vrstvy doplňků, desky se plynule prolnou ---- */
// Vrstvy odzadu dopředu. [prázdný držák, držák s produktem]; druhá polička = druhý kus.
const ORDER = ['shelf','laptop','phone','tablet'];
$('stageIn').innerHTML = BOARDS.map(b => b.pack
  ? `<div class="sc pack" data-k="${b.k}"><img src="${b.img}" alt="Modeck s deskou ${b.name}"></div>`
  : `<div class="sc" data-k="${b.k}"><div class="cam"><img class="ph base" data-src="assets/konf-1/${b.scene}-bez.webp" alt="Modeck s deskou ${b.name} na stole"><img class="ph ly" alt="" data-a="mon" data-i="0" data-v="1" data-src="assets/konf-1/${b.layers || b.scene}-monitor.webp">` +
    ORDER.flatMap(k => ACCS.find(a => a.k === k).ly.flatMap((p, i) => p.map((f, v) =>
      `<img class="ph ly" alt="" data-a="${k}" data-i="${i}" data-v="${v}" data-src="assets/konf-1/${b.layers || b.scene}-${f}.webp">`))).join('') + '</div></div>').join('');
// náhled vymění až ve chvíli, kdy je nová fotka načtená, ať neproblikne
function swap(im, src){
  if (im.getAttribute('src') === src) { delete im.dataset.next; return; }
  if (im.dataset.next === src) return;
  im.dataset.next = src;
  const t = new Image(); t.src = src;
  t.decode().catch(() => {}).then(() => { if (im.dataset.next === src) { im.src = src; delete im.dataset.next; } });
}
let curK = null, fading = false, zTop = 0;
const load = im => { if (im.dataset.src) { im.src = im.dataset.src; delete im.dataset.src; } return im.decode().catch(() => {}); };
const wants = im => {
  const k = im.dataset.a, i = +im.dataset.i, v = +im.dataset.v;
  if (k === 'mon') return st.mon;
  if (st.clean) return false;
  // polička: 0 = levá, 1 = pravá; kniha leží jen na jedné z nich
  if (k === 'shelf') return !!st.side[i] && v === (st.view.shelf && (i === 0 || !st.side[0]) ? 1 : 0);
  return st.q[k] > i && st.view[k] === v;
};
async function drawScene(b){
  $('stage').classList.toggle('mon', st.mon);
  $('mon').setAttribute('aria-pressed', st.mon);
  $('cmp').hidden = !!b.pack || !Object.values(st.q).some(n => n);
  $('cmp').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', !!+x.dataset.c === st.clean));
  // vrstvy na všech scénách, ať po přepnutí desky sedí hned
  const ready = [];
  document.querySelectorAll('.ly').forEach(im => {
    if (!wants(im)) { im.classList.remove('on'); return; }
    const p = load(im).then(() => { if (wants(im)) im.classList.add('on'); });
    if (im.closest('.sc').dataset.k === b.k) ready.push(p);
  });
  if (fading || curK === b.k) return;
  fading = true;
  const el = document.querySelector(`.sc[data-k="${b.k}"]`), first = curK === null;
  await Promise.all([load(el.querySelector('img')), ...ready]);
  curK = b.k;
  // nová fotka se objeví nad starou, stará pod ní zůstane celá: nic neproblikne ani neztmavne
  el.classList.remove('fade'); el.style.opacity = first ? 1 : 0; el.style.zIndex = ++zTop; el.classList.add('show');
  if (!first) { el.offsetWidth; el.classList.add('fade'); el.style.opacity = 1; await new Promise(r => setTimeout(r, 430)); }
  document.querySelectorAll('.sc').forEach(x => { if (x !== el) x.classList.remove('show'); });
  fading = false;
  if (st.board !== curK) drawScene(BOARDS.find(x => x.k === st.board));
}
$('mon').addEventListener('click', () => { st.mon = !st.mon; render(); });
$('cmp').addEventListener('click', e => { const t = e.target.closest('button'); if (t) { st.clean = !!+t.dataset.c; render(); } });

function render(){
  const b = BOARDS.find(x => x.k === st.board);

  drawScene(b);

  $('picks').innerHTML = ACCS.filter(a => st.q[a.k] > (b.pack ? 0 : a.ly.length)).map(a => `<span title="${a.name}"><img src="${a.pk}" alt="${a.name}">${st.q[a.k] > 1 ? `<b>${st.q[a.k]}×</b>` : ''}</span>`).join('');
  $('s1').classList.toggle('own', st.own);
  $('t1').querySelectorAll('.th').forEach(el => { const on = el.dataset.k === st.board; el.classList.toggle('sel', on && !st.own); el.setAttribute('aria-checked', on && !st.own); el.tabIndex = on ? 0 : -1; });
  infoBoard(st.board);
  $('t2').querySelectorAll('.th').forEach(el => {
    const k = el.dataset.k, n = st.q[k], bd = el.querySelector('b');
    el.classList.toggle('sel', n > 0 || st.open === k); el.setAttribute('aria-expanded', st.open === k);
    swap(el.querySelector('img'), card(accOf(k), 1));
    bd.hidden = !n; bd.style.display = n ? '' : 'none'; bd.textContent = n;
    el.setAttribute('aria-label', `${accOf(k).name}, ${kc(accOf(k).price)}${n ? `, v sestavě ${n}` : ''}`);
  });
  if (st.open) {
    const k = st.open, a = accOf(k), v = st.view[k], el = $('det');
    el.querySelectorAll('.pic img').forEach(im => { im.classList.toggle('hide', +im.dataset.v !== v); swap(im, card(a, +im.dataset.v)); });
    el.querySelectorAll('.seg button').forEach(bt => bt.setAttribute('aria-pressed', +bt.dataset.v === v));
    drawCtl();
  }

  const lines = [];
  if (!st.own) lines.push({t:'Systém Modeck', s:'deska ' + b.full, n:1, p:b.price, id:b.id, img:b.img, ph:!b.pack});
  ACCS.filter(a => st.q[a.k] > 0).forEach(a => lines.push({t:a.name, s: [a.k === 'shelf' ? ['levá','pravá'].filter((_, i) => st.side[i]).join(' + ') : '', st.q[a.k] > 1 ? `${st.q[a.k]} × ${kc(a.price)}` : ''].filter(Boolean).join(' · '), n:st.q[a.k], p:a.price*st.q[a.k], id:a.id, img:a.pk}));
  const total = lines.reduce((s, l) => s + l.p, 0);
  const accN = ACCS.reduce((s, a) => s + st.q[a.k], 0);
  const accP = ACCS.reduce((s, a) => s + st.q[a.k]*a.price, 0);

  $('c1').innerHTML = st.own ? 'Už mám<small>0 Kč</small>' : `${b.name}<small>${kc(b.price)}</small>`;
  $('c2').innerHTML = accN ? `${accN} ${ks(accN)}<small>${kc(accP)}</small>` : 'Nic vybráno<small>volitelné</small>';

  $('lines').innerHTML = lines.length
    ? lines.map(l => `<li><i><img ${l.ph ? 'style="object-fit:cover;padding:0"' : ''} src="${l.img}" alt=""></i><span>${l.t}${l.s ? `<em>${l.s}</em>` : ''}</span><b class="pr">${kc(l.p)}</b></li>`).join('')
    : '<li class="empty">Zatím nic. Přidej aspoň jeden doplněk.</li>';
  $('total').textContent = kc(total);
  const label = st.own ? `Jen doplňky · ${accN} ${ks(accN)}` : `${b.name} · ${accN ? accN + ' ' + ks(accN) : 'bez doplňků'}`;
  $('subt').textContent = label;
  $('barT').textContent = label;
  $('barP').textContent = kc(total);
  $('tag').textContent = st.own ? 'Tvůj Modeck + nové doplňky' : `${b.name} · ${b.wait ? 'na dotaz' : 'skladem'}`;
  const needsManual = lines.some(l => !l.id);
  $('note').textContent = (needsManual ? 'Včetně DPH, bez dopravy.' : 'Včetně DPH. Dopravu DPD spočítá pokladna podle adresy.') + (!st.own && b.ship ? ` Odesíláme ${b.ship}.` : '');

  // odkaz do košíku: /cart/ID:počet,ID:počet → vloží vše do košíku na modeck.cz a otevře ho
  let href, text, after;
  if (!lines.length) { href = SHOP + '/obchod'; text = 'Vyber aspoň jeden doplněk'; after = ''; }
  else if (needsManual) {
    // deska ještě nemá variantu na Shopify: jakmile se v BOARDS doplní id, tlačítko samo začne plnit košík
    href = 'mailto:petr@modeck.cz?subject=' + encodeURIComponent('Poptávka: Modeck masiv dub') + '&body=' + encodeURIComponent('Ahoj Petře,\r\n\r\nmám zájem o tuhle sestavu:\r\n' + lines.map(l => `- ${l.n}× ${l.t}${l.s ? ` (${l.s})` : ''}`).join('\r\n') + `\r\n\r\nCelkem podle webu: ${kc(total)}\r\n`); text = 'Napsat si o masiv';
    after = 'Napiš nám a Modeck v masivu ti vyrobíme. Dodání do 14 dní.';
  } else {
    href = CHECKOUT + '/cart/' + lines.map(l => `${l.id}:${l.n}`).join(',') + '?utm_source=web-modeck&utm_medium=onepager&utm_campaign=landing&utm_content=konfigurator';
    text = `Koupit za ${kc(total)}`;
    after = 'Přejdeš rovnou do pokladny. Vyplníš adresu a zaplatíš.';
  }
  for (const el of [$('buy'), $('buy2')]) { el.href = href; const off = !lines.length; el.setAttribute('aria-disabled', off); el.tabIndex = off ? -1 : 0; }
  $('buy').innerHTML = text + (!lines.length ? '' : ' <span aria-hidden="true">→</span>');
  $('buy2').textContent = !lines.length ? 'Vyber' : (needsManual ? 'Napsat →' : 'Koupit →');
  $('after').textContent = after;
}
render();
// na mobilu jsou přepínače pod fotkou, ať nic nezakrývají
const mq = matchMedia('(max-width:600px)');
const place = () => (mq.matches ? $('below').append($('cmp'), $('mon')) : $('stageIn').before($('cmp'), $('mon')));
mq.addEventListener('change', place); place();
// fotka zůstane nahoře a plynule se zmenšuje přesně podle scrollu (výška stránky se přitom nemění)
const view = $('stage'), sent = $('sent'), gapEl = document.querySelector('.gap');
let tick = 0;
const fit = () => {
  tick = 0;
  const g = gapEl.offsetHeight, top = parseFloat(getComputedStyle(view.parentNode).top);
  const p = g ? Math.min(1, Math.max(0, (top - sent.getBoundingClientRect().top) / g)) : 0;
  view.style.setProperty('--p', p.toFixed(4));
  view.classList.toggle('mini', g ? p > .6 : sent.getBoundingClientRect().top < 0);
};
const ask = () => { if (!tick) tick = requestAnimationFrame(fit); };
addEventListener('scroll', ask, {passive:true}); addEventListener('resize', ask); fit();
}
})();
