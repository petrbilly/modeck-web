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
<title>Modeck na Instagramu – e-shop, novinky, video a kontakt</title>
<meta name="description" content="Modeck – modulární systém na tvůj stůl. Navrženo v Dánsku, vyrobeno v České republice. E-shop, novinky, video a kontakt.">
<meta property="og:title" content="Modeck – modulární systém na tvůj stůl">
<meta property="og:description" content="Navrženo v Dánsku · Vyrobeno v České republice">
<meta property="og:image" content="https://bio.modeck.cz/assets/hlavicka-33a5e93b.webp">
<meta property="og:url" content="https://bio.modeck.cz/">
<link rel="canonical" href="https://bio.modeck.cz/">
<script type="application/ld+json">{{"@context":"https://schema.org","@type":"Organization","name":"Modeck, s.r.o.","alternateName":"MODECK","url":"https://modeck.cz/","logo":"https://bio.modeck.cz/favicon.svg","email":"info@modeck.cz","telephone":"+420774789054","address":{{"@type":"PostalAddress","streetAddress":"Pekařská 621/7","addressLocality":"Praha 5","postalCode":"155 00","addressCountry":"CZ"}},"sameAs":["https://www.instagram.com/modeck.cz/","https://www.tiktok.com/@modeck_cz","https://www.facebook.com/modeck.cz","https://web.modeck.cz/"]}}</script>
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
