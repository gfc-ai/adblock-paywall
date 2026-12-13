# Changelog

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
