"""Sekce Online brand manuálu: přehled kampaní (online.html) a detail každé kampaně.

Data jsou v brand/src/online.json, soubory v brand/public/assets/kampane-1/.
Volá se z build_brand.py. Stránky jsou čistě statické (bez runtime.js).
Assety mají dlouhou cache: při změně souborů založ novou složku (kampane-2 …).
"""
import html
import menu
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
e = html.escape

NAV = [('logo.html', 'Logo'), ('reels.html', 'Reels'), ('online.html', 'Online'),
       ('fotky.html', 'Fotky'), ('videa.html', 'Videa'), ('kontakt.html', 'Kontakt')]
LOGO = 'assets/ostatni/modeck-logo-tmave.svg'
KIND = {'video': 'Video', 'thumbnail': 'Thumbnail', 'karusel': 'Karusel', 'animace': 'Animace', 'banner': 'Banner'}
TABS = [('video', 'Videa'), ('thumbnail', 'Thumbnaily'), ('karusel', 'Karusely'), ('animace', 'Animace'), ('banner', 'Bannery')]
DL = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>')
IC_GRID = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
           '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>'
           '<rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>')
IC_ROWS = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
           'stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>')

CSS = '''
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:#F6F4F1;color:#111111;font-family:Inter,system-ui,sans-serif;line-height:1.55}
a{color:inherit}button{font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid #C89D7C;outline-offset:3px}
.top{background:rgba(13,12,11,.96);border-bottom:1px solid #E4DED7;padding:16px 48px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.brand{display:flex;align-items:center;gap:16px;text-decoration:none}.brand img{height:30px;display:block}
.brand span{font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#6B6660;border-left:1px solid #D9D4CE;padding-left:16px}
.top nav{display:flex;flex-wrap:wrap;gap:4px}
.top nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:999px;text-decoration:none;font-size:15px;font-weight:500;color:#5A5550}
.top nav a:hover,.top nav a[aria-current=page]{background:#ECE7E1;color:#111111}.top nav a[aria-current=page]{font-weight:600}
.b{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;padding:0 24px;border-radius:999px;border:0;background:#C89D7C;color:#111;font-weight:600;font-size:16px;text-decoration:none}
.b:hover{background:#D9B293}.b.o{background:transparent;color:#111111;box-shadow:inset 0 0 0 1.5px #111111}.b.o:hover{background:#ECE7E1}
.b.s{min-height:44px;padding:0 18px;font-size:14px}.b[disabled]{opacity:.7;cursor:wait}
.wrap{max-width:1344px;margin:0 auto;padding:0 48px 88px}
h1,h2,h3{font-family:'Inter Tight',Inter,sans-serif;font-weight:600;letter-spacing:-.025em;margin:0;text-wrap:balance}
h1{font-size:clamp(42px,6vw,72px);line-height:1;letter-spacing:-.035em}.ey{font-size:13px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#8A5E3E;margin:0}
.lead{margin:0;font-size:18px;line-height:1.6;color:#5A5550;max-width:680px}
.hero{padding:64px 0 36px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:end;gap:28px}.hero>div:first-child{display:flex;flex-direction:column;gap:16px;max-width:760px}
.acts{display:flex;flex-wrap:wrap;gap:10px}
.back{display:inline-flex;gap:8px;align-items:center;text-decoration:none;font-weight:600;font-size:15px;color:#8A5E3E;min-height:44px}
.bar{position:sticky;top:0;z-index:5;background:rgba(246,244,241,.94);backdrop-filter:blur(10px);display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;padding:14px 0;border-bottom:1px solid #E4DED7}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{min-height:44px;padding:0 18px;border-radius:999px;border:1.5px solid #D9D4CE;background:transparent;font-weight:600;font-size:14px}
.chip i{font-style:normal;opacity:.65;margin-left:6px}.chip:hover{border-color:#C89D7C}.chip[aria-pressed=true]{background:#C89D7C;border-color:#C89D7C;color:#111}
.seg{display:flex;padding:4px;gap:4px;border-radius:999px;background:#FFFFFF;border:1px solid #E4DED7}.seg button{display:inline-flex;gap:8px;align-items:center;min-height:38px;padding:0 16px;border:0;border-radius:999px;background:transparent;font-weight:600;font-size:14px}.seg button[aria-pressed=true]{background:#C89D7C;color:#111}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:22px;padding-top:28px}
.it{background:#FFFFFF;border:1px solid #E4DED7;border-radius:22px;overflow:hidden;display:flex;flex-direction:column}.it[hidden]{display:none}
.pv{position:relative;display:flex;align-items:center;justify-content:center;height:340px;padding:22px;background:#ECE7E1;border:0;width:100%}
.pv img,.pv video{max-width:100%;max-height:100%;border-radius:8px;display:block;box-shadow:0 10px 34px rgba(0,0,0,.45)}
.pv video{position:absolute;inset:22px;width:calc(100% - 44px);height:calc(100% - 44px);object-fit:contain;box-shadow:none;opacity:0;transition:opacity .25s}.pv video.on{opacity:1}
.pv .k{position:absolute;top:14px;left:14px;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.92);color:#111111;font-size:12px;font-weight:700;z-index:2}@media(max-width:900px){.bar{top:60px}}
.pv .pl{position:absolute;width:60px;height:60px;border-radius:50%;background:#C89D7C;color:#111;display:flex;align-items:center;justify-content:center;transition:opacity .2s}.pv:hover .pl{opacity:0}
.tx{padding:20px 20px 22px;display:flex;flex-direction:column;gap:5px;flex:1}.tx h3{font-size:19px;letter-spacing:-.01em}.tx p{margin:0;font-size:14px;color:#5A5550}.tx .m{font-size:13px;color:#6B6660;margin-bottom:12px}.tx .b{margin-top:auto;align-self:flex-start}
.grid.rows{grid-template-columns:1fr;gap:10px}.rows .it{flex-direction:row;align-items:stretch;border-radius:18px}.rows .pv{width:170px;height:120px;padding:12px;flex:none}.rows .pv .k,.rows .pv .pl{display:none}.rows .pv video{display:none}.rows .tx{flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 24px;padding:14px 22px}.rows .tx h3{flex:1 1 210px}.rows .tx p{flex:1 1 220px}.rows .tx .m{margin:0;flex:0 1 190px}.rows .tx .b{margin:0;align-self:center}
.cg{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:26px}
.bdg{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 14px 6px 12px;border-radius:999px;background:#E3F5E8;border:1px solid #9FD9B0;color:#17703A;font-size:14px;font-weight:700;line-height:1.2}.bdg:before{content:'';width:8px;height:8px;border-radius:50%;background:#22A653;box-shadow:0 0 0 3px rgba(34,166,83,.2)}
.ca{background:#FFFFFF;border:1px solid #E4DED7;border-radius:26px;overflow:hidden;text-decoration:none;display:flex;flex-direction:column}.ca>img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block}.ca:hover{border-color:#C89D7C}
.ca div{padding:26px 28px 28px;display:flex;flex-direction:column;gap:12px}.ca h2{font-size:32px;line-height:1.05}.ca p{margin:0;color:#5A5550}.ca .tg{padding:0;flex-direction:row;flex-wrap:wrap;gap:6px}.tg span{padding:5px 12px;border-radius:999px;background:#ECE7E1;font-size:13px;font-weight:600;color:#4A4540}.ca .b{align-self:flex-start;margin-top:8px}
.txt{padding-top:72px;scroll-margin-top:20px}.txt .hd{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:end;gap:20px;margin-bottom:24px}.txt h2{font-size:clamp(32px,4vw,46px)}
details{background:#FFFFFF;border:1px solid #E4DED7;border-radius:18px;margin-bottom:10px}summary{list-style:none;cursor:pointer;padding:18px 24px;display:flex;flex-wrap:wrap;gap:2px 14px;align-items:baseline}summary::-webkit-details-marker{display:none}summary b{font-family:'Inter Tight',Inter,sans-serif;font-size:19px;font-weight:600}summary small{font-size:14px;color:#6B6660}summary::after{content:"+";margin-left:auto;font-size:24px;line-height:1;color:#8A5E3E}details[open] summary::after{content:"–"}
details>div{padding:0 24px 24px}pre{margin:0 0 16px;white-space:pre-wrap;overflow-wrap:anywhere;font:400 15px/1.65 Inter,sans-serif;color:#4A4540;max-width:760px}
footer{border-top:1px solid #E4DED7;padding:40px 48px;font-size:14px;color:#6B6660}footer>div{max-width:1248px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:20px}footer img{height:26px}footer a{font-weight:600;color:#8A5E3E}
dialog{border:0;padding:0;background:transparent;color:#111111;max-width:96vw;max-height:96vh;overflow:visible}dialog::backdrop{background:rgba(8,7,6,.93)}
.lb{display:flex;flex-direction:column;align-items:center;gap:16px}.lb img,.lb video{max-width:92vw;max-height:76vh;border-radius:14px;display:block;background:#000}.lb .acts{justify-content:center}
@media(max-width:760px){.top,.wrap,footer{padding-left:20px;padding-right:20px}.hero{padding-top:36px}.bar{position:static}.rows .it{flex-direction:column}.rows .pv{width:100%;height:180px}.acts .b{flex:1 1 auto}}
.bt{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto}.tx .bt .b{margin:0}.b.pb{background:#111111;color:#FFFFFF}.b.pb:hover{background:#2A2724}
.sb{position:absolute;top:14px;right:14px;z-index:2;display:flex;flex-direction:column;align-items:flex-end;gap:6px}.sr2{display:none;flex-wrap:wrap;gap:6px}
.bd{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;font:700 12px Inter,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.12)}
.bd.ok{background:#DDF5E8;color:#067A43}.bd.pl{background:#FFE7CC;color:#9A4A00}.bd.er{background:#FFE1E1;color:#B1080E}
.rows .sb{display:none}.rows .tx{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,.8fr) auto;align-items:center;gap:8px 22px}.rows .tx h3,.rows .tx p,.rows .tx .m{flex:none;margin:0}.rows .sr2{display:flex;grid-column:1/4;grid-row:2}.rows .sr2:empty{display:none}.rows .tx .bt,.rows .tx>.b{grid-column:4;grid-row:1/span 2;margin:0;justify-self:end;flex-wrap:nowrap}
@media(max-width:1100px){.rows .tx{grid-template-columns:minmax(0,1fr) auto}.rows .tx p,.rows .tx .m{grid-column:1}.rows .sr2{grid-column:1;grid-row:auto}.rows .tx .bt,.rows .tx>.b{grid-column:2;grid-row:1/span 4}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
'''

JS = r'''
(function(){
var $=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
function save(blob,name){var u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(u);a.remove()},4000)}
function zip(btn,files,name){var t=btn.innerHTML;btn.disabled=true;var z=new JSZip(),n=0,bad=false;
 files.reduce(function(p,f){return p.then(function(){return fetch(f)}).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(b){z.file(decodeURIComponent(f.split('/').slice(3).join('/')),b);n++;btn.textContent='Připravuji… '+Math.round(n/files.length*100)+' %'})},Promise.resolve())
 .then(function(){return z.generateAsync({type:'blob',compression:'STORE'})}).then(function(b){save(b,name)}).catch(function(){bad=true}).then(function(){btn.textContent=bad?'Nepovedlo se, zkus to znovu':'Staženo ✓';btn.disabled=false;setTimeout(function(){btn.innerHTML=t},2600)})}
$('[data-zip]').forEach(function(b){b.onclick=function(){zip(b,JSON.parse(b.dataset.files),b.dataset.zip)}});
function copy(btn,text){var t=btn.textContent;function ok(){btn.textContent='Zkopírováno ✓';setTimeout(function(){btn.textContent=t},1800)}
 if(navigator.clipboard)navigator.clipboard.writeText(text).then(ok);}
$('[data-copy]').forEach(function(b){b.onclick=function(){copy(b,b.parentNode.querySelector('pre').textContent)}});
$('[data-copyall]').forEach(function(b){b.onclick=function(){copy(b,$('details').map(function(d){return d.querySelector('summary b').textContent.toUpperCase()+'\n\n'+d.querySelector('pre').textContent}).join('\n\n\n'))}});
$('.chip').forEach(function(c){c.onclick=function(){$('.chip').forEach(function(x){x.setAttribute('aria-pressed',x===c)});$('.it').forEach(function(i){i.hidden=c.dataset.k!=='vse'&&i.dataset.k!==c.dataset.k})}});
$('[data-view]').forEach(function(b){b.onclick=function(){$('[data-view]').forEach(function(x){x.setAttribute('aria-pressed',x===b)});$('.grid')[0].classList.toggle('rows',b.dataset.view==='rows')}});
$('.pv[data-prev]').forEach(function(p){var v;p.onmouseenter=function(){if(!v){v=document.createElement('video');v.muted=v.loop=v.playsInline=true;v.src=p.dataset.prev;p.appendChild(v);v.onplaying=function(){v.classList.add('on')}}v.play().catch(function(){})};p.onmouseleave=function(){if(v){v.pause();v.classList.remove('on')}}});
$('[data-prop]').forEach(function(b){b.onclick=function(){var d=JSON.parse(b.dataset.prop);d.t=Date.now();d.url=new URL(d.url,location.href).href;try{localStorage.setItem('modeck:propagovat',JSON.stringify(d))}catch(e){}location.href='/publikace/reklama/'}});
$('[data-pub]').forEach(function(b){b.onclick=function(){var d=JSON.parse(b.dataset.pub);d.t=Date.now();d.urls=d.urls.map(function(u){return new URL(u,location.href).href});if(d.obal)d.obal=new URL(d.obal,location.href).href;try{localStorage.setItem('modeck:publikovat',JSON.stringify(d))}catch(e){}location.href='/publikace/'}});
function badges(L){var o=[],now=Date.now(),f=function(t,c){var d=new Date(t);return d.getDate()+'. '+(d.getMonth()+1)+'.'+(c?' '+d.getHours()+':'+String(d.getMinutes()).padStart(2,'0'):'')},s=function(x){var m={instagram:'IG',facebook:'FB',youtube:'YT'};return x.cile.map(function(c){return m[c.sit]}).join(' · ')};
 var h=L.filter(function(x){return x.stav==='hotovo'}).pop(),p=L.filter(function(x){return x.stav==='plan'&&Date.parse(x.kdy)>now-6e5})[0],r=L.filter(function(x){return x.stav==='bezi'||(x.stav==='plan'&&Date.parse(x.kdy)<=now-6e5)})[0],e=L.filter(function(x){return x.stav==='chyba'}).pop();
 if(h)o.push(['ok','✓ Zveřejněno '+f(h.kdy)+' · '+s(h)]);if(r)o.push(['pl','Zveřejňuje se…']);if(p)o.push(['pl','🕒 Naplánováno '+f(p.kdy,1)+' · '+s(p)]);if(e&&!h)o.push(['er','⚠ Chyba při zveřejnění']);
 return o.map(function(x){var b=document.createElement('span');b.className='bd '+x[0];b.textContent=x[1];return b.outerHTML}).join('')}
function stavy(){fetch('/publikace/api/zdroje',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null}).then(function(z){if(!z||z.chyba)return;$('[data-zdroj]').forEach(function(a){var h=badges(z[a.dataset.zdroj]||[]);a.querySelector('.sb').innerHTML=h;a.querySelector('.sr2').innerHTML=h})}).catch(function(){})}
if($('[data-zdroj]').length){stavy();setInterval(function(){if(!document.hidden)stavy()},120000)}
var d=document.querySelector('dialog'),box=d&&d.querySelector('.st'),cap=d&&d.querySelector('.cp'),list=[],ix=0;
function show(){var f=list[ix],vid=/\.mp4$/.test(f);box.innerHTML='';var m=document.createElement(vid?'video':'img');if(vid){m.controls=m.autoplay=m.playsInline=true}m.src=f;box.appendChild(m);var mv=list.length>1;cap.textContent=mv?(ix+1)+' / '+list.length:'';d.querySelector('.pr').hidden=d.querySelector('.nx').hidden=!mv;var a=d.querySelector('.dl');a.href=f;a.download=f.split('/').pop()}
$('.pv').forEach(function(p){p.onclick=function(){list=JSON.parse(p.dataset.open);ix=0;show();d.showModal()}});
if(d){d.querySelector('.cl').onclick=function(){d.close()};d.onclose=function(){box.innerHTML=''};d.onclick=function(ev){if(ev.target===d)d.close()};
function go(n){ix=(ix+n+list.length)%list.length;show()}d.querySelector('.pr').onclick=function(){go(-1)};d.querySelector('.nx').onclick=function(){go(1)};
d.onkeydown=function(ev){if(list.length<2)return;if(ev.key==='ArrowLeft')go(-1);if(ev.key==='ArrowRight')go(1)}}
})();
'''


def page(title, body, js=True):
    return menu.vloz(_page(title, body, js), 'online')


def _page(title, body, js=True):
    nav = ''.join(f'<a href="{h}"{" aria-current=page" if h == "online.html" else ""}>{t}</a>' for h, t in NAV)
    return f'''<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Modeck – brand manuál · {e(title)}</title>
<meta name="description" content="Online kampaně Modeck: videa, thumbnaily, karusely, bannery a texty ke stažení.">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=Inter+Tight:wght@500;600;700&amp;display=swap" rel="stylesheet">
<style>{CSS}</style>
</head>
<body>
<main class="wrap">
{body}
</main>
<footer><div><img src="{LOGO}" alt="Modeck"><span>Modeck, s.r.o. · Pekařská 621/7, Praha 5 · +420 774 789 054 · petr@modeck.cz</span><a href="https://www.modeck.cz" target="_blank" rel="noopener">www.modeck.cz ↗</a></div></footer>
{f'<script src="assets/js/jszip.min.js"></script><script>{JS}</script>' if js else ''}
</body>
</html>
'''


def jattr(x):
    return e(json.dumps(x, ensure_ascii=False), quote=True)


def mb(n):
    return f'{n / 1e6:.1f} MB'.replace('.', ',') if n >= 1e6 else f'{max(1, round(n / 1000))} kB'


def _txt(c, start):
    for t in c['texts']:
        if t['title'].startswith(start):
            return t['body']
    return ''


def _yt(body):
    """Z textu YouTube vytáhne (titulek, popis)."""
    import re
    m = re.match(r'\s*Titulek:\s*(.+?)\n\s*\n\s*Popis:\s*\n(.*)', body, re.S)
    if not m:
        return '', body
    return re.sub(r'\s*#Shorts\s*$', '', m.group(1).strip()), m.group(2).strip()


def _thumb(c, jmeno):
    """Thumbnail kampaně pro vlastní náhled videa v Publikaci (None, když v kampani není)."""
    return next((f for f in c['all'] if '/2_thumbnaily/' in f and f.rsplit('/', 1)[-1].startswith(jmeno)), None)


def publikace(c, i):
    """Co tlačítko Publikovat předá do /publikace/ (None = formát na sítě nepatří)."""
    slug = c['page'].replace('online-', '').replace('.html', '')
    dim = i['dim'].replace(' ', '')
    reel, kar = _txt(c, 'Instagram a Facebook · Reels'), _txt(c, 'Instagram a Facebook · karusel')
    if i['kind'] == 'video':
        if dim == '1080×1920':
            n, popis = _yt(_txt(c, 'YouTube Shorts'))
            return {'typ': 'reel', 'klic': 'v9x16', 'text': reel, 'ytNazev': n, 'texty': {'youtube': popis} if popis else {}, 'obal': _thumb(c, 'thumbnail_Shorts-Reels')}
        if dim == '1920×1080':
            n, popis = _yt(next((t['body'] for t in c['texts'] if t['title'].startswith('YouTube') and 'Shorts' not in t['title']), ''))
            return {'typ': 'video', 'klic': 'v16x9', 'text': popis, 'ytNazev': n, 'obal': _thumb(c, 'thumbnail_YouTube')}
        return {'typ': 'prispevek', 'klic': 'v' + {'1080×1350': '4x5', '1080×1080': '1x1'}.get(dim, dim), 'text': reel,
                'obal': _thumb(c, 'thumbnail_Facebook-LinkedIn' if dim == '1080×1350' else 'thumbnail_ctverec')}
    if i['kind'] == 'karusel' and i.get('zip') and 'stories' not in i['zip']:
        return {'typ': 'prispevek', 'klic': 'k' + ('4x5' if dim == '1080×1350' else '1x1'), 'text': kar}
    return None


PUB = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
       'stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>')


MEG = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
       'stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 6a8 8 0 0 1 0 12"/></svg>')


def item(i, c=None):
    prev = f' data-prev="{e(i["preview"])}"' if i.get('preview') else ''
    play = ('<span class="pl" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>'
            if i['kind'] == 'video' else '')
    if i.get('zip'):
        btn = f'<button type="button" class="b s" data-zip="{e(i["zip"])}" data-files="{jattr(i["files"])}">{DL}ZIP · {mb(i["bytes"])}</button>'
    else:
        btn = f'<a class="b s" href="{e(i["file"])}" download>{DL}{e(i["ext"])} · {mb(i["bytes"])}</a>'
    pub, zd = (publikace(c, i) if c else None), ''
    if pub:
        slug = c['page'].replace('online-', '').replace('.html', '')
        zd = f'online:{slug}-{pub.pop("klic")}'
        pub.update(zdroj=zd, urls=i['open'], nazev=f"{c['title']} · {i['title']} {i['dim']}", t=0)
        prop = ''
        if i['kind'] == 'video':
            pr = {'url': i['file'], 'nazev': f"{c['title']} · {i['title']} {i['dim']}", 'kampan': c['title'], 'slug': slug,
                  'text': _txt(c, 'Instagram a Facebook · Reels'), 'nadpis': 'Modulární systém na tvůj stůl', 'utm': c.get('utm', slug), 'cil': c.get('cil', 'https://modeck.cz/obchod'),
                  'obsah': {'1080 × 1920': 'reel-9x16', '1080 × 1350': 'video-4x5', '1080 × 1080': 'video-1x1', '1920 × 1080': 'video-16x9'}.get(i['dim'], 'video')}
            prop = f'<button type="button" class="b s o pr" data-prop="{jattr(pr)}">{MEG}Propagovat</button>'
        btn = f'<div class="bt">{btn}<button type="button" class="b s pb" data-pub="{jattr(pub)}">{PUB}Publikovat</button>{prop}</div>'
    zda = f' data-zdroj="{e(zd)}"' if zd else ''
    return f'''<article class="it" data-k="{i['kind']}"{zda}><button type="button" class="pv"{prev} data-open="{jattr(i['open'])}" aria-label="Otevřít: {e(i['title'])} {e(i['dim'])}"><span class="k">{KIND[i['kind']]}</span><span class="sb"></span><img src="{e(i['thumb'])}" alt="" loading="lazy">{play}</button>
<div class="tx"><h3>{e(i['title'])}</h3><p>{e(i['where'])}</p><span class="m">{e(i['dim'])} px · {e(i['note'])}</span><span class="sr2"></span>{btn}</div></article>'''


def build(out):
    data = json.load(open(os.path.join(HERE, 'online.json'), encoding='utf-8'))
    # Názvy kampaní pro Publikaci (náhled v kalendáři ukazuje, ze které kampaně příspěvek je)
    json.dump({c['page'].replace('online-', '').replace('.html', ''): c['title'] for c in data}, open(os.path.join(out, 'assets', 'online-nazvy.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    cards = ''
    for c in data:
        cnt = {k: sum(1 for i in c['items'] if i['kind'] == k) for k, _ in TABS}
        forms = {'video': ('videa', 'videí'), 'thumbnail': ('thumbnaily', 'thumbnailů'), 'karusel': ('karusely', 'karuselů'),
                 'animace': ('animace', 'animací'), 'banner': ('bannery', 'bannerů')}
        tg = ''.join(f'<span>{cnt[k]} {forms[k][0 if cnt[k] < 5 else 1]}</span>' for k, _ in TABS if cnt[k]) + ('<span>Texty a titulky</span>' if c.get('srt') else '<span>Texty</span>')
        bdg = f'<span class="bdg">{e(c["badge"])}</span>' if c.get('badge') else ''
        cards += f'''<a class="ca" href="{c['page']}"><img src="{e(c['cover'])}" alt=""><div>{bdg}<h2>{e(c['title'])}</h2><p>{e(c['desc'])}</p><div class="tg">{tg}</div><span class="b s">Otevřít kampaň →</span></div></a>'''
        chips = f'<button type="button" class="chip" data-k="vse" aria-pressed="true">Vše<i>{len(c["items"])}</i></button>' + ''.join(
            f'<button type="button" class="chip" data-k="{k}" aria-pressed="false">{t}<i>{cnt[k]}</i></button>' for k, t in TABS if cnt[k])
        texts = ''.join(f'<details{" open" if n == 0 else ""}><summary><b>{e(t["title"])}</b><small>{e(t["sub"])}</small></summary><div><pre>{e(t["body"])}</pre><button type="button" class="b s" data-copy>Kopírovat</button></div></details>'
                        for n, t in enumerate(c['texts']))
        body = f'''<section class="hero"><div><a class="back" href="online.html">← Všechny kampaně</a>{f'<span class="bdg">{e(c["badge"])}</span>' if c.get('badge') else ''}<h1>{e(c['title'])}</h1><p class="lead">{e(c['desc'])} {'Najeď myší na video a přehraje se náhled, kliknutím' if any(i['kind'] == 'video' for i in c['items']) else 'Kliknutím na náhled'} otevřeš formát ve velkém.</p></div>
<div class="acts"><button type="button" class="b" data-zip="{e(c['zip'])}" data-files="{jattr(c['all'])}">{DL}Stáhnout vše · {round(c['bytes'] / 1e6)} MB</button><a class="b o" href="#texty">Texty pro agenturu</a></div></section>
<div class="bar"><div class="chips" role="group" aria-label="Filtr formátů">{chips}</div><div class="seg" role="group" aria-label="Zobrazení"><button type="button" data-view="grid" aria-pressed="true">{IC_GRID}Dlaždice</button><button type="button" data-view="rows" aria-pressed="false">{IC_ROWS}Řádky</button></div></div>
<div class="grid">{''.join(item(i, c) for i in c['items'])}</div>
<section class="txt" id="texty"><div class="hd"><div><h2>Texty pro agenturu</h2><p class="lead" style="margin-top:10px">Připravené pro každou síť. Klikni na Kopírovat a vlož. Odkazy mají UTM podle <a href="utm.html" style="color:#8A5E3E;font-weight:600">pravidel pro agenturu</a>.</p></div><div class="acts"><button type="button" class="b s" data-copyall>Kopírovat všechny texty</button><a class="b s o" href="{e(c['txt'])}" download>{DL}Texty TXT</a>{f'<a class="b s o" href="{e(c["srt"])}" download>{DL}Titulky SRT</a>' if c.get('srt') else ''}</div></div>{texts}
{f'<p class="lead" style="font-size:15px;margin-top:22px">Hudba ve videu: {e(c["music"])}</p>' if c.get('music') else ''}</section>
<dialog aria-label="Náhled formátu"><div class="lb"><div class="st"></div><span class="cp"></span><div class="acts"><button type="button" class="b s o pr">← Předchozí</button><button type="button" class="b s o nx">Další →</button><a class="b s dl" download>{DL}Stáhnout</a><button type="button" class="b s o cl">Zavřít</button></div></div></dialog>'''
        open(os.path.join(out, c['page']), 'w', encoding='utf-8').write(page(c['title'], body))
        print('OK', c['page'])
    body = f'''<section class="hero"><div><p class="ey">03 · Kampaně</p><h1>Online</h1><p class="lead">Hotové kampaně pro sociální sítě a online reklamu. Vyber kampaň a otevřou se všechny formáty ke stažení i texty pro agenturu.</p></div></section>
<div class="cg">{cards}</div>'''
    open(os.path.join(out, 'online.html'), 'w', encoding='utf-8').write(page('Online', body, js=False))
    print('OK online.html')
