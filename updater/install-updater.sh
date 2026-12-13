#!/bin/sh
# Instala la extensión descomprimida y el host de Native Messaging para Chrome en macOS.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
HOME_DIR=${HOME:-}
DIST=""
INSTALL_DIR=""

while [ $# -gt 0 ]; do
  case "$1" in
    --dist) DIST=${2:-}; shift 2 ;;
    --home) HOME_DIR=${2:-}; shift 2 ;;
    *)
      if [ -n "$INSTALL_DIR" ]; then
        echo "Uso: install-updater.sh [--dist DIR] [--home DIR] [directorio]" >&2
        exit 1
      fi
      INSTALL_DIR=$1
      shift
      ;;
  esac
done

if [ -z "$DIST" ]; then
  DIST="$ROOT/dist"
fi
if [ -z "$INSTALL_DIR" ]; then
  INSTALL_DIR="$HOME_DIR/Applications/AdblockPaywall"
fi
if [ ! -f "$DIST/manifest.json" ]; then
  echo "No está $DIST/manifest.json. Ejecuta npm run build." >&2
  exit 1
fi

uname_s=$(uname -s)
if [ "$uname_s" != "Darwin" ]; then
  echo "Aviso: las rutas son las de Chrome en macOS. En este sistema solo se escriben los archivos." >&2
fi

SUPPORT="$HOME_DIR/Library/Application Support/AdblockPaywall"
NMH_DIR="$HOME_DIR/Library/Application Support/Google/Chrome/NativeMessagingHosts"
mkdir -p "$SUPPORT/backups" "$NMH_DIR" "$INSTALL_DIR"

cp -R "$DIST"/. "$INSTALL_DIR"/
cp "$ROOT/updater/host.sh" "$SUPPORT/host.sh"
cp "$ROOT/updater/verify-install.sh" "$SUPPORT/verify-install.sh"
cp "$ROOT/updater/keys/update-public.pem" "$SUPPORT/update-public.pem"
chmod +x "$SUPPORT/host.sh" "$SUPPORT/verify-install.sh"

EXT_ID=$(perl -MJSON::PP -MDigest::SHA=sha256 -MMIME::Base64=decode_base64 -e '
  local $/;
  my $manifest = decode_json(<>);
  my $der = decode_base64($manifest->{key} || "");
  die "manifest sin key\n" if !length $der;
  my $hex = unpack("H*", substr(sha256($der), 0, 16));
  my $id = "";
  for my $i (0 .. 31) {
    $id .= chr(ord("a") + hex(substr($hex, $i, 1)));
  }
  print $id;
' "$DIST/manifest.json")

BASE=$(perl -ne 'if (/updateBaseUrl:\s*\x27([^\x27]+)\x27/) { print $1; exit }' "$ROOT/src/config.js")
case "$BASE" in
  https://*) ;;
  *) echo "updateBaseUrl debe ser https" >&2; exit 1 ;;
esac
MANIFEST_URL="${BASE%/}/latest.json"

perl -MJSON::PP -e '
  print encode_json({
    installDir => $ARGV[0],
    updateManifestUrl => $ARGV[1],
    publicKeyPath => $ARGV[2],
    backupDir => $ARGV[3]
  });
' "$INSTALL_DIR" "$MANIFEST_URL" "$SUPPORT/update-public.pem" "$SUPPORT/backups" > "$SUPPORT/config.json"

perl -MJSON::PP -e '
  print encode_json({
    name => "com.gfelix.adblock_updater",
    description => "Actualizador de Adblock Paywall",
    path => $ARGV[0],
    type => "stdio",
    allowed_origins => ["chrome-extension://$ARGV[1]/"]
  });
' "$SUPPORT/host.sh" "$EXT_ID" > "$NMH_DIR/com.gfelix.adblock_updater.json"

echo "Extensión en: $INSTALL_DIR"
echo "ID: $EXT_ID"
echo "Host: $NMH_DIR/com.gfelix.adblock_updater.json"
echo "En Chrome: chrome://extensions → Modo de desarrollador → Cargar descomprimida → $INSTALL_DIR"
