"""Sekce Karusely brand manuálu: přehled (karusely.html) a detail každého karuselu (karusel-<slug>.html).

Data jsou v brand/src/karusely.json (stejný tvar jako online.json), soubory v brand/public/assets/karusely-1/<slug>/
(karusel_4x5 = slidy, video = karusel jako video s hudbou, hudba = MP3, texty, _n = náhledy).
Karty, tlačítka Publikovat/Propagovat i stahování ZIP přebírá z build_online.py.
Assety mají dlouhou cache: při výměně souborů založ novou složku (karusely-2 …).
"""
import json
import os

import build_online as bo
import menu

HERE = os.path.dirname(os.path.abspath(__file__))
e = bo.e
bo.KIND.setdefault('hudba', 'Hudba')
TABS = [('karusel', 'Karusely'), ('video', 'Videa'), ('hudba', 'Hudba')]
CSS = ('.it[data-k=hudba] .pv{background:#1A1816}'
       '.cg{grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),420px))}.ca>img{aspect-ratio:4/5!important;max-height:none!important}')


def item(i, c):
    h = bo.item(i, c)
    return h.replace(f'{e(i["dim"])} px · ', f'{e(i["dim"])} · ') if i['kind'] == 'hudba' else h


def page(title, body, js=True):
    return menu.vloz(bo._page(title, body, js).replace('</style>', CSS + '</style>', 1), 'karusely')


def build(out):
    data = json.load(open(os.path.join(HERE, 'karusely.json'), encoding='utf-8'))
    cards = ''
    for c in data:
        cnt = {k: sum(1 for i in c['items'] if i['kind'] == k) for k, _ in TABS}
        slidu = next((i['note'] for i in c['items'] if i['kind'] == 'karusel'), '')
        tg = ''.join(f'<span>{t}</span>' for t in (slidu, 'Video 9:16 s hudbou' if cnt['video'] else '', 'Hudba MP3' if cnt['hudba'] else '', 'Texty') if t)
        cards += (f'<a class="ca" href="{c["page"]}"><img src="{e(c["cover"])}" alt="">'
                  f'<div><p style="font-size:13px;font-weight:600;color:#8A5E3E">{e(c.get("datum", ""))}</p><h2>{e(c["title"])}</h2><p>{e(c["desc"])}</p>'
                  f'<div class="tg">{tg}</div><span class="b s">Otevřít karusel →</span></div></a>')
        chips = f'<button type="button" class="chip" data-k="vse" aria-pressed="true">Vše<i>{len(c["items"])}</i></button>' + ''.join(
            f'<button type="button" class="chip" data-k="{k}" aria-pressed="false">{t}<i>{cnt[k]}</i></button>' for k, t in TABS if cnt[k])
        texts = ''.join(f'<details{" open" if n == 0 else ""}><summary><b>{e(t["title"])}</b><small>{e(t["sub"])}</small></summary><div><pre>{e(t["body"])}</pre><button type="button" class="b s" data-copy>Kopírovat</button></div></details>'
                        for n, t in enumerate(c['texts']))
        mp3 = next((i['file'] for i in c['items'] if i['kind'] == 'hudba'), '')
        body = f'''<section class="hero"><div><a class="back" href="karusely.html">← Všechny karusely</a><h1>{e(c['title'])}</h1><p class="lead">{e(c['desc'])} Kliknutím na náhled otevřeš slidy ve velkém a listuješ šipkami.</p>
{f'<audio controls preload="none" src="{e(mp3)}" style="width:min(100%,420px);margin-top:6px"></audio>' if mp3 else ''}</div>
<div class="acts"><button type="button" class="b" data-zip="{e(c['zip'])}" data-files="{bo.jattr(c['all'])}">{bo.DL}Stáhnout vše · {round(c['bytes'] / 1e6)} MB</button><a class="b o" href="#texty">Texty k příspěvku</a></div></section>
<div class="bar"><div class="chips" role="group" aria-label="Filtr formátů">{chips}</div><div class="seg" role="group" aria-label="Zobrazení"><button type="button" data-view="grid" aria-pressed="true">{bo.IC_GRID}Dlaždice</button><button type="button" data-view="rows" aria-pressed="false">{bo.IC_ROWS}Řádky</button></div></div>
<div class="grid">{''.join(item(i, c) for i in c['items'])}</div>
<section class="txt" id="texty"><div class="hd"><div><h2>Texty k příspěvku</h2><p class="lead" style="margin-top:10px">Klikni na Kopírovat a vlož. Odkazy mají UTM podle <a href="utm.html" style="color:#8A5E3E;font-weight:600">pravidel pro agenturu</a>.</p></div><div class="acts"><button type="button" class="b s" data-copyall>Kopírovat všechny texty</button><a class="b s o" href="{e(c['txt'])}" download>{bo.DL}Texty TXT</a></div></div>{texts}
{f'<p class="lead" style="font-size:15px;margin-top:22px">Hudba: {e(c["music"])}</p>' if c.get('music') else ''}</section>
<dialog aria-label="Náhled formátu"><div class="lb"><div class="st"></div><span class="cp"></span><div class="acts"><button type="button" class="b s o pr">← Předchozí</button><button type="button" class="b s o nx">Další →</button><a class="b s dl" download>{bo.DL}Stáhnout</a><button type="button" class="b s o cl">Zavřít</button></div></div></dialog>'''
        open(os.path.join(out, c['page']), 'w', encoding='utf-8').write(page(c['title'], body))
        print('OK', c['page'])
    body = f'''<section class="hero"><div><p class="ey">03 · Kampaně</p><h1>Karusely</h1><p class="lead">Karusely pro Instagram, Facebook a LinkedIn. U každého najdeš slidy, video s hudbou, samotnou hudbu a texty k příspěvku.</p></div></section>
<div class="cg">{cards}</div>'''
    open(os.path.join(out, 'karusely.html'), 'w', encoding='utf-8').write(page('Karusely', body, js=False))
    print('OK karusely.html')
