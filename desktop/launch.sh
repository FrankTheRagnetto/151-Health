#!/usr/bin/env bash
# 151 Health sul PC. Si trova da solo, parte da qualunque posto (menu di Plasma compreso).
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EL="$DIR/node_modules/electron/dist/electron"
if [ ! -x "$EL" ]; then
  # npm qui blocca gli script d'installazione: il binario di Electron si scompatta a mano (dalla cache)
  node "$DIR/node_modules/electron/install.js" >/dev/null 2>&1
fi
exec "$EL" "$DIR" --class=151-health --name=151-health "$@"
