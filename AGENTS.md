# Guía para agentes

Extensión personal Manifest V3. La interfaz y los textos de error visibles están en español. No añadas inicio de sesión, cuentas compartidas ni lectura de un artículo que el servidor no haya enviado. Un muro de pago duro no se “arregla” con otro selector.

ID fijo, derivado de `key` en `manifest.json`: `gchgokamfaeieomeadgnhipjadhemena`. No cambies `key`: el host nativo solo acepta ese origen.

## Dónde está cada cosa

| Qué | Dónde |
| --- | --- |
| URL del webhook y `updateBaseUrl` | `src/config.js` (una sola constante de publicación) |
| Dominios de anuncios / rastreadores | `data/ad-domains.txt`, `data/tracker-domains.txt` |
| Semillas que siempre entran | `data/seed-ad-domains.txt`, `data/seed-tracker-domains.txt` |
| Dominios que no se bloquean enteros | `data/domain-denylist.txt` (`ejemplo.com` exacto, `*.cdn.com` y subdominios) |
| Selectores cosméticos | `data/cosmetic-generic.json`, `data/cosmetic-sites.json` |
| Reglas de muro por sitio | `data/paywall-sites.json` |
| Vendors de paywall (bloqueo de script/XHR) | `data/paywall-vendors.json` |
| Lógica de limpieza, testeable sin Chrome | `src/lib/paywall-cleaner.js`, `cosmetic.js`, `sanitize.js`, `diagnostics.js` |
| Content script | `src/content/boot.js` |
| Reglas DNR generadas | `generated/rules/` y, en el paquete, `dist/rules/` (no se editan a mano) |
| Parser de listas y cupo | `scripts/filter-to-dnr.js` |
| Host de actualización | `updater/host.sh`, `updater/verify-install.sh`, `updater/install-updater.sh` |
| Clave pública de firma | `updater/keys/update-public.pem` (la privada no se versiona) |

`npm run build` llama a `scripts/generate-rules.js` y deja `dist/` más `release/adblock-paywall-vX.Y.Z.zip`.

## Arreglar un sitio a partir de un feedback

El POST tiene `type: "feedback"`. Con la casilla de diagnóstico vienen:

- `domain`, `url`, `siteEnabled`
- `counts.requestsBlocked`, `counts.cosmeticHidden`, `counts.overlaysRemoved`
- `matchedSiteRules`: claves de `paywall-sites.json` que ya encajaron
- `detectedPaywallHints.fixedOverlays`: `id` y `className` de overlays que **siguen** en la página
- `detectedPaywallHints.overflow`: `overflow` inline de `html` y `body` tras la limpieza
- `detectedPaywallHints.vendorScripts`: `src` de scripts de vendors conocidos
- `overlayHtmlSnippet`: HTML recortado (~5 KB) de overlays sospechosos, sin valores de inputs
- `consoleErrors`: errores del content script, no de la página

Pasos:

1. Si `siteEnabled` es falso, el usuario apagó el sitio. No es un fallo de reglas.
2. Si `vendorScripts` muestra un host nuevo (otro Piano, otro Poool), añade `{ "domain", "name" }` a `data/paywall-vendors.json`. Eso solo bloquea `script`, `xmlhttprequest`, `sub_frame`, `other` y `ping`, no el documento principal.
3. Si `fixedOverlays` o el snippet enseñan un modal que no se fue, añade sus selectores en `data/paywall-sites.json` bajo el dominio (sin `www`):

   ```json
   "ejemplo.com": {
     "remove": [".su-paywall"],
     "unblur": ["article"],
     "unlimit": ["article"],
     "removeClasses": { "body": ["no-scroll"] }
   }
   ```

   `remove` no borra `article`, `main` ni un nodo que contenga un artículo largo. Si el muro es el propio contenedor del texto, usa `unblur` / `unlimit`, no `remove`.
4. Si el anuncio se ve pero la red ya lo cuenta como bloqueado, es cosmético: añade selectores a `data/cosmetic-sites.json`. Evita `[class*="ad"]`: pilla “download” y similares. El CSS genérico se regenera desde `cosmetic-generic.json`.
5. Si hace falta un dominio de red y no es un CDN compartido, añádelo a la semilla correspondiente o a la lista de dominios. No bloquees `google.com`, `amazonaws.com`, `cloudfront.net` ni lo que ya está en la denylist.
6. `npm test` y `npm run build`. Sube la versión en `manifest.json` y en `package.json`, documenta el cambio en `CHANGELOG.md`.

No intentes completar el artículo con otra petición autenticada. Si el snippet no contiene el cuerpo de la noticia, el muro es de servidor y el informe debe decirlo.

## Publicar

1. Genera la clave ECDSA P-256 si aún es la de ejemplo (`updater/keys/README.md`) y sustituye `update-public.pem`. Quien ya tenga el host instalado debe volver a ejecutar `updater/install-updater.sh` para copiar la pública nueva.
2. `UPDATE_SIGNING_KEY=/ruta/privada.pem npm run release`
3. Sube el zip y `release/latest.json` bajo `updateBaseUrl`.
4. El host comprueba SHA-256 y `openssl dgst -sha256 -verify` antes de tocar archivos. Rechaza bajadas de versión y entradas `..` del zip. Deja la copia anterior en `~/Library/Application Support/AdblockPaywall/backups`.

`latest.json` no va firmado él solo: la firma es del zip. Por eso el host exige que la versión del `manifest.json` interno coincida con `version` y sea mayor que la instalada.

## Tests

- `tests/filter-to-dnr.test.js`: parser de EasyList y forma de las reglas.
- `tests/paywall-cleaner.test.js`: fixture con jsdom, observer y anuncios.
- `tests/feedback-version.test.js`: saneado del HTML, payload y semver.
- `tests/verify-install.test.js`: firma, hash, traversal y rollback, contra el script del host.
- `tests/host.test.js`: mensaje nativo (ping y rechazo de `http`).
- `tests/e2e.test.js`: Chrome for Testing carga `dist/`, bloquea `doubleclick.net` y quita el overlay. El Chrome de marca ignora `--load-extension`.
