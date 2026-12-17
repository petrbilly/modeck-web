#!/usr/bin/env python3
"""Sestaví statickou Instagram bio stránku Modeck (bio.modeck.cz) z návrhu.

Použití (z kořene repozitáře): python3 bio/src/build_bio.py
- vezme bio/src/project/Main.dc.html (export z návrhu v Claude Design),
- /_blob/<id> nahradí soubory z bio/public/assets podle bio/blobmap.json,
- odstraní pomocné prvky návrhu (čára „Konec 1. obrazovky“),
- pevnou šířku 390 px z plátna změní na responzivní (max. 480 px, na středu),
- přidá UTM parametry ke všem odkazům na modeck.cz,
- výsledek zapíše do bio/public/index.html.
Stránka je čistě statická, nepotřebuje runtime.js ani morphdom.
"""
import json, os, re

here = os.path.dirname(os.path.abspath(__file__))
bio = os.path.dirname(here)
src = os.path.join(here, 'project', 'Main.dc.html')
out = os.path.join(bio, 'public', 'index.html')
blobmap = json.load(open(os.path.join(bio, 'blobmap.json')))

html = open(src, encoding='utf-8').read()
helmet = re.search(r'<helmet>(.*?)</helmet>', html, re.S).group(1)
body = re.search(r'<x-dc>(.*?)</x-dc>', html, re.S).group(1)
body = re.sub(r'<helmet>.*?</helmet>', '', body, flags=re.S)
body = re.sub(r'<sc-if\b.*?</sc-if>', '', body, flags=re.S)  # pomůcky návrhu
if re.search(r'\{\{|sc-for|sc-if', body):
    raise SystemExit('Návrh obsahuje šablonové prvky – rozšiř build_bio.py')

# 390px plátno -> responzivní stránka (dvh = skutečná výška v prohlížeči Instagramu)
body = body.replace('width: 390px; min-height: 1260px;',
                    'width: 100%; max-width: 480px; margin: 0 auto; min-height: 100vh; min-height: 100dvh; overflow: hidden;', 1)

# Prohlížeč Instagramu na iPhonu je WebKit: rozmazání pod textem potřebuje prefix -webkit-
body = body.replace('backdrop-filter: blur(6px)', '-webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px)')

# Patička nad domovskou lištou iPhonu (safe area)
body = body.replace('padding: 40px 20px 30px;', 'padding: 40px 20px calc(30px + env(safe-area-inset-bottom));', 1)

# Hover jen tam, kde je myš (na dotyku by „zamrzl“ po klepnutí), plus vlastní zpětná vazba na klepnutí
helmet = re.sub(r'\.tile:hover \.tx,\.tile:focus-visible \.tx\{[^}]*\}', '', helmet)
helmet = re.sub(r'\.sq:hover\{[^}]*\}', '', helmet)
helmet = re.sub(r'\.btn:hover\{[^}]*\}', '', helmet)
helmet += '''
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<style>
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}
a{-webkit-touch-callout:none}
img{-webkit-user-drag:none;user-select:none;-webkit-user-select:none}
.tile:focus-visible .tx{background-color:rgba(150,150,150,.55)!important}
@media (hover:hover){
.tile:hover .tx{background-color:rgba(150,150,150,.55)!important}
.sq:hover{transform:translateY(-2px)}
.btn:hover{filter:brightness(.92)}
}
.sq:active,.btn:active{transform:scale(.96)}
.tile:active .tx{background-color:rgba(150,150,150,.55)!important}
.btn{transition:transform .1s ease}
</style>'''


def r(m):
    k = m.group(1)
    if k not in blobmap:
        raise SystemExit('Chybí asset /_blob/%s – přidej ho do bio/blobmap.json' % k)
    path = os.path.join(bio, 'public', blobmap[k])
    if not os.path.exists(path):
        raise SystemExit('Soubor %s neexistuje' % path)
    return blobmap[k]


body = re.sub(r'/_blob/([0-9a-f]{32})', r, body)


# ===== Háčky pro automatické novinky (bio/functions/_middleware.js) =====
# Middleware při zobrazení stránky doplní poslední video z YouTube a poslední článek z blogu.
# Tady jen označíme místa, kam sahá. Když se návrh změní a háček nesedí, build skončí chybou.
def hacek(vzor, nahrada, popis):
    global body
    body, n = re.subn(vzor, nahrada, body, count=1, flags=re.S)
    if n != 1:
        raise SystemExit('Háček pro novinky nenalezen: %s – uprav build_bio.py' % popis)


# Ikona YouTube: kolečko s počtem nových videí
hacek(r'(<a class="sq" href="https://www\.youtube\.com/[^"]*" aria-label="YouTube" style=")',
      r'\1position: relative; ', 'ikona YouTube')
body = body.replace('style="position: relative; position: relative;', 'style="position: relative;')
hacek(r'(aria-label="YouTube" style="[^"]*")(.*?)(</svg>)(</a>)',
      r'\1 id="yt-ikona"\2\3<span id="yt-kolecko" class="kolecko" hidden aria-label="Nové video"></span>\4', 'kolečko YouTube')

# Štítek s článkem vedle ikon
hacek(r'<a class="sq" href="https://modeck\.cz/blog/([^"?]+)"',
      r'<a class="sq" id="novinka-clanek" data-id="\1" href="https://modeck.cz/blog/\1"', 'štítek článku')
hacek(r'(id="novinka-clanek".*?<img )', r'\1data-n="clanek-obr" ', 'obrázek článku')
hacek(r'(id="novinka-clanek".*?)<span style="([^"]*)">Nový článek</span>',
      r'\1<span data-n="clanek-stitek" style="\2">Nový článek</span>', 'štítek „Nový článek“')
hacek(r'(data-n="clanek-stitek"[^>]*>[^<]*</span>)<span style="([^"]*)">',
      r'\1<span data-n="clanek-nazev" style="\2; max-width: 128px; overflow: hidden; text-overflow: ellipsis">', 'název článku')
hacek(r'(id="novinka-clanek".*?)<span aria-hidden="true" style="([^"]*)">Nové</span>',
      r'\1<span data-n="clanek-nove" aria-hidden="true" style="\2">Nové</span>', 'štítek „Nové“ u článku')

# Karta videa
hacek(r'(<section aria-label="Nové video"[^>]*>\s*<a class="tile" )href="https://youtu\.be/([A-Za-z0-9_-]{11})"',
      r'\1id="novinka-video" data-id="\2" href="https://youtu.be/\2"', 'karta videa')
hacek(r'(id="novinka-video".*?<img )', r'\1data-n="video-obr" ', 'náhled videa')
hacek(r'(id="novinka-video".*?)<span style="([^"]*)">Nové video</span>',
      r'\1<span data-n="video-stitek" style="\2">Nové video</span>', 'štítek „Nové video“')
hacek(r'(data-n="video-stitek".*?<span class="tx"[^>]*>\s*)<span style="([^"]*)">',
      r'\1<span data-n="video-nazev" style="\2; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">', 'název videa')

helmet += '''
<style>
/* Kolečko u ikony YouTube – počet nových videí (doplní _middleware.js, schová skript, když už je člověk viděl) */
.kolecko{position:absolute;top:-7px;right:-7px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;border:2px solid #111111;background:#C89D7C;color:#111111;font:800 10px/16px Inter,system-ui,sans-serif;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.45)}
.kolecko[hidden]{display:none}
.kolecko::after{content:"";position:absolute;inset:-2px;border-radius:inherit;border:2px solid #C89D7C;animation:kolecko 2s ease-out 3}
@keyframes kolecko{from{opacity:.9;transform:scale(1)}to{opacity:0;transform:scale(1.9)}}
@media (prefers-reduced-motion:reduce){.kolecko::after{animation:none;display:none}}
</style>'''

# Tlačítko „Hledáme tebe“ v menu bliká (pulzuje bílá ↔ dub se září), aby si ho lidi všimli.
hacek(r'<a class="btn" (href="https://modeck\.cz/pro-influencery")', r'<a class="btn blik" \1', 'tlačítko Hledáme tebe')
helmet += '''
<style>
.blik{position:relative;animation:blik 1.6s ease-in-out infinite}
@keyframes blik{0%,100%{background-color:#FFFFFF;box-shadow:0 0 0 0 rgba(200,157,124,0)}50%{background-color:#C89D7C;box-shadow:0 0 14px 2px rgba(200,157,124,.75)}}
@media (prefers-reduced-motion:reduce){.blik{animation:none;background-color:#C89D7C!important}}
</style>'''

# Kolečko: ukázat jen videa, která člověk ještě neviděl (klik na ikonu YouTube nebo kartu videa).
KOLECKO = '''<script>
(function () {
  var k = document.getElementById('yt-kolecko'); if (!k) return;
  var K = 'modeck_yt_videno', videno = 0;
  try { videno = +localStorage.getItem(K) || 0; } catch (e) {}
  var casy = (k.getAttribute('data-casy') || '').split(',').filter(Boolean).map(Date.parse);
  var n = casy.filter(function (t) { return t > videno; }).length;
  if (n) { k.textContent = n > 9 ? '9+' : n; k.hidden = false; } else { k.hidden = true; }
  var nej = Math.max.apply(null, casy.concat([0]));
  var videl = function () { try { localStorage.setItem(K, String(nej)); } catch (e) {} k.hidden = true; };
  ['yt-ikona', 'novinka-video'].forEach(function (id) { var a = document.getElementById(id); if (a) a.addEventListener('click', videl); });
})();
</script>'''
# hned za řadu ikon, ať kolečko neproblikne u toho, kdo už video viděl
hacek(r'(<nav aria-label="E-shop a sociální sítě".*?</nav>)', r'\1\n' + KOLECKO.replace('\\', '\\\\'), 'skript kolečka')

UTM = '''<script>
// Ke všem odkazům na modeck.cz přidá UTM, aby bylo v analytice e-shopu vidět, co přišlo z bia.
(function () {
  var p = {utm_source: 'instagram', utm_medium: 'social', utm_campaign: 'link_in_bio'};
  document.querySelectorAll('a[href]').forEach(function (a) {
    try {
      var u = new URL(a.href);
      if (!/(^|\\.)modeck\\.cz$/.test(u.hostname)) return;
      Object.keys(p).forEach(function (k) { if (!u.searchParams.has(k)) u.searchParams.set(k, p[k]); });
      a.href = u.toString();
    } catch (e) {}
  });
})();
</script>'''

# Počítadlo návštěv pro brand.modeck.cz/prehled: bez cookies a bez ukládání do zařízení, proto bez lišty se souhlasem.
# Pošle zobrazení stránky a kliknutí na odkaz (kam). IP adresa se neukládá (viz lib/firmy.js).
MERENI = '''<script>
(function () {
  if (location.hostname !== 'bio.modeck.cz' || !navigator.sendBeacon || navigator.webdriver) return;
  var N = 'https://web.modeck.cz/api/n', q = new URLSearchParams(location.search);
  var r = q.get('utm_source') || (document.referrer ? new URL(document.referrer).hostname : '');
  var posli = function (d) { try { navigator.sendBeacon(N, JSON.stringify(d)); } catch (e) {} };
  posli({ s: location.pathname, r: r });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var u; try { u = new URL(a.href); } catch (x) { return; }
    var kam = u.protocol === 'mailto:' || u.protocol === 'tel:' ? u.protocol.slice(0, -1) + ':' + u.pathname : u.hostname.replace(/^www\\./, '') + u.pathname.replace(/\\/$/, '');
    posli({ a: 'klik', s: kam.slice(0, 200), r: r });
  }, true);
})();
</script>'''

page = f'''<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<title>Modeck – modulární systém na tvůj stůl</title>
<meta name="description" content="Modeck – modulární systém na tvůj stůl. Navrženo v Dánsku, vyrobeno v České republice. E-shop, novinky, video a kontakt.">
<meta property="og:title" content="Modeck – modulární systém na tvůj stůl">
<meta property="og:description" content="Navrženo v Dánsku · Vyrobeno v České republice">
<meta property="og:image" content="https://bio.modeck.cz/assets/hlavicka-33a5e93b.webp">
<meta property="og:url" content="https://bio.modeck.cz/">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
{helmet.strip()}
</head>
<body>
{body.strip()}
{UTM}
{MERENI}
</body>
</html>
'''
open(out, 'w', encoding='utf-8').write(page)
print('Hotovo:', os.path.relpath(out, os.path.dirname(bio)))
