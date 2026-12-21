#!/bin/bash
# Builds the editor and photographs its states with headless Chrome, in light and dark.
#
#   scripts/shots.sh                                       # Home, Formatted, Source and the conflict question, phone size
#   scripts/shots.sh menus "home>More,editor>More" 384x832 # any states, as scripts/shots.html describes them
#
# Output: build/shots/<name>-light.png and -dark.png; without a name, build/shots/light.png and dark.png.
set -euo pipefail
cd "$(dirname "$0")/.."
name="${1:-}"; screens="${2:-home,editor,source,conflict}"; size="${3:-384x832}"
# SKIP_BUILD=1 for several runs at once: a build empties the folder the others are reading.
[ -n "${SKIP_BUILD:-}" ] || (cd editor && npm run build --silent)
mkdir -p build/shots
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
count=$(awk -F, '{print NF}' <<< "$screens")
width=$(( count * (${size%x*} + 8) + 8 )); height=$(( ${size#*x} + 16 ))
query=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1]))' "$screens")
for theme in light dark; do
  out="build/shots/${name:+$name-}$theme.png"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --virtual-time-budget=20000 --window-size="$width,$height" \
    --screenshot="$PWD/$out" "file://$PWD/scripts/shots.html?theme=$theme&size=$size&screens=$query" >/dev/null 2>&1
  echo "$out"
done
