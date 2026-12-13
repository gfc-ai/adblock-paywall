# Adblock Paywall

Extensión de Chrome (Manifest V3) para uso personal. Quita anuncios y rastreadores en la red, esconde contenedores habituales y retira muros de pago **suaves**: overlays, ventanas de suscripción, muros de cookies, texto difuminado y el bloqueo de scroll. No inicia sesión en ningún sitio, no comparte cuentas y no recupera un artículo que el servidor no ha enviado.

La interfaz está en español.

- Versión: **1.0.2**
- ID fijo: `gchgokamfaeieomeadgnhipjadhemena`

El ID no depende de la carpeta de instalación: `manifest.json` lleva una clave pública (`key`). Si esa clave cambia, cambia el ID y hay que volver a instalar el host nativo.

## Instalar en Chrome (macOS)

Chrome de marca, desde hace varias versiones, ignora `--load-extension`. La instalación normal es en modo desarrollador:

1. `npm install`
2. `npm run build`
3. En el Mac: `./updater/install-updater.sh`
   Por defecto copia la extensión a `~/Applications/AdblockPaywall` y registra el actualizador.
   Otra carpeta: `./updater/install-updater.sh /ruta/que/quieras`
4. Abre `chrome://extensions`.
5. Activa **Modo de desarrollador**.
6. **Cargar descomprimida** y elige **esa misma carpeta** (`~/Applications/AdblockPaywall` si no pasaste otra).

El botón **Actualizar** solo reescribe la carpeta que registró `install-updater.sh`. Si cargas otra copia (por ejemplo `dist/` del repositorio), el navegador seguirá usando esa copia y la actualización no se verá.

También puedes cargar `dist/` a mano, sin el host. Entonces no hay actualización en un clic: repites el build y pulsas actualizar en `chrome://extensions`.

## Clave de feedback

La extensión no trae la clave. En el popup, **Opciones**, pégala una vez. Se guarda en `chrome.storage.local` de este perfil y se envía solo como cabecera `Authorization: Bearer …` a:

`https://api2.cursor.sh/automations/webhook/9b2d7b8b-1b80-59e5-8cc2-44d0125748cb`

Si falta, el formulario lo dice y no envía nada. El cuerpo es JSON (`type: "feedback"`). La casilla **Incluir datos de diagnóstico** viene marcada: URL, contadores, reglas de sitio, pistas de muros que sigan en la página, un recorte de HTML ya sin valores de formularios (máximo unos 5 KB) y errores recientes del content script.

## Actualizar en un clic

1. La extensión, al abrir el popup y cada 6 horas, lee `latest.json`.
2. Si la versión es más nueva, el icono muestra `↑` y el popup dice **Nueva versión X.Y.Z disponible**, con el changelog y el botón **Actualizar**.
3. Ese botón habla con el host nativo `com.gfelix.adblock_updater`.
4. El host descarga el zip, comprueba SHA-256 y la firma ECDSA P-256, sustituye los archivos de la carpeta de instalación, guarda la versión anterior y responde.
5. La extensión llama a `chrome.runtime.reload()`.

En Opciones está **Restaurar versión anterior**, por si el build nuevo se porta mal.

El host es un script POSIX (`updater/host.sh`) más `perl`, `curl`, `unzip` y `openssl`. En macOS no hace falta Python ni Node: Perl viene de serie. El manifiesto de Native Messaging queda en:

`~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.gfelix.adblock_updater.json`

`allowed_origins` apunta solo a `chrome-extension://gchgokamfaeieomeadgnhipjadhemena/`.

### Dónde se publica `latest.json`

Hay una sola constante, `updateBaseUrl`, en `src/config.js`. Ahora es un marcador:

`https://updates.example.com/adblock-paywall`

El manifiesto público es `{updateBaseUrl}/latest.json` y el zip `{updateBaseUrl}/adblock-paywall-vX.Y.Z.zip`. Cámbiala, vuelve a construir y, en la máquina, vuelve a ejecutar `install-updater.sh` para que el host apunte al sitio nuevo. Una actualización ya firmada también puede reescribir esa URL en el host, porque el paquete firmado incluye `src/config.js`.

### Firmar una versión

La pública de ejemplo está en `updater/keys/update-public.pem`. Su privada no se guardó: genera la tuya antes del primer release y sustituye ese archivo. Instrucciones en `updater/keys/README.md`.

```sh
export UPDATE_SIGNING_KEY="$HOME/.adblock-paywall-update-private.pem"
npm run release
```

Eso regenera las reglas, crea `release/adblock-paywall-vX.Y.Z.zip` y `release/latest.json` (versión, URL, sha256, firma en base64 y changelog). Sube los dos archivos a la URL base. La firma cubre el zip; un `latest.json` manipulado no instala un paquete que no hayas firmado, y una versión que no sea más nueva se rechaza.

## Desarrollo

```sh
npm install
npm test          # unitarios; el de Chrome se omite si no hay pantalla
npm run test:e2e  # con pantalla, o: xvfb-run -a npm run test:e2e
npm run lint
npm run build     # dist/ y release/adblock-paywall-vX.Y.Z.zip
```

`npm run refresh-domains` vuelve a bajar EasyList, EasyPrivacy y EasyList Spanish y regenera `data/ad-domains.txt` y `data/tracker-domains.txt`.

El test de navegador usa Chrome for Testing (o `CHROME_PATH`). El Chrome de marca ignora `--load-extension`, así que con el binario del sistema el test no puede cargar la extensión.

## Permisos

| Permiso | Para qué |
| --- | --- |
| `declarativeNetRequest` | Bloquear dominios de anuncios, rastreadores y scripts de muros (Piano, Poool, etc.) |
| `declarativeNetRequestFeedback` | Contar peticiones bloqueadas en la pestaña (`getMatchedRules` y, en una copia descomprimida, `onRuleMatchedDebug`) |
| `storage` | Interruptor por sitio, clave de feedback y aviso de actualización |
| `tabs` | Saber el sitio activo, recargar al cambiar el interruptor y pedir el diagnóstico |
| `nativeMessaging` | Hablar con el actualizador local |
| `alarms` | Buscar actualizaciones cada 6 horas |
| `<all_urls>` | Ver las peticiones de cualquier página e inyectar el filtro cosmético y el limpiador de overlays |

No hay `eval`, ni código descargado, ni permiso de cookies, historial o `webRequest`.

## Limitaciones

- Un muro de pago **de servidor** (el HTML del artículo no llega) no se puede saltar. El caso típico es parte de WSJ, FT o similares. Esta extensión solo limpia lo que ya está en la página.
- Las reglas por sitio son un punto de partida. Selectores de clases que cambian a menudo hay que afinarlos con el feedback.
- No se entra en shadow DOM cerrado.
- El cupo garantizado de reglas estáticas de MV3 es 30.000. El build se queda en 18.000 dominios de anuncios, 8.000 de rastreadores y los vendors de paywall. No es EasyList entero: se descartan reglas con ruta, `domain=` o `$popup`, y CDNs compartidos (`amazonaws.com`, `cloudfront.net`, `googleapis.com`, …) para no romper medio internet.
- Bloquear Google Tag Manager y analítica puede dejar un sitio a medias. El interruptor del popup lo permite otra vez en ese sitio.
- El contador de peticiones es aproximado: `getMatchedRules` solo recuerda una ventana reciente.
- El interruptor de red deja pasar lo que inicia el propio sitio. Una petición hecha desde un iframe de un tercero puede seguir bloqueada. El filtro cosmético y el de muros sí se apagan del todo en ese sitio.
