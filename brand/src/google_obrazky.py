"""Výřezy fotek brand manuálu pro Google Ads (Performance Max, Demand Gen).
Google chce přesné poměry: na šířku 1,91:1 (1200×628), čtverec 1:1 (1200×1200), na výšku 4:5 (960×1200)
a logo 1:1. Výstup: public/assets/google/<foto>-l.jpg / -s.jpg / -p.jpg, logo-1x1.png, seznam.json.
Spouští build_brand.py; hotové soubory se znovu negenerují."""
import json, os
from PIL import Image

FOTKY = ['setup-cerny-modeck', 'setup-grafik', 'setup-programator',
         'studio-tablet-notebook', 'studio-mobil-tablet', 'studio-tablet', 'modeck-dub-drzak-mobil',
         'detail-hrana-desky', 'detail-notebook', 'detail-policka', 'detail-noha']
POMERY = {'l': (1200, 628), 's': (1200, 1200), 'p': (960, 1200)}


def vyrez(im, w, h):
    W, H = im.size
    if W / H > w / h:
        nw = round(H * w / h); x = (W - nw) // 2; im = im.crop((x, 0, x + nw, H))
    else:
        nh = round(W * h / w); y = (H - nh) // 2; im = im.crop((0, y, W, y + nh))
    return im.resize((w, h), Image.LANCZOS)


def build(public):
    src, out = os.path.join(public, 'assets', 'fotky'), os.path.join(public, 'assets', 'google')
    os.makedirs(out, exist_ok=True)
    seznam = []
    for f in FOTKY:
        p = os.path.join(src, f + '.jpg')
        if not os.path.exists(p):
            continue
        im = None
        for k, (w, h) in POMERY.items():
            cil = os.path.join(out, f'{f}-{k}.jpg')
            if not os.path.exists(cil):
                im = im or Image.open(p).convert('RGB')
                vyrez(im, w, h).save(cil, quality=86)
        seznam.append({'id': f, 'nahled': f'/assets/google/{f}-s.jpg'})
    logo = os.path.join(out, 'logo-1x1.png')
    if not os.path.exists(logo):
        l = Image.open(os.path.join(public, 'assets', 'ostatni', 'modeck-logo-svetle.png'))
        bg = Image.new('RGBA', (1200, 1200), (17, 17, 17, 255)); w = 900; h = round(l.height * w / l.width)
        bg.alpha_composite(l.resize((w, h), Image.LANCZOS), ((1200 - w) // 2, (1200 - h) // 2))
        bg.convert('RGB').save(logo)
    json.dump(seznam, open(os.path.join(out, 'seznam.json'), 'w'), ensure_ascii=False)
    return seznam


if __name__ == '__main__':
    print(build(os.path.join(os.path.dirname(__file__), '..', 'public')))
