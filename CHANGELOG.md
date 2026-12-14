# Changelog

## 1.0.7

- En páginas sin muro (una aplicación o una tienda) la extensión deja de recorrer el DOM y apaga el observador a los pocos segundos. El texto oculto solo se muestra si hay una señal real: JSON-LD de pago, regla del sitio, vendor conocido o un único artículo recortado.
- El `overflow: hidden` del `html`, normal en una aplicación, ya no cuenta como muro ni se desbloquea.
- Las reglas de red solo afectan a peticiones de terceros y no bloquean el CDN `alicdn.com`, para no hacer que la página reintente sus propios archivos.
- El diagnóstico incluye el tiempo gastado en el content script y cuántos recorridos y mutaciones se procesaron.

## 1.0.6

- En ABC (y en cualquier sitio que haga lo mismo) el texto que ya está en la página dentro de un bloque `.paywall` o con el atributo `hidden` se muestra, no se borra. Si el HTML viene cortado y el JSON-LD de la misma página trae `articleBody`, se recupera ese texto.
- El bloqueo de scroll por clase o por `position: fixed` / `overflow` de la hoja de estilos se suelta otra vez si la página lo vuelve a poner. El diagnóstico enseña el overflow calculado, no solo el inline.

## 1.0.5

- El contador de peticiones bloqueadas también mira las coincidencias recientes de `declarativeNetRequest`, no solo las que oyó el service worker mientras estaba despierto. Si el content script no responde, el diagnóstico lo dice.
- Si el artículo viene cortado del servidor (JSON-LD `isAccessibleForFree: false`, texto corto y un vendor de muro visible), el popup avisa: «Este sitio corta el artículo en el servidor; la extensión no puede mostrarlo».
- Si el muro sigue visible unos segundos después de actuar, se envía un feedback automático (como máximo uno por dominio cada 7 días y cinco al día). Se puede apagar en Opciones.

## 1.0.4

- En cualquier sitio, si el texto del artículo ya está en la página pero el CSS lo esconde (display, visibilidad, altura recortada, line-clamp, desenfoque, máscara o un degradado), se vuelve a mostrar. Solo actúa dentro del artículo y cuando el sitio está activado.
- El formulario de feedback del popup queda siempre a la vista: un cuadro, la casilla de diagnóstico y el botón Enviar feedback. `[hidden]` ya no lo pisa el CSS.

## 1.0.3

- En El Español, Invertia y el resto de secciones, el texto que ya viene en la página deja de borrarse: `.content-not-granted-paywall` se muestra (el CSS de la web lo tenía en `display: none`) y se vigila si el sitio vuelve a cerrarlo.
- Los bloques con clases `not-granted`, `paywall-content` o `premium-content` que contienen párrafos del artículo se revelan, no se quitan como si fueran un overlay.
- Se ocultan el aviso de suscripción, el degradado y los huecos de anuncio del artículo (`.article-body__adv`, `.article-adv`, Taboola y el reproductor de ex.co).
- Las reglas de sitio y el filtro cosmético se leen desde el service worker, para que Chrome no las deje sin aplicar.

## 1.0.2

- Arregla el actualizador: ya no falla con «Manifiesto de actualización incompleto».

## 1.0.1

- En cualquier sitio, quita a la vez el fondo y el diálogo de los gestores de consentimiento (Didomi, OneTrust, Quantcast, Sourcepoint y otros avisos a pantalla completa), también si aparecen más tarde, y devuelve el scroll (incluida la clase `didomi-popup-open`).
- El diagnóstico de overlays ignora lo que no se pinta (`style`, `script`, `link`, `meta`, `template`…) y los enlaces o botones pequeños de la cabecera.

## 1.0.0

- Bloqueo de red con `declarativeNetRequest`: dominios de anuncio y rastreo derivados de EasyList, EasyPrivacy y EasyList Spanish, más una lista fija de redes conocidas, dentro del cupo estático de MV3.
- Filtro cosmético genérico y por sitio.
- Limpieza de muros suaves (overlays, cookies, scroll, desenfoque y altura recortada), con reglas para varios medios españoles e internacionales, y bloqueo de scripts de Piano, Poool y otros vendors.
- Interruptor por sitio.
- Formulario de feedback al webhook, con diagnóstico opcional.
- Actualización en un clic mediante el host nativo `com.gfelix.adblock_updater`, con firma ECDSA y copia de la versión anterior.
