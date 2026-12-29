# Modeck – web (web.modeck.cz), brand manuál (brand.modeck.cz) a Instagram bio (bio.modeck.cz)

Statická verze one pageru Modeck. Weby běží na **Cloudflare Pages** (projekty `modeck-web`, `modeck-brand`, `modeck-bio`, od 9. 12. 2026), které nasazují automaticky z větve `main`.

**Dokud nejsou smazané projekty v Netlify:** do zprávy commitu přidej `[skip netlify]`, jinak Netlify spustí tři placená nasazení. (`netlify.toml` už jsou z repa pryč, projekty v Netlify ale ještě existují.) Nepoužívej `[skip ci]` – ten přeskočí i Cloudflare.

| Web | Cloudflare projekt | Root directory | Build output |
|---|---|---|---|
| web.modeck.cz | modeck-web | (kořen repa) | `public` |
| brand.modeck.cz | modeck-brand | `brand` | `public` |
| bio.modeck.cz | modeck-bio | `bio` | `public` |

Hlavičky (cache) jsou v `_headers` v každé složce `public`. Kontaktní formulář posílá `public/web.js` na `/api/kontakt` (`functions/api/kontakt.js`, Cloudflare Pages Function), ta odešle e-mail přes Resend na info@modeck.cz. V projektu `modeck-web` musí být secret `RESEND_API_KEY`.

## Struktura

- `public/` – co jde na web: `index.html`, `runtime.js`, `morphdom.min.js` a `assets/` (fotky, videa, 360° sprity)
- `src/Design.dc.html` – zdroj stránky (export z návrhu v Claude Design)
- `src/build.py` – z `src/Design.dc.html` vygeneruje `public/index.html`
- `src/runtime.js` – malý runtime pro šablonu (`{{…}}`, `sc-for`, `sc-if`, události, `setState`)
- `src/konfigurator.html/.css/.js` – konfigurátor; build ho vloží do sekce `#vyber` na značku `<!-- KONFIGURATOR -->` (fotky v `public/assets/konf-1/`, při změně fotek založ novou složku kvůli cache)
- `blobmap.json` – převod adres assetů z návrhu (`/_blob/<id>`) na soubory v `public/assets/`
- `public/_headers` – hlavičky cache pro Cloudflare Pages
- `functions/api/kontakt.js` – odeslání kontaktního formuláře přes Resend

## Aktualizace

```
python3 src/build.py src/Design.dc.html public
git add -A && git commit -m "Aktualizace webu" && git push
```

Nový obrázek nebo video z návrhu přidej do `public/assets/` a jeho `/_blob/<id>` do `blobmap.json`.
Build skončí chybou, pokud nějaký asset chybí.

Knihovna morphdom (MIT, © Patrick Steele-Idem) je v `public/morphdom.min.js`.

## Brand manuál (brand.modeck.cz)

Složka `brand/` je samostatný web pro Cloudflare projekt `modeck-brand` (Root directory: `brand`, Build output: `public`).

- `brand/src/project/*.dc.html` – zdroj stránek z návrhu (Úvod, Logo, Reels, Fotky, Videa, Kontakt + komponenta Header)
- `brand/src/build_online.py` + `brand/src/online.json` – sekce Online (přehled a detail kampaní), soubory v `brand/public/assets/kampane-1/` (dlouhá cache, při změně souborů založ novou složku)
- `brand/src/build_brand.py` – vygeneruje `brand/public/*.html`
- `brand/src/interni/instagram.html` + `brand/lib/pub/instagram.js` – Instagram strategie (`/publikace/instagram/`, po přihlášení): konkurence, co funguje, náměty, strategie, komentáře. Repo je veřejné: konkurenty a texty strategie sem nepiš, jsou jen v D1 (tabulky `ig_*`)
- `brand/src/downloads.js` – stahování souborů a ZIP balíčků mimo Claude
- `brand/blobmap.json` – převod `/_blob/<id>` na soubory v `brand/public/assets/`

```
python3 brand/src/build_brand.py
git add -A && git commit -m "Brand manuál: aktualizace" && git push
```

Světlá varianta a levé menu (od 9. 12. 2026): menu je v `brand/src/menu.py` (jedno místo pro všechny stránky), komponenta `Header.dc.html` se už nepoužívá. Barvy zdrojů převedl jednorázově `brand/src/svetly.py`.

### Interní část brand manuálu (jen s heslem)
- `/prehled/` – Přehled webu: návštěvnost e-shopu z GA4, firmy na web.modeck.cz, odeslané formuláře
- `/publikace/` – Publikace na Facebook, Instagram a YouTube přes Buffer
- Přihlášení hlídá `brand/functions/_middleware.js` (funkce běží jen na adresách z `brand/public/_routes.json`), logika je v `brand/lib/`, stránky v `brand/src/interni/`.
- Vazby jsou v `brand/wrangler.toml` (D1 `modeck`, KV `modeck-brand`, proměnné `GA_SLUZBA`, `BUFFER_ORG`). Secrets v Cloudflare → modeck-brand: `BRAND_HESLO`, `GA_KLIC`, `BUFFER_API_KEY` (pro Production i Preview).
- Data zapisuje web.modeck.cz: `functions/api/n.js` (návštěva po souhlasu s cookies, logika v `lib/firmy.js`) a `functions/api/kontakt.js` (každá zpráva z formuláře do tabulky `formulare`). Vazby webu jsou v kořenovém `wrangler.toml`.

## Instagram bio (bio.modeck.cz)

Složka `bio/` je samostatný web pro Cloudflare projekt `modeck-bio` (Root directory: `bio`, Build output: `public`, CNAME `bio` → `modeck-bio.pages.dev`).
Odkaz do profilu Instagramu: `https://bio.modeck.cz/?utm_source=instagram&utm_medium=social&utm_campaign=link_in_bio`

- `bio/src/project/Main.dc.html` – zdroj stránky z návrhu (Claude Design, „Modeck – Instagram bio“)
- `bio/src/build_bio.py` – vygeneruje `bio/public/index.html` (statické HTML, bez runtime; pevnou šířku plátna převede na responzivní a ke všem odkazům na modeck.cz přidá UTM)
- `bio/blobmap.json` – převod `/_blob/<id>` na soubory v `bio/public/assets/`

```
python3 bio/src/build_bio.py
git add -A && git commit -m "Bio: aktualizace" && git push
```
