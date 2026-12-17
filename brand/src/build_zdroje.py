"""Katalog materiálů pro Publikaci (/publikace/zdroje.json): všechny reels, karusely a formáty online kampaní,
které jdou na sítě. Publikace z něj nabízí „Vybrat z brand manuálu“, takže není potřeba klikat na Publikovat
na stránce Reels / Karusely / Online. Obsah položky = stejný balík, jaký posílá tlačítko Publikovat.
Soubor leží v /publikace/ (za přihlášením, bez dlouhé cache assetů)."""
import json
import os
import re

import build_online as bo

HERE = os.path.dirname(os.path.abspath(__file__))


def _abs(u):
    return u if not u or u.startswith(('/', 'http')) else '/' + u


def _reels():
    s = open(os.path.join(HERE, 'project', 'Reels.dc.html'), encoding='utf-8').read()
    i = s.index('[', s.index('var C'))
    C, _ = json.JSONDecoder().raw_decode(s[i:])
    out = []
    for c in C:
        if not c.get('reel'):
            continue
        thumb = c['formats'][0].get('thumb') if c.get('formats') else None
        out.append({'skupina': 'Reels', 'nazev': f"Reel {c['num']} · {c['title']}", 'popis': '9:16 video · ' + c.get('dur', ''),
                    'thumb': c.get('cover') or thumb, 'typ': 'reel',
                    'pub': {'typ': 'reel', 'zdroj': 'reel:' + c['num'], 'url': c['reel'], 'soubor': c.get('reelFile'),
                            'nazev': f"Reel {c['num']} · {c['title']}",
                            'text': c['claim'] + '\n\n' + c['caption'] + '\n\n#modeck #homeoffice #desksetup #pracovnistul',
                            'ytNazev': c['title'] + ' – ' + c['claim'] + ' | Modeck', 'obal': thumb}})
    return out[::-1]  # nejnovější nahoře


def _kampane(soubor, skupina):
    data = json.load(open(os.path.join(HERE, soubor), encoding='utf-8'))
    out = []
    for c in data:
        slug = c['page'].replace('online-', '').replace('.html', '')
        for i in c['items']:
            pub = bo.publikace(c, i)
            if not pub:
                continue
            zd = f'online:{slug}-{pub.pop("klic")}'
            pub.update(zdroj=zd, urls=[_abs(u) for u in i['open']], nazev=f"{c['title']} · {i['title']} {i['dim']}")
            if pub.get('obal'):
                pub['obal'] = _abs(pub['obal'])
            out.append({'skupina': skupina, 'kampan': c['title'], 'nazev': f"{c['title']} · {i['title']}",
                        'popis': f"{i['dim']} · {i['note']}", 'thumb': _abs(i['thumb']), 'typ': pub['typ'], 'pub': pub})
    return out


def build(out):
    zdroje = _reels() + _kampane('karusely.json', 'Karusely') + _kampane('online.json', 'Online kampaně')
    os.makedirs(os.path.join(out, 'publikace'), exist_ok=True)
    json.dump(zdroje, open(os.path.join(out, 'publikace', 'zdroje.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('OK publikace/zdroje.json', len(zdroje), 'položek')
