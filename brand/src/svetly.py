#!/usr/bin/env python3
"""Jednorázový převod zdrojů brand manuálu z tmavé na světlou variantu.

Použití: python3 brand/src/svetly.py brand/src/project/*.dc.html
Mapuje barvy tmavého stylu A na světlé (viz MODECK_01, sekce Světlé sekce).
Hodnoty klíče `bg` (ukázky loga na tmavém pozadí) nechává tak, jak jsou.
"""
import re, sys

BG = {  # pozadí a plochy
    '#0D0C0B': '#F6F4F1', '#13110F': '#EFECE8', '#1A1715': '#FFFFFF', '#201C19': '#F3F0EC',
    '#26211D': '#ECE7E1', '#2E2823': '#E4DED7', '#3A332D': '#D9D4CE', '#4A423B': '#CFC8C0',
    '#FAF9F7': '#111111',
}
LINE = {  # rámečky a linky
    '#26211D': '#E4DED7', '#2E2823': '#E4DED7', '#3A332D': '#D9D4CE', '#4A423B': '#CFC8C0',
    '#FAF9F7': '#111111', '#1A1715': '#FFFFFF', '#0D0C0B': '#F6F4F1',
}
TEXT = {  # písmo
    '#FAF9F7': '#111111', '#BDB6AE': '#5A5550', '#A3A3A3': '#6B6660', '#D9D4CE': '#4A4540',
    '#C89D7C': '#8A5E3E', '#0D0C0B': '#F6F4F1', '#26211D': '#ECE7E1',
}
HEX = re.compile(r'#[0-9A-Fa-f]{6}\b')
DECL = re.compile(r'(?P<p>[a-z-]+)(?P<s>\s*:\s*)(?P<v>[^;"{}]*)')


def mapuj(prop, val, bg_puvodni):
    def r(m):
        h = m.group(0).upper()
        if prop in ('background', 'background-color'):
            return BG.get(h, m.group(0))
        if prop.startswith('border') or prop in ('outline', 'box-shadow', 'stroke'):
            return LINE.get(h, m.group(0))
        if prop in ('color', 'fill', '-webkit-text-fill-color'):
            if h == '#111111' and bg_puvodni == '#FAF9F7':
                return '#FFFFFF'  # obrácené tlačítko: bílé → černé s bílým textem
            return TEXT.get(h, m.group(0))
        return m.group(0)
    return HEX.sub(r, val)


def blok(css):
    bg = re.search(r'background(?:-color)?\s*:\s*(#[0-9A-Fa-f]{6})', css)
    bgp = bg.group(1).upper() if bg else ''
    return DECL.sub(lambda m: m.group('p') + m.group('s') + mapuj(m.group('p'), m.group('v'), bgp), css)


def prevod(s):
    chran = []
    def schovej(m):
        chran.append(m.group(0)); return f'\x00{len(chran)-1}\x00'
    s = re.sub(r'''["']?bg["']?\s*:\s*["']#[0-9A-Fa-f]{6}["']''', schovej, s)
    s = re.sub(r'style="([^"]*)"', lambda m: 'style="' + blok(m.group(1)) + '"', s)
    s = re.sub(r'\{([^{}]*)\}', lambda m: '{' + blok(m.group(1)) + '}', s)
    # styly skládané v JS: 'color: ' + (a ? '#111111' : '#BDB6AE') apod.
    s = re.sub(r"'([^'\n]*:\s*)'\s*\+\s*\(([^()]*)\)", lambda m: "'" + m.group(1) + "' + (" + mapjs(m.group(1), m.group(2)) + ')', s)
    return re.sub(r'\x00(\d+)\x00', lambda m: chran[int(m.group(1))], s)


def mapjs(pre, expr):
    prop = re.search(r'([a-z-]+)\s*:\s*$', pre)
    if not prop:
        return expr
    p = prop.group(1)
    if p in ('color',):
        # aktivní pilulka: text #111111 na dubu zůstává, ostatní podle mapy
        return HEX.sub(lambda m: m.group(0) if m.group(0).upper() == '#111111' else TEXT.get(m.group(0).upper(), m.group(0)), expr)
    return mapuj(p, expr, '')


if __name__ == '__main__':
    for f in sys.argv[1:]:
        t = open(f, encoding='utf-8').read()
        n = prevod(t)
        open(f, 'w', encoding='utf-8').write(n)
        print('OK', f, sum(a != b for a, b in zip(t.split('\n'), n.split('\n'))), 'řádků')
