"""Stránka UTM pro agenturu (brand.modeck.cz/utm.html).
Jedno pravidlo pro všechny odkazy z kampaní: kanály, kódová jména kampaní, utm_content a generátor odkazu.
Kampaně a cílové stránky bere z online.json (pole utm, cil, cil_banner)."""
import html
import json
import os

import build_online as bo
import menu

HERE = os.path.dirname(os.path.abspath(__file__))
e = html.escape

# (id, skupina, název, utm_source, utm_medium, kdy použít, banner)
KANALY = [
    ('meta', 'Placená reklama', 'Meta Ads (Facebook a Instagram)', 'meta', 'paid', 'Všechny reklamy ve Správci reklam, i propagované příspěvky a reels.', False),
    ('google', 'Placená reklama', 'Google Ads: Vyhledávání, Performance Max, Demand Gen, YouTube', 'google', 'cpc', 'Textové a video reklamy, Performance Max, Demand Gen.', False),
    ('google-d', 'Placená reklama', 'Google Ads: bannery a animace (Display)', 'google', 'display', 'Statické bannery a GIF animace z balíku kampaně.', True),
    ('sklik', 'Placená reklama', 'Sklik: Vyhledávání', 'seznam', 'cpc', 'Textové reklamy na Seznamu.', False),
    ('sklik-d', 'Placená reklama', 'Sklik: bannery a animace (Obsahová síť)', 'seznam', 'display', 'Statické bannery a GIF animace z balíku kampaně.', True),
    ('linkedin-ads', 'Placená reklama', 'LinkedIn Ads', 'linkedin', 'paid', 'Sponzorované příspěvky a dokumenty.', False),
    ('tiktok-ads', 'Placená reklama', 'TikTok Ads', 'tiktok', 'paid', 'Reklamy v TikTok Ads Manageru.', False),
    ('ig-stories', 'Naše sítě (zdarma)', 'Instagram Stories, nálepka s odkazem', 'instagram', 'stories', 'Odkaz ve story. Bio na Instagramu se neřeší, viz pravidlo 6.', False),
    ('fb-post', 'Naše sítě (zdarma)', 'Facebook, příspěvek s odkazem', 'facebook', 'post', 'Odkaz v textu nebo v komentáři příspěvku.', False),
    ('yt-video', 'Naše sítě (zdarma)', 'YouTube, popis videa', 'youtube', 'video', 'Odkaz v popisu dlouhého videa.', False),
    ('yt-shorts', 'Naše sítě (zdarma)', 'YouTube Shorts', 'youtube', 'shorts', 'Odkaz v popisu nebo v komentáři Shorts.', False),
    ('li-post', 'Naše sítě (zdarma)', 'LinkedIn, příspěvek nebo obrázek s odkazem', 'linkedin', 'post', 'Běžný příspěvek s odkazem.', False),
    ('li-video', 'Naše sítě (zdarma)', 'LinkedIn, video', 'linkedin', 'video', 'Nativní video s odkazem v textu.', False),
    ('li-karusel', 'Naše sítě (zdarma)', 'LinkedIn, karusel (dokument PDF)', 'linkedin', 'karusel', 'PDF nahrané jako dokument.', False),
    ('pinterest', 'Naše sítě (zdarma)', 'Pinterest', 'pinterest', 'pin', 'Cílový odkaz pinu.', False),
    ('x', 'Naše sítě (zdarma)', 'X (Twitter)', 'x', 'video', 'Příspěvek s videem a odkazem.', False),
    ('newsletter', 'E-mail a spolupráce', 'Náš newsletter', 'newsletter', 'email', 'Tlačítka a odkazy v e-mailu.', False),
    ('influencer', 'E-mail a spolupráce', 'Tvůrce obsahu (influencer)', 'jmeno-tvurce', 'influencer', 'Každý tvůrce má vlastní odkaz. Jako utm_source dej jeho přezdívku, např. jana-tvori.', False),
]

CONTENT = [
    ('reel-9x16', 'Reels, Stories, TikTok, Shorts (video 9:16)'),
    ('video-4x5', 'Video na výšku 4:5'),
    ('video-1x1', 'Video čtverec 1:1'),
    ('video-16x9', 'Video na šířku 16:9'),
    ('karusel-4x5', 'Karusel na výšku'),
    ('karusel-1x1', 'Karusel čtverec'),
    ('story-9x16', 'Statické stories'),
    ('banner-300x250', 'Banner, za pomlčku vždy rozměr (banner-728x90, banner-1200x628…)'),
    ('animace-300x250', 'Animovaný GIF banner, za pomlčku rozměr'),
    ('pin', 'Pin na Pinterestu'),
    ('tlacitko', 'Tlačítko v e-mailu (druhý odkaz v textu: odkaz-text)'),
]

PRAVIDLA = [
    ('Vždy všechny tři', 'Každý odkaz na náš web má <code>utm_source</code>, <code>utm_medium</code> a <code>utm_campaign</code>. Doporučujeme přidat i <code>utm_content</code> s formátem reklamy.'),
    ('Jen malá písmena', 'Bez diakritiky a bez mezer. Víc slov spoj pomlčkou: <code>otestuj-zdarma</code>, ne <code>Otestuj_Zdarma</code>. Velká a malá písmena se v měření počítají jako dva různé zdroje.'),
    ('Kampaň nevymýšlej', '<code>utm_campaign</code> je vždy kódové jméno z tabulky níže. Stejná kampaň má stejné jméno na všech sítích. Novou kampaň založíme my v brand manuálu.'),
    ('Odkazy kopíruj', 'V každé kampani jsou v sekci Texty pro agenturu hotové odkazy. Kopíruj je, nebo si je sestav v generátoru na této stránce. Ručně nic nepřepisuj.'),
    ('Doména bez www', 'E-shop je <code>https://modeck.cz</code>, web s konfigurátorem <code>https://web.modeck.cz</code>, rozcestník sítí <code>https://bio.modeck.cz</code>.'),
    ('Bio a vnitřní odkazy nech být', 'Odkaz v biu Instagramu (bio.modeck.cz) si UTM přidává sám. UTM nikdy nedávej na odkazy mezi našimi stránkami.'),
]


def build(out):
    data = json.load(open(os.path.join(HERE, 'online.json'), encoding='utf-8'))
    kamp = [{'utm': c['utm'], 'nazev': c['title'], 'cil': c['cil'], 'cilb': c.get('cil_banner') or c['cil'], 'page': c['page']} for c in data]
    kan = [{'id': k[0], 'sk': k[1], 'n': k[2], 's': k[3], 'm': k[4], 'b': k[6]} for k in KANALY]

    rows_k, last = '', None
    for k in KANALY:
        if k[1] != last:
            rows_k += f'<tr class="g"><th colspan="4">{e(k[1])}</th></tr>'
            last = k[1]
        rows_k += f'<tr><td>{e(k[2])}</td><td><code>{e(k[3])}</code></td><td><code>{e(k[4])}</code></td><td>{e(k[5])}</td></tr>'
    rows_c = ''.join(
        f'<tr><td><a href="{e(c["page"])}">{e(c["title"])}</a></td><td><code>{e(c["utm"])}</code></td><td><code>{e(c["cil"])}</code>'
        + (f'<br><small>bannery: <code>{e(c["cil_banner"])}</code></small>' if c.get('cil_banner') else '') + '</td></tr>' for c in data)
    rows_o = ''.join(f'<tr><td><code>{e(a)}</code></td><td>{e(b)}</td></tr>' for a, b in CONTENT)
    prav = ''.join(f'<li><b>{e(t)}</b><span>{p}</span></li>' for t, p in PRAVIDLA)
    opt_k = ''.join(f'<option value="{i}">{e(c["nazev"])} · {e(c["utm"])}</option>' for i, c in enumerate(kamp))
    opt_s, last = '', None
    for i, k in enumerate(KANALY):
        if k[1] != last:
            opt_s += ('</optgroup>' if last else '') + f'<optgroup label="{e(k[1])}">'
            last = k[1]
        opt_s += f'<option value="{i}">{e(k[2])}</option>'
    opt_s += '</optgroup>'
    opt_o = '<option value="">bez utm_content</option>' + ''.join(f'<option>{e(a)}</option>' for a, _ in CONTENT)

    body = f'''<section class="hero"><div><p class="ey">03 · Kampaně</p><h1>UTM pro agenturu</h1>
<p class="lead">Každý odkaz z reklamy, příspěvku nebo e-mailu, který vede na náš web, musí mít UTM. Díky nim víme, která síť a která reklama přivedla návštěvu i nákup. Tady je jedno pravidlo pro všechno a generátor, který odkaz sestaví za tebe.</p></div></section>

<section class="u gen" id="generator" aria-labelledby="gh"><h2 id="gh">Generátor odkazu</h2>
<div class="frm">
<label>Kampaň<select id="gk">{opt_k}</select></label>
<label>Kde odkaz použiješ<select id="gs">{opt_s}</select></label>
<label id="gjw" hidden>Přezdívka tvůrce<input id="gj" placeholder="např. jana-tvori" autocomplete="off"></label>
<label>Formát (utm_content)<select id="go">{opt_o}</select></label>
<label class="w">Cílová stránka<input id="gc" inputmode="url" autocomplete="off"><small>Doplní se podle kampaně. Změň ji jen tehdy, když reklama vede na jinou stránku webu.</small></label>
</div>
<div class="out"><code id="gu"></code><button type="button" class="b s" id="gcp">Kopírovat odkaz</button></div>
<p class="note" id="gmeta"></p></section>

<section class="u" aria-labelledby="ph"><h2 id="ph">Šest pravidel</h2><ol class="pr">{prav}</ol></section>

<section class="u" aria-labelledby="kh"><h2 id="kh">Kanály: utm_source a utm_medium</h2>
<p class="lead">Zdroj a médium vždy podle tohoto seznamu, i když síť nabízí jiné pojmenování.</p>
<div class="tw"><table><thead><tr><th>Kde</th><th>utm_source</th><th>utm_medium</th><th>Kdy</th></tr></thead><tbody>{rows_k}</tbody></table></div></section>

<section class="u" aria-labelledby="ch"><h2 id="ch">Kampaně: utm_campaign a cílová stránka</h2>
<div class="tw"><table><thead><tr><th>Kampaň</th><th>utm_campaign</th><th>Kam odkaz vede</th></tr></thead><tbody>{rows_c}</tbody></table></div></section>

<section class="u" aria-labelledby="oh"><h2 id="oh">Formát: utm_content</h2>
<p class="lead">Podle utm_content poznáme, který formát fungoval nejlíp. Používej tyto hodnoty.</p>
<div class="tw"><table><thead><tr><th>utm_content</th><th>Formát</th></tr></thead><tbody>{rows_o}</tbody></table></div></section>

<section class="u" aria-labelledby="sh"><h2 id="sh">Nastavení v reklamních systémech</h2>
<div class="cards">
<div class="cd"><h3>Meta Ads</h3><p>Do reklamy vlož cílovou stránku bez UTM. UTM dej do pole <b>Parametry URL</b> (sekce Sledování):</p><code class="blk">utm_source=meta&amp;utm_medium=paid&amp;utm_campaign=KAMPAN&amp;utm_content={{{{ad.name}}}}</code><p>Reklamy pak pojmenuj podle formátu z tabulky (např. <code>reel-9x16</code>), utm_content se doplní samo.</p></div>
<div class="cd"><h3>Google Ads</h3><p>Nech zapnuté <b>automatické značkování</b> (gclid). UTM vlož do <b>Přípony konečné URL</b> na úrovni kampaně:</p><code class="blk">utm_source=google&amp;utm_medium=cpc&amp;utm_campaign=KAMPAN</code><p>U kampaní s bannery a animacemi použij <code>utm_medium=display</code>.</p></div>
<div class="cd"><h3>Sklik</h3><p>UTM vlož přímo do cílové URL reklamy. Vyhledávání <code>utm_source=seznam&amp;utm_medium=cpc</code>, bannery v obsahové síti <code>utm_source=seznam&amp;utm_medium=display</code>.</p></div>
<div class="cd"><h3>Spolupráce s tvůrci</h3><p>Každý tvůrce dostane vlastní odkaz: <code>utm_source=jeho-prezdivka</code>, <code>utm_medium=influencer</code> a kampaň podle spolupráce. Vytvoř ho v generátoru výše a pošli nám seznam odkazů.</p></div>
</div></section>

<section class="u" aria-labelledby="mh"><h2 id="mh">Kde výsledky uvidíme</h2>
<ul class="ls"><li><b>Přehled webu</b> v brand manuálu: zdroje návštěv webu, e-shopu a bio.modeck.cz, vstupy do pokladny a nákupy.</li>
<li><b>Shopify</b>: statistiky e-shopu podle zdroje a kampaně.</li>
<li><b>web.modeck.cz</b> si UTM z reklamy pamatuje a předá je e-shopu, když návštěvník klikne na Koupit. Nákup se tak připíše správné reklamě.</li></ul></section>

<section class="u" aria-labelledby="xh"><h2 id="xh">Než reklamu spustíš</h2>
<ul class="ck"><li>Klikni na odkaz a zkontroluj, že se otevře správná stránka a UTM v adrese zůstaly.</li>
<li>Jedna kampaň má na všech sítích stejné <code>utm_campaign</code>.</li>
<li>Žádná velká písmena, mezery ani diakritika.</li>
<li>Seznam odkazů (síť, formát, odkaz) pošli Petrovi na <a href="mailto:petr@modeck.cz">petr@modeck.cz</a>, ať ví, co a kde běží.</li></ul></section>
<script>
(function(){{var K={json.dumps(kamp, ensure_ascii=False)},S={json.dumps(kan, ensure_ascii=False)};
var $=function(i){{return document.getElementById(i)}},last={{}};
function slug(s){{return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}}
function cil(){{var k=K[$('gk').value],s=S[$('gs').value];return s.b?k.cilb:k.cil}}
function auto(){{var c=cil();if(!$('gc').value||$('gc').value===last.c){{$('gc').value=c}}last.c=c}}
function go(){{var k=K[$('gk').value],s=S[$('gs').value];$('gjw').hidden=s.id!=='influencer';
 var src=s.id==='influencer'?(slug($('gj').value)||'jmeno-tvurce'):s.s;
 var p='utm_source='+src+'&utm_medium='+s.m+'&utm_campaign='+k.utm+($('go').value?'&utm_content='+$('go').value:'');
 var u=$('gc').value.trim()||cil(),h='';var i=u.indexOf('#');if(i>-1){{h=u.slice(i);u=u.slice(0,i)}}
 $('gu').textContent=u+(u.indexOf('?')>-1?'&':'?')+p+h;
 $('gmeta').innerHTML=s.id==='meta'?'V Meta Ads vlož do pole Parametry URL jen: <code>'+p.replace(/&utm_content=[^&]*/,'')+'&amp;utm_content={{{{ad.name}}}}</code>':(s.id==='google'||s.id==='google-d')?'V Google Ads vlož do Přípony konečné URL jen: <code>'+p.replace(/&utm_content=[^&]*/,'')+'</code>':''}}
$('gk').onchange=$('gs').onchange=function(){{auto();go()}};['go','gc','gj'].forEach(function(i){{$(i).addEventListener('input',go)}});
$('gcp').onclick=function(){{var b=this,t=b.textContent;navigator.clipboard&&navigator.clipboard.writeText($('gu').textContent).then(function(){{b.textContent='Zkopírováno ✓';setTimeout(function(){{b.textContent=t}},1800)}})}};
auto();go()}})();
</script>'''
    css = '''<style>
body{font-feature-settings:'calt' 0}
.u{padding-top:56px}.u h2{font-size:clamp(28px,3.4vw,40px);margin-bottom:14px}.u .lead{margin-bottom:18px}
code{font:500 .92em ui-monospace,SFMono-Regular,Menlo,monospace;background:#ECE7E1;border-radius:6px;padding:2px 6px;overflow-wrap:anywhere}
.gen{background:#FFFFFF;border:1px solid #E4DED7;border-radius:26px;padding:32px;margin-top:8px}
.frm{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px 20px}
.frm label{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600;color:#3F3A35}.frm label.w{grid-column:1/-1}.frm label[hidden]{display:none}
.frm small{font-weight:400;color:#6B6660;font-size:13px}
.frm select,.frm input{min-height:48px;padding:0 14px;border-radius:12px;border:1.5px solid #D9D4CE;background:#FFFFFF;font:500 15px Inter,sans-serif;color:#111111}
.frm select:focus,.frm input:focus{border-color:#C89D7C;outline:none;box-shadow:0 0 0 3px rgba(200,157,124,.3)}
.out{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:22px;padding:16px;border-radius:16px;background:#F6F4F1;border:1px dashed #C89D7C}
.out code{flex:1 1 420px;background:none;padding:0;font-size:15px;line-height:1.5;color:#111111}
.note{margin:12px 0 0;font-size:14px;color:#5A5550}.note:empty{display:none}
.pr{list-style:none;counter-reset:p;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:14px}
.pr li{counter-increment:p;background:#FFFFFF;border:1px solid #E4DED7;border-radius:18px;padding:20px 22px 20px 64px;position:relative;display:flex;flex-direction:column;gap:6px;font-size:15px;color:#4A4540}
.pr li::before{content:counter(p);position:absolute;left:20px;top:18px;width:30px;height:30px;border-radius:50%;background:#C89D7C;color:#111;font:700 15px/30px Inter,sans-serif;text-align:center}
.pr b{font-family:'Inter Tight',Inter,sans-serif;font-size:18px;color:#111111}
.tw{overflow-x:auto;background:#FFFFFF;border:1px solid #E4DED7;border-radius:18px}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:13px 18px;border-bottom:1px solid #EEE9E3;vertical-align:top}
thead th{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#8A5E3E;background:#FBFAF8}tr.g th{background:#F4F0EB;font-size:13px;color:#3F3A35;letter-spacing:.04em}
tbody tr:last-child td{border-bottom:0}td small{color:#6B6660}td a{color:#8A5E3E;font-weight:600}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}
.cd{background:#FFFFFF;border:1px solid #E4DED7;border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:10px}.cd h3{font-size:21px}.cd p{margin:0;font-size:15px;color:#4A4540}
code.blk{display:block;padding:12px 14px;border-radius:10px;line-height:1.5}
.ls,.ck{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:10px;font-size:16px;color:#3F3A35;max-width:820px}
.ck{list-style:none;padding:0}.ck li{padding-left:34px;position:relative}.ck li::before{content:"✓";position:absolute;left:0;top:0;width:24px;height:24px;border-radius:50%;background:#DDF5E8;color:#067A43;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center}
@media(max-width:760px){.gen{padding:22px}}
</style>'''
    page = bo._page('UTM pro agenturu', body, js=False).replace('</head>', css + '\n</head>', 1)
    page = page.replace('content="Online kampaně Modeck: videa, thumbnaily, karusely, bannery a texty ke stažení."',
                        'content="Jak používat UTM v kampaních Modeck: kanály, kampaně, formáty a generátor odkazů."')
    open(os.path.join(out, 'utm.html'), 'w', encoding='utf-8').write(menu.vloz(page, 'utm'))
    print('OK utm.html')
