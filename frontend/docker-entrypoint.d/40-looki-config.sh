#!/bin/sh
set -eu

: "${VITE_GOOGLE_MAPS_API_KEY:=}"
: "${VITE_GOOGLE_MAP_ID:=}"

case "$VITE_GOOGLE_MAPS_API_KEY$VITE_GOOGLE_MAP_ID" in
  *[!a-zA-Z0-9_-]*)
    echo 'Google Maps configuration contains unsupported characters.' >&2
    exit 1
    ;;
esac

printf 'globalThis.__LOOKI_CONFIG__ = { googleMapsApiKey: "%s", googleMapId: "%s" };\n' \
  "$VITE_GOOGLE_MAPS_API_KEY" "$VITE_GOOGLE_MAP_ID" \
  > /usr/share/nginx/html/config.js
