#!/usr/bin/env python3
"""Sestaví statický web Modeck z návrhu (project/Design.dc.html).

Použití: python3 src/build.py <cesta k Design.dc.html> <výstupní složka>
- obsah <helmet> jde do <head>,
- markup <x-dc> do <template id="tpl">,
- logika (class Component) se vloží jako skript,
- každý /_blob/<id> se nahradí souborem z assets/ podle blobmap.json.
"""
import json, re, sys, os, shutil

src, out = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
html = open(src, encoding='utf-8').read()
blobmap = json.load(open(os.path.join(root, 'blobmap.json')))

def sub_blobs(s):
    def r(m):
        k = m.group(1)
        if k not in blobmap:
            raise SystemExit('Chybí asset pro /_blob/%s – přidej ho do blobmap.json' % k)
        return blobmap[k]
    return re.sub(r'/_blob/([0-9a-f]{32})', r, s)

helmet = re.search(r'<helmet>(.*?)</helmet>', html, re.S).group(1)
xdc = re.search(r'<x-dc>(.*?)</x-dc>', html, re.S).group(1)
xdc = xdc.replace(re.search(r'<helmet>.*?</helmet>', xdc, re.S).group(0), '')
konf = open(os.path.join(here, 'konfigurator.html'), encoding='utf-8').read()
if '<!-- KONFIGURATOR -->' not in xdc:
    raise SystemExit('V návrhu chybí značka <!-- KONFIGURATOR --> v sekci #vyber')
xdc = xdc.replace('<!-- KONFIGURATOR -->', konf)
logic = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', html, re.S).group(1)

import hashlib
ver = hashlib.sha1(b''.join(open(os.path.join(here, n), 'rb').read() for n in ('konfigurator.css', 'konfigurator.js', 'runtime.js', 'mereni.js'))).hexdigest()[:8]

head = f'''<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Modeck – modulární systém na tvůj stůl</title>
<meta name="description" content="Modeck je základna na tvůj stůl s magnetickou lištou po celé hraně. Vyrábíme ho celý v Česku.">
<meta property="og:title" content="Modeck – modulární systém na tvůj stůl">
<meta property="og:description" content="Základna na tvůj stůl s magnetickou lištou. Poctivě a lokálně, celý z Česka.">
<meta property="og:image" content="assets/foto-hero-44ac58ec.jpg">
<meta property="og:type" content="website">
<link rel="icon" type="image/svg+xml" href="assets/modeck-piktogram.svg">
{sub_blobs(helmet).strip()}
<link rel="stylesheet" href="konfigurator.css?v={ver}">
</head>
<body>
<!-- skrytá kopie formuláře, aby ho našlo Netlify Forms -->
<form name="kontakt" data-netlify="true" data-netlify-honeypot="web" hidden><input name="jmeno"><input type="email" name="email"><input name="telefon"><input name="tema"><textarea name="zprava"></textarea><input name="souhlas"><input name="subject"><input name="web"></form>
<div id="app"></div>
<template id="tpl">{sub_blobs(xdc)}</template>
<script src="morphdom.min.js"></script>
<script src="runtime.js?v={ver}"></script>
<script>
{sub_blobs(logic).strip()}
mountDC(Component, document.getElementById('tpl'), document.getElementById('app'));
</script>
<script src="konfigurator.js?v={ver}"></script>
<script src="mereni.js?v={ver}"></script>
<script src="web.js"></script>
</body>
</html>
'''
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(head)
shutil.copy(os.path.join(here, 'runtime.js'), os.path.join(out, 'runtime.js'))
for n in ('konfigurator.css', 'konfigurator.js', 'mereni.js', 'web.js'):
    shutil.copy(os.path.join(here, n), os.path.join(out, n))
shutil.copy(os.path.join(here, 'morphdom.min.js'), os.path.join(out, 'morphdom.min.js'))
print('OK', os.path.join(out, 'index.html'), len(head), 'B')
