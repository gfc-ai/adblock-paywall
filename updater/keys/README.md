# Clave de firma de actualizaciones

`update-public.pem` es la clave pública ECDSA P-256. Va dentro del host y en el repositorio. La privada no se versiona.

La clave pública incluida es un ejemplo: su privada se generó en un entorno de construcción y no se conservó. Antes del primer release real, genera tu par y sustituye este archivo. Luego vuelve a ejecutar `updater/install-updater.sh` para copiarla al host.

```sh
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$HOME/.adblock-paywall-update-private.pem"
chmod 600 "$HOME/.adblock-paywall-update-private.pem"
openssl pkey -in "$HOME/.adblock-paywall-update-private.pem" -pubout -out updater/keys/update-public.pem
```

Firma con:

```sh
UPDATE_SIGNING_KEY="$HOME/.adblock-paywall-update-private.pem" npm run release
```

`openssl dgst -sha256 -sign/-verify` funciona con el OpenSSL del Mac y con LibreSSL. No hace falta Python ni Node en el Mac del usuario: el host usa `/bin/sh`, `curl`, `unzip`, `openssl` y `perl` (viene con macOS).
