# Modeck – web (web.modeck.cz)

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
