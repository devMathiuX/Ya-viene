#!/usr/bin/env bash
# Crea la firma de Android. Se corre una sola vez, en Git Bash: bash scripts/crear-firma.sh
set -euo pipefail
# Sin esto, Git Bash en Windows convierte "/CN=..." en una ruta.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."
out=ya-viene-firma.p12
if [ -e "$out" ]; then echo "Ya existe $out. No la reemplaces: sin ella no se puede actualizar la app." >&2; exit 1; fi
umask 077
key="$(mktemp)"; cert="$(mktemp)"
trap 'rm -f "$key" "$cert"' EXIT
CLAVE="$(openssl rand -hex 24)"; export CLAVE
openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes -subj "/CN=Ya Viene" -keyout "$key" -out "$cert" 2>/dev/null
openssl pkcs12 -export -name ya-viene -inkey "$key" -in "$cert" -passout env:CLAVE -out "$out"
base64 < "$out" | tr -d '\n' > "$out.base64"
echo "Listo. Guardá una copia de $out y de esta contraseña fuera de la computadora:"
echo "$CLAVE"
echo "En GitHub: ANDROID_KEYSTORE_PASSWORD es la contraseña, y ANDROID_KEYSTORE_BASE64, el contenido de $out.base64."
