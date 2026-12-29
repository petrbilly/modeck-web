#!/usr/bin/env python3
"""Sestaví statický brand manuál Modeck (brand.modeck.cz) z návrhu.

Použití (z kořene repozitáře): python3 brand/src/build_brand.py
- každá stránka návrhu (Main, Logo, Reels, Fotky, Videa, Kontakt) = jeden .html soubor,
- komponenta Header (<dc-import name="Header">) se vloží do každé stránky,
- /_blob/<id> se nahradí soubory z brand/public/assets podle brand/blobmap.json,
- odkazy mezi stránkami (Logo.dc.html …) se přepíšou na logo.html …
"""
import hashlib, json, os, re, shutil

here = os.path.dirname(os.path.abspath(__file__))
brand = os.path.dirname(here)
repo = os.path.dirname(brand)
proj = os.path.join(here, 'project')
out = os.path.join(brand, 'public')
blobmap = json.load(open(os.path.join(brand, 'blobmap.json')))

PAGES = {'Main': 'index.html', 'Logo': 'logo.html', 'Reels': 'reels.html',
         'Fotky': 'fotky.html', 'Videa': 'videa.html', 'Kontakt': 'kontakt.html'}
TITLES = {'Main': 'Úvod', 'Logo': 'Logo', 'Reels': 'Reels', 'Fotky': 'Fotky',
          'Videa': 'Videa', 'Kontakt': 'Kontakt'}
COMPONENTS = []  # hlavička nahrazena levým menu (src/menu.py)
ACTIVE = {'Main': '', 'Logo': 'logo', 'Reels': 'reels', 'Fotky': 'fotky', 'Videa': 'videa', 'Kontakt': 'kontakt'}
import menu


def sub(s):
    def r(m):
        k = m.group(1)
        if k not in blobmap:
            raise SystemExit('Chybí asset /_blob/%s – přidej ho do brand/blobmap.json' % k)
        return blobmap[k]
    s = re.sub(r'/_blob/([0-9a-f]{32})', r, s)
    for name, fn in PAGES.items():
        s = s.replace(name + '.dc.html', './' if fn == 'index.html' else fn)
    return s.replace('Online.dc.html', 'online.html')


def parts(name):
    html = open(os.path.join(proj, name + '.dc.html'), encoding='utf-8').read()
    head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
    scripts = [s for s in re.findall(r'<script src="([^"]+)"></script>', head) if 'support.js' not in s]
    helmet = re.search(r'<helmet>(.*?)</helmet>', html, re.S).group(1)
    xdc = re.search(r'<x-dc>(.*?)</x-dc>', html, re.S).group(1)
    xdc = xdc.replace(re.search(r'<helmet>.*?</helmet>', xdc, re.S).group(0), '')
    xdc = re.sub(r'<dc-import name="Header"[^>]*>\s*</dc-import>', '', xdc)
    logic = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', html, re.S).group(1)
    return scripts, helmet, xdc, logic


# Pás se statistikami na úvodu (src/pas.js), verze v adrese kvůli cache
PAS = hashlib.md5(open(os.path.join(here, 'pas.js'), 'rb').read()).hexdigest()[:8]

comp = {c: parts(c) for c in COMPONENTS}
os.makedirs(out, exist_ok=True)
for name, fn in PAGES.items():
    scripts, helmet, xdc, logic = parts(name)
    comp_helmets = '\n'.join(comp[c][1].strip() for c in COMPONENTS)
    comp_tpls = '\n'.join(f'<template id="tpl-{c}">{comp[c][2]}</template>' for c in COMPONENTS)
    comp_regs = '\n'.join(
        f"registerDC('{c}', (function () {{\n{comp[c][3].strip()}\nreturn Component;\n}})(), document.getElementById('tpl-{c}'));"
        for c in COMPONENTS)
    script_tags = '\n'.join(f'<script src="{s}"></script>' for s in scripts)
    pas = f'\n<script src="pas.js?v={PAS}"></script>' if name == 'Main' else ''
    page = f'''<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Modeck – brand manuál · {TITLES[name]}</title>
<meta name="description" content="Brand manuál Modeck: logo, barvy, písmo, fotky, videa a podklady ke stažení.">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
{script_tags}
{comp_helmets}
{helmet.strip()}
</head>
<body>
<div id="app"></div>
{comp_tpls}
<template id="tpl">{xdc}</template>
<script src="downloads.js"></script>
<script src="morphdom.min.js"></script>
<script src="runtime.js"></script>
<script>
{comp_regs}
(function () {{
{logic.strip()}
mountDC(Component, document.getElementById('tpl'), document.getElementById('app'));
}})();
</script>{pas}
</body>
</html>
'''
    open(os.path.join(out, fn), 'w', encoding='utf-8').write(menu.vloz(sub(page), ACTIVE[name]))
    print('OK', fn)

shutil.copy(os.path.join(repo, 'src', 'runtime.js'), os.path.join(out, 'runtime.js'))
shutil.copy(os.path.join(repo, 'src', 'morphdom.min.js'), os.path.join(out, 'morphdom.min.js'))
shutil.copy(os.path.join(here, 'pas.js'), os.path.join(out, 'pas.js'))
shutil.copy(os.path.join(here, 'downloads.js'), os.path.join(out, 'downloads.js'))
shutil.copy(os.path.join(repo, 'public', 'assets', 'modeck-piktogram.svg'), os.path.join(out, 'favicon.svg'))

import build_online  # sekce Online (kampaně), viz src/build_online.py
build_online.build(out)

import build_karusely  # sekce Karusely, viz src/build_karusely.py
build_karusely.build(out)

import build_zdroje  # katalog materiálů pro Publikaci (Vybrat z brand manuálu), viz src/build_zdroje.py
build_zdroje.build(out)

import build_utm  # UTM pro agenturu, viz src/build_utm.py
build_utm.build(out)

import google_obrazky  # výřezy fotek pro Google Ads (Propagovat → Google), viz src/google_obrazky.py
google_obrazky.build(out)

# Interní část (jen po přihlášení, hlídá functions/_middleware.js): Přehled webu a Publikace na sítě
for k in ('prehled', 'publikace'):
    os.makedirs(os.path.join(out, k), exist_ok=True)
    t = open(os.path.join(here, 'interni', k + '.html'), encoding='utf-8').read()
    open(os.path.join(out, k, 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-site' if k == 'publikace' else k))
    print('OK', k + '/index.html')
# Nová reklama z brand manuálu (tlačítko Propagovat) – /publikace/reklama/
os.makedirs(os.path.join(out, 'publikace', 'reklama'), exist_ok=True)
t = open(os.path.join(here, 'interni', 'reklama.html'), encoding='utf-8').read()
open(os.path.join(out, 'publikace', 'reklama', 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-meta'))
print('OK publikace/reklama/index.html')
# Nová reklama Google Ads (Vyhledávání, Performance Max, Demand Gen z fotek) – /publikace/reklama-google/
os.makedirs(os.path.join(out, 'publikace', 'reklama-google'), exist_ok=True)
t = open(os.path.join(here, 'interni', 'reklama-google.html'), encoding='utf-8').read()
open(os.path.join(out, 'publikace', 'reklama-google', 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-google'))
print('OK publikace/reklama-google/index.html')
# Správa kampaní (Meta + Google Ads: zapnout, pozastavit, rozpočet, název, smazat) – /publikace/kampane/
os.makedirs(os.path.join(out, 'publikace', 'kampane'), exist_ok=True)
t = open(os.path.join(here, 'interni', 'kampane.html'), encoding='utf-8').read()
open(os.path.join(out, 'publikace', 'kampane', 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-sprava'))
print('OK publikace/kampane/index.html')
# Průvodce kampaněmi (co Meta a Google nabízí, struktura pro Modeck) – /publikace/pruvodce/
os.makedirs(os.path.join(out, 'publikace', 'pruvodce'), exist_ok=True)
t = open(os.path.join(here, 'interni', 'pruvodce.html'), encoding='utf-8').read()
open(os.path.join(out, 'publikace', 'pruvodce', 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-pruvodce'))
print('OK publikace/pruvodce/index.html')
# Instagram strategie (konkurence, co funguje, náměty, strategie, komentáře) – /publikace/instagram/
os.makedirs(os.path.join(out, 'publikace', 'instagram'), exist_ok=True)
t = open(os.path.join(here, 'interni', 'instagram.html'), encoding='utf-8').read()
open(os.path.join(out, 'publikace', 'instagram', 'index.html'), 'w', encoding='utf-8').write(menu.vloz(t, 'pub-ig'))
print('OK publikace/instagram/index.html')
# Widget statistik (malé okno, instalovatelné jako aplikace na Macu i Windows) – /prehled/widget/, bez menu
os.makedirs(os.path.join(out, 'prehled', 'widget'), exist_ok=True)
shutil.copy(os.path.join(here, 'interni', 'widget.html'), os.path.join(out, 'prehled', 'widget', 'index.html'))
print('OK prehled/widget/index.html')
