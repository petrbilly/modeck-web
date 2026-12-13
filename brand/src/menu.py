"""Levé menu brand manuálu (světlá varianta). Jedno místo pro všechny stránky:
build_brand.py (stránky z návrhu), build_online.py (kampaně) i Přehled a Publikace."""

LOGO = '/assets/ostatni/modeck-logo-tmave.svg'

# (klíč, popisek, adresa) – None = nadpis skupiny
NAV = [
    ('', 'Úvod', '/'),
    (None, 'Značka', None),
    ('logo', 'Logo a barvy', '/logo.html'),
    (None, 'Kampaně', None),
    ('online', 'Online kampaně', '/online.html'),
    ('reels', 'Reels', '/reels.html'),
    (None, 'Obsah', None),
    ('fotky', 'Fotky', '/fotky.html'),
    ('videa', 'Videa', '/videa.html'),
    ('kontakt', 'Kontakt', '/kontakt.html'),
    (None, 'Interní', 'zamek'),
    ('prehled', 'Přehled webu', '/prehled/'),
    ('publikace', 'Publikace na sítě', '/publikace/'),
    # podmenu Publikace na sítě: (klíč, popisek, adresa, 'sub', drobný popis)
    ('pub-site', 'Publikování na sítě', '/publikace/', 'sub', 'Instagram · Facebook · YouTube · LinkedIn'),
    ('pub-meta', 'Nová reklama Meta', '/publikace/reklama/', 'sub', 'Facebook a Instagram'),
    ('pub-google', 'Nová reklama Google Ads', '/publikace/reklama-google/', 'sub', 'Vyhledávání · Performance Max · Demand Gen'),
    ('pub-sprava', 'Správa kampaní', '/publikace/kampane/', 'sub', 'zapnout, pozastavit, rozpočet · Meta i Google'),
    ('pub-pruvodce', 'Průvodce kampaněmi', '/publikace/pruvodce/', 'sub', 'co Meta a Google nabízí · struktura pro Modeck'),
    ('seo', 'SEO', '/prehled/seo/'),
    # podmenu SEO (vzor brand manuálu AMiT)
    ('seo-index', 'SEO index', '/prehled/seo/', 'sub', 'modeck.cz · web · bio'),
    ('seo-kroky', 'Opravy krok po kroku', '/prehled/seo/kroky/', 'sub', 'červené opravit, zelené hotovo'),
    ('seo-stranky', 'Stránky webu', '/prehled/seo/stranky/', 'sub', 'skóre a co opravit u každé stránky'),
    ('seo-nove', 'Nové na webu', '/prehled/seo/nove/', 'sub', 'nové a změněné stránky'),
    ('seo-opravy', 'Hromadné opravy', '/prehled/seo/opravy/', 'sub', 'návrhy titulků, popisů a alt textů'),
    ('seo-plan', 'Plán SEO', '/prehled/seo/plan/', 'sub', 'co udělat a co je hotovo'),
]

CSS = '''
:root{--mw:248px}
body{padding-left:var(--mw)}
.mnu{position:fixed;inset:0 auto 0 0;width:var(--mw);z-index:50;display:flex;flex-direction:column;background:#FFFFFF;border-right:1px solid #E4DED7;font-family:Inter,system-ui,sans-serif;box-sizing:border-box;padding:22px 14px 18px;overflow-y:auto}
.mnu *{box-sizing:border-box}
.mnu .br{display:flex;flex-direction:column;gap:8px;padding:4px 10px 22px;text-decoration:none}
.mnu .br img{height:24px;width:auto;align-self:flex-start;display:block}
.mnu .br span{font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#8A5E3E}
.mnu nav{display:flex;flex-direction:column;gap:2px;flex:1}
.mnu .sk{margin:16px 10px 6px;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#8C8680;display:flex;align-items:center;gap:6px}
.mnu .sk svg{width:12px;height:12px}
.mnu nav a{position:relative;display:flex;align-items:center;min-height:40px;padding:0 12px;border-radius:10px;text-decoration:none;font-size:15px;font-weight:500;color:#3F3A35}
.mnu nav a:hover{background:#F4F0EB;color:#111111}
.mnu nav a[aria-current=page]{background:#F1EBE4;color:#111111;font-weight:600}
.mnu nav a[aria-current=page]::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3px;border-radius:3px;background:#C89D7C}
.mnu nav a.sub{min-height:0;padding:7px 12px 7px 24px;margin-left:12px;border-left:1px solid #E4DED7;border-radius:0 10px 10px 0;flex-direction:column;align-items:flex-start;gap:1px;font-size:14px}
.mnu nav a.sub small{font-size:11.5px;font-weight:400;color:#8C8680;line-height:1.3}
.mnu nav a.sub[aria-current=page]::before{top:6px;bottom:6px;left:-1px}
.mnu nav a.rod{font-weight:600;color:#111111}
.mnu .ft{display:flex;flex-direction:column;gap:8px;padding:18px 4px 0}
.mnu .shop{display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;border-radius:999px;background:#C89D7C;color:#111111;text-decoration:none;font-size:14px;font-weight:600}
.mnu .shop:hover{background:#D9B293}
.mnu .ft .wl{font-size:13px;color:#6B6660;text-decoration:none;padding:0 8px}.mnu .ft .wl:hover{color:#111111}
.mnu-top{display:none}
.mnu a:focus-visible,.mnu-top button:focus-visible{outline:3px solid #C89D7C;outline-offset:2px}
@media (max-width:900px){
 body{padding-left:0;padding-top:60px}
 .mnu-top{display:flex;position:fixed;inset:0 0 auto 0;height:60px;z-index:51;align-items:center;justify-content:space-between;padding:0 16px;background:rgba(255,255,255,.96);border-bottom:1px solid #E4DED7;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
 .mnu-top img{height:22px;display:block}
 .mnu-top button{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:1px solid #D9D4CE;border-radius:999px;background:#FFFFFF;font:600 14px Inter,sans-serif;color:#111111;cursor:pointer}
 .mnu{top:60px;transform:translateX(-100%);transition:transform .25s ease;box-shadow:0 20px 50px rgba(17,17,17,.12)}
 body.mnu-on .mnu{transform:none}
}
@media (prefers-reduced-motion:reduce){.mnu{transition:none}}
'''

ZAMEK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'


def html(active):
    polozky = []
    for k, t, h, *x in NAV:
        if k is None:
            polozky.append(f'<div class="sk">{ZAMEK if h == "zamek" else ""}{t}</div>')
        elif x and x[0] == 'sub':
            cur = ' aria-current="page"' if k == active else ''
            polozky.append(f'<a class="sub" href="{h}"{cur}>{t}<small>{x[1]}</small></a>')
        elif (k == 'publikace' and str(active).startswith('pub-')) or (k == 'seo' and str(active).startswith('seo-')):
            polozky.append(f'<a class="rod" href="{h}">{t}</a>')
        else:
            cur = ' aria-current="page"' if k == active else ''
            polozky.append(f'<a href="{h}"{cur}>{t}</a>')
    return (
        f'<div class="mnu-top"><a href="/" aria-label="Modeck – úvod brand manuálu"><img src="{LOGO}" alt="Modeck"></a>'
        '<button type="button" aria-expanded="false" aria-controls="mnu" onclick="var o=document.body.classList.toggle(\'mnu-on\');this.setAttribute(\'aria-expanded\',o)">Menu</button></div>'
        f'<aside class="mnu" id="mnu"><a class="br" href="/" aria-label="Modeck – úvod brand manuálu"><img src="{LOGO}" alt="Modeck"><span>Brand manuál</span></a>'
        f'<nav aria-label="Sekce brand manuálu">{"".join(polozky)}</nav>'
        '<div class="ft"><a class="shop" href="https://www.modeck.cz" target="_blank" rel="noopener">E-shop ↗</a>'
        '<a class="wl" href="https://web.modeck.cz" target="_blank" rel="noopener">web.modeck.cz ↗</a></div></aside>'
    )


def vloz(page, active):
    """Vloží menu do hotové stránky: CSS do <head>, HTML hned za <body>."""
    page = page.replace('</head>', f'<style>{CSS}</style>\n</head>', 1)
    return page.replace('<body>', '<body>\n' + html(active), 1)
