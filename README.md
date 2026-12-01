# Modeck – web (web.modeck.cz) a brand manuál (brand.modeck.cz)

Statická verze one pageru Modeck. Netlify ji nasazuje automaticky z větve `main`.

## Struktura

- `public/` – co jde na web: `index.html`, `runtime.js`, `morphdom.min.js` a `assets/` (fotky, videa, 360° sprity)
- `src/Design.dc.html` – zdroj stránky (export z návrhu v Claude Design)
- `src/build.py` – z `src/Design.dc.html` vygeneruje `public/index.html`
- `src/runtime.js` – malý runtime pro šablonu (`{{…}}`, `sc-for`, `sc-if`, události, `setState`)
- `blobmap.json` – převod adres assetů z návrhu (`/_blob/<id>`) na soubory v `public/assets/`
- `netlify.toml` – publikuje složku `public/`, dlouhá cache pro assety

## Aktualizace

```
python3 src/build.py src/Design.dc.html public
git add -A && git commit -m "Aktualizace webu" && git push
```

Nový obrázek nebo video z návrhu přidej do `public/assets/` a jeho `/_blob/<id>` do `blobmap.json`.
Build skončí chybou, pokud nějaký asset chybí.

Knihovna morphdom (MIT, © Patrick Steele-Idem) je v `public/morphdom.min.js`.

## Brand manuál (brand.modeck.cz)

Složka `brand/` je samostatný web pro druhý Netlify projekt (Base directory: `brand`).

- `brand/src/project/*.dc.html` – zdroj stránek z návrhu (Úvod, Logo, Online, Fotky, Videa, Kontakt + komponenta Header)
- `brand/src/build_brand.py` – vygeneruje `brand/public/*.html`
- `brand/src/downloads.js` – stahování souborů a ZIP balíčků mimo Claude
- `brand/blobmap.json` – převod `/_blob/<id>` na soubory v `brand/public/assets/`

```
python3 brand/src/build_brand.py
git add -A && git commit -m "Brand manuál: aktualizace" && git push
```
