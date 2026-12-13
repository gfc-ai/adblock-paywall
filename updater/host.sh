#!/bin/sh
# Host de Native Messaging. Chrome le envía un JSON y espera uno de vuelta.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
CONFIG=${ADBLOCK_UPDATER_CONFIG:-"$HOME/Library/Application Support/AdblockPaywall/config.json"}
WORKDIR=$(mktemp -d)
trap 'rm -rf "$WORKDIR"' EXIT

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

reply_file() {
  perl -e '
    use strict;
    use Encode qw(encode is_utf8);
    binmode STDOUT;
    open my $fh, "<:raw", $ARGV[0] or die $!;
    local $/;
    my $msg = <$fh>;
    $msg =~ s/\s+\z//;
    $msg = encode("UTF-8", $msg) if is_utf8($msg);
    print pack("V", length($msg)), $msg;
  ' "$1"
  exit 0
}

reply_json() {
  perl -MJSON::PP -e 'print encode_json(decode_json($ARGV[0]))' "$1" > "$WORKDIR/out.json"
  reply_file "$WORKDIR/out.json"
}

reply_error() {
  perl -MJSON::PP -MEncode=decode,is_utf8 -e '
    my $msg = $ARGV[0];
    $msg = decode("UTF-8", $msg) unless is_utf8($msg);
    print encode_json({ok => JSON::PP::false, error => $msg});
  ' "$1" > "$WORKDIR/out.json"
  reply_file "$WORKDIR/out.json"
}

if ! perl -e '
  use strict;
  binmode STDIN;
  my $hdr;
  my $n = read(STDIN, $hdr, 4);
  exit 1 unless defined $n && $n == 4;
  my $len = unpack("V", $hdr);
  exit 2 if $len < 2 || $len > 1048576;
  my $buf = "";
  while (length($buf) < $len) {
    my $chunk;
    my $r = read(STDIN, $chunk, $len - length($buf));
    exit 3 unless defined $r && $r > 0;
    $buf .= $chunk;
  }
  open my $fh, ">:raw", $ARGV[0] or exit 4;
  print $fh $buf;
' "$WORKDIR/request.json" 2>/dev/null; then
  log "mensaje nativo ilegible"
  exit 1
fi

ACTION=$(perl -MJSON::PP -e 'local $/; my $j = decode_json(<>); print $j->{action} || ""' < "$WORKDIR/request.json" 2>/dev/null || true)

if [ "$ACTION" = "ping" ]; then
  if [ -f "$CONFIG" ]; then
    perl -MJSON::PP -e 'print encode_json({ok => JSON::PP::true, host => "com.gfelix.adblock_updater", configured => JSON::PP::true})' > "$WORKDIR/out.json"
  else
    perl -MJSON::PP -e 'print encode_json({ok => JSON::PP::true, host => "com.gfelix.adblock_updater", configured => JSON::PP::false})' > "$WORKDIR/out.json"
  fi
  reply_file "$WORKDIR/out.json"
fi

if [ ! -f "$CONFIG" ]; then
  reply_error "El actualizador no está configurado. Ejecuta updater/install-updater.sh."
fi

INSTALL_DIR=$(perl -MJSON::PP -e 'local $/; print decode_json(<>)->{installDir} || ""' < "$CONFIG")
MANIFEST_URL=$(perl -MJSON::PP -e 'local $/; print decode_json(<>)->{updateManifestUrl} || ""' < "$CONFIG")
PUBLIC_KEY=$(perl -MJSON::PP -e 'local $/; print decode_json(<>)->{publicKeyPath} || ""' < "$CONFIG")
BACKUP_DIR=$(perl -MJSON::PP -e 'local $/; print decode_json(<>)->{backupDir} || ""' < "$CONFIG")

if [ "$ACTION" = "rollback" ]; then
  set +e
  sh "$SCRIPT_DIR/verify-install.sh" --rollback --dest "$INSTALL_DIR" --backup-dir "$BACKUP_DIR" > "$WORKDIR/result.json" 2>"$WORKDIR/verify.err"
  set -e
  if [ ! -s "$WORKDIR/result.json" ]; then
    reply_error "No se pudo restaurar la versión anterior"
  fi
  reply_file "$WORKDIR/result.json"
fi

if [ "$ACTION" != "update" ]; then
  reply_error "Acción no reconocida"
fi

case "$MANIFEST_URL" in
  https://*) ;;
  *) reply_error "La URL de actualización debe ser https" ;;
esac

log "buscando $MANIFEST_URL"
if ! curl --proto '=https' --tlsv1.2 -fsSL --retry 2 --max-time 60 -o "$WORKDIR/latest.json" "$MANIFEST_URL"; then
  reply_error "No se pudo descargar el manifiesto de actualización"
fi

if ! perl -MJSON::PP -e '
  local $/;
  my $j = decode_json(<STDIN>);
  for my $key (qw(version url sha256 signature)) {
    die "incompleto\n" unless defined $j->{$key} && $j->{$key} ne "";
  }
  die "version\n" unless $j->{version} =~ /^[0-9]+\.[0-9]+\.[0-9]+$/;
  die "url\n" unless $j->{url} =~ /^https:\/\//;
  open my $meta, ">", $ARGV[0] or die $!;
  print $meta $j->{version}, "\n", $j->{url}, "\n", $j->{sha256}, "\n";
  open my $sig, ">", $ARGV[1] or die $!;
  print $sig $j->{signature};
' "$WORKDIR/meta.txt" "$WORKDIR/signature.b64" < "$WORKDIR/latest.json" 2>"$WORKDIR/parse.err"; then
  reply_error "Manifiesto de actualización incompleto"
fi

VERSION=$(sed -n '1p' "$WORKDIR/meta.txt")
ZIP_URL=$(sed -n '2p' "$WORKDIR/meta.txt")
SHA=$(sed -n '3p' "$WORKDIR/meta.txt")

perl -MMIME::Base64 -e '
  local $/;
  my $raw = decode_base64(<STDIN>);
  die "firma vacía\n" if !defined $raw || length($raw) < 32;
  open my $fh, ">:raw", $ARGV[0] or die $!;
  print $fh $raw;
' "$WORKDIR/signature.bin" < "$WORKDIR/signature.b64" || reply_error "Firma ilegible"

log "descargando $ZIP_URL"
if ! curl --proto '=https' --tlsv1.2 -fsSL --retry 2 --max-time 120 -o "$WORKDIR/extension.zip" "$ZIP_URL"; then
  reply_error "No se pudo descargar la actualización"
fi

set +e
sh "$SCRIPT_DIR/verify-install.sh" \
  --zip "$WORKDIR/extension.zip" \
  --sha256 "$SHA" \
  --signature-file "$WORKDIR/signature.bin" \
  --public-key "$PUBLIC_KEY" \
  --dest "$INSTALL_DIR" \
  --backup-dir "$BACKUP_DIR" \
  --expect-version "$VERSION" \
  > "$WORKDIR/result.json" 2>"$WORKDIR/verify.err"
code=$?
set -e

if [ "$code" -eq 0 ] && [ -d "$INSTALL_DIR/updater" ]; then
  if [ -f "$INSTALL_DIR/updater/host.sh" ]; then
    cp "$INSTALL_DIR/updater/host.sh" "$SCRIPT_DIR/host.sh"
    chmod +x "$SCRIPT_DIR/host.sh"
  fi
  if [ -f "$INSTALL_DIR/updater/verify-install.sh" ]; then
    cp "$INSTALL_DIR/updater/verify-install.sh" "$SCRIPT_DIR/verify-install.sh"
    chmod +x "$SCRIPT_DIR/verify-install.sh"
  fi
  if [ -f "$INSTALL_DIR/updater/keys/update-public.pem" ]; then
    cp "$INSTALL_DIR/updater/keys/update-public.pem" "$PUBLIC_KEY"
  fi
  base=$(perl -ne 'if (/updateBaseUrl:\s*\x27([^\x27]+)\x27/) { print $1; exit }' "$INSTALL_DIR/src/config.js" 2>/dev/null || true)
  case "$base" in
    https://*)
      new_url="${base%/}/latest.json"
      perl -MJSON::PP -e '
        local $/;
        my $j = decode_json(<STDIN>);
        $j->{updateManifestUrl} = $ARGV[0];
        print encode_json($j);
      ' "$new_url" < "$CONFIG" > "$WORKDIR/config.json" && mv "$WORKDIR/config.json" "$CONFIG"
      ;;
  esac
fi

if [ ! -s "$WORKDIR/result.json" ]; then
  reply_error "El instalador no devolvió resultado"
fi
reply_file "$WORKDIR/result.json"
