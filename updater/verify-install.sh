#!/bin/sh
# Verifica sha256 y firma, y reemplaza el directorio de la extensión.
# La clave pública embebida es el respaldo; si hay update-public.pem al lado, manda ese archivo.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)

fail() {
  code=$1
  msg=$2
  perl -MJSON::PP -MEncode=decode,is_utf8 -e '
    my $msg = $ARGV[0];
    $msg = decode("UTF-8", $msg) unless is_utf8($msg);
    print encode_json({ok => JSON::PP::false, error => $msg}), "\n";
  ' "$msg"
  exit "$code"
}

succeed() {
  perl -MJSON::PP -e 'print encode_json({ok => JSON::PP::true, version => $ARGV[0], backup => ($ARGV[1] // "")}), "\n"' "$1" "${2:-}"
  exit 0
}

version_gt() {
  awk -v a="$1" -v b="$2" 'BEGIN {
    split(a, av, ".");
    split(b, bv, ".");
    for (i = 1; i <= 3; i++) {
      ai = av[i] + 0;
      bi = bv[i] + 0;
      if (ai > bi) exit 0;
      if (ai < bi) exit 1;
    }
    exit 1;
  }'
}

read_version() {
  perl -MJSON::PP -e '
    local $/;
    my $j = decode_json(<>);
    my $mv = $j->{manifest_version} || 0;
    exit 2 if $mv != 3;
    my $v = $j->{version} || "";
    exit 3 if $v !~ /^[0-9]+\.[0-9]+\.[0-9]+$/;
    print $v;
  ' "$1"
}

replace_dest() {
  source_dir=$1
  label=$2
  parent=$(dirname "$DEST")
  base=$(basename "$DEST")
  mkdir -p "$parent"
  staging="$parent/.$base.new.$$"
  old="$parent/.$base.old.$$"
  rm -rf "$staging"
  mkdir -p "$staging"
  cp -R "$source_dir"/. "$staging"/
  backup_path=""
  if [ -d "$DEST" ]; then
    mkdir -p "$BACKUP"
    backup_path="$BACKUP/$label"
    rm -rf "$backup_path"
    mkdir -p "$backup_path"
    cp -R "$DEST"/. "$backup_path"/
    if [ -d "$old" ]; then rm -rf "$old"; fi
    mv "$DEST" "$old"
    if ! mv "$staging" "$DEST"; then
      mv "$old" "$DEST" || true
      fail 5 "no se pudo reemplazar la instalación"
    fi
    rm -rf "$old"
  else
    mv "$staging" "$DEST"
  fi
}

ZIP=""
SHA=""
SIG=""
PUB=""
DEST=""
BACKUP=""
EXPECT=""
ROLLBACK=0

while [ $# -gt 0 ]; do
  case "$1" in
    --zip) ZIP=${2:-}; shift 2 ;;
    --sha256) SHA=${2:-}; shift 2 ;;
    --signature-file) SIG=${2:-}; shift 2 ;;
    --public-key) PUB=${2:-}; shift 2 ;;
    --dest) DEST=${2:-}; shift 2 ;;
    --backup-dir) BACKUP=${2:-}; shift 2 ;;
    --expect-version) EXPECT=${2:-}; shift 2 ;;
    --rollback) ROLLBACK=1; shift ;;
    *) fail 1 "argumento no reconocido" ;;
  esac
done

if [ -z "$DEST" ] || [ -z "$BACKUP" ]; then
  fail 1 "faltan --dest y --backup-dir"
fi

if [ "$ROLLBACK" = 1 ]; then
  newest=$(perl -e '
    my $dir = $ARGV[0];
    opendir my $dh, $dir or exit 0;
    my ($best, $t) = ("", 0);
    while (my $name = readdir $dh) {
      next if $name eq "." || $name eq "..";
      my $path = "$dir/$name";
      next unless -d $path && -f "$path/manifest.json";
      my $mtime = (stat($path))[9] || 0;
      if ($mtime >= $t) { $t = $mtime; $best = $path; }
    }
    print $best;
  ' "$BACKUP")
  if [ -z "$newest" ]; then
    fail 6 "No hay copia de seguridad"
  fi
  ver=$(read_version "$newest/manifest.json") || fail 4 "la copia de seguridad no es válida"
  ts=$(date +%Y%m%d%H%M%S)
  replace_dest "$newest" "failed-$ts"
  succeed "$ver" "$backup_path"
fi

if [ -z "$ZIP" ] || [ -z "$SHA" ] || [ -z "$SIG" ]; then
  fail 1 "faltan zip, sha256 o firma"
fi

if [ -z "$PUB" ]; then
  if [ -f "$SCRIPT_DIR/update-public.pem" ]; then
    PUB="$SCRIPT_DIR/update-public.pem"
  else
    PUB=$(mktemp)
    cat > "$PUB" <<'EOF'
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMgheM+M0U6dtYvTywziPxlCDdpcG
kEpCqlm+whwKJZcgCSfVWcevHHU32Yq5YnmRrWZI9ej4T0L6O0AV5fAPdQ==
-----END PUBLIC KEY-----
EOF
  fi
fi

if [ ! -f "$ZIP" ] || [ ! -f "$SIG" ] || [ ! -f "$PUB" ]; then
  fail 4 "no están el zip, la firma o la clave pública"
fi

size=$(wc -c < "$ZIP" | tr -d ' ')
if [ "$size" -gt 20971520 ]; then
  fail 4 "zip demasiado grande"
fi

actual=$(openssl dgst -sha256 "$ZIP" | awk '{print tolower($NF)}')
expect=$(printf '%s' "$SHA" | tr 'A-F' 'a-f' | tr -d '[:space:]')
if [ "$actual" != "$expect" ]; then
  fail 2 "La suma SHA-256 no coincide"
fi

if ! openssl dgst -sha256 -verify "$PUB" -signature "$SIG" "$ZIP" >/dev/null 2>&1; then
  fail 3 "Firma no válida"
fi

list=$(mktemp)
if ! unzip -Z1 "$ZIP" > "$list" 2>/dev/null; then
  fail 4 "zip ilegible"
fi
while IFS= read -r name; do
  [ -n "$name" ] || continue
  case "$name" in
    /*|*\\*) fail 4 "ruta absoluta en el zip" ;;
  esac
  oldifs=$IFS
  IFS=/
  for part in $name; do
    if [ "$part" = ".." ]; then
      IFS=$oldifs
      fail 4 "el zip intenta salir del directorio"
    fi
  done
  IFS=$oldifs
done < "$list"
rm -f "$list"

stage=$(mktemp -d)
if ! unzip -q "$ZIP" -d "$stage"; then
  rm -rf "$stage"
  fail 4 "no se pudo descomprimir"
fi

root=""
if [ -f "$stage/manifest.json" ]; then
  root=$stage
else
  for dir in "$stage"/*; do
    if [ -f "$dir/manifest.json" ]; then
      if [ -n "$root" ]; then
        rm -rf "$stage"
        fail 4 "el zip tiene varios manifest"
      fi
      root=$dir
    fi
  done
fi
if [ -z "$root" ]; then
  rm -rf "$stage"
  fail 4 "el zip no contiene manifest.json"
fi

if ! ver=$(read_version "$root/manifest.json"); then
  rm -rf "$stage"
  fail 4 "manifest.json no es una extensión Manifest V3"
fi

if [ -n "$EXPECT" ] && [ "$EXPECT" != "$ver" ]; then
  rm -rf "$stage"
  fail 4 "La versión del zip no coincide con el manifiesto"
fi

current=""
if [ -f "$DEST/manifest.json" ]; then
  current=$(perl -MJSON::PP -e 'local $/; my $j=decode_json(<>); print $j->{version} || ""' "$DEST/manifest.json" 2>/dev/null || true)
  if printf '%s' "$current" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
    if ! version_gt "$ver" "$current"; then
      rm -rf "$stage"
      fail 6 "Ya está instalada la versión más reciente"
    fi
  fi
fi

ts=$(date +%Y%m%d%H%M%S)
label="${current:-prev}-$ts"
replace_dest "$root" "$label"
rm -rf "$stage"
succeed "$ver" "$backup_path"
