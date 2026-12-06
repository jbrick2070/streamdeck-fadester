#!/bin/bash
# Signs a bundle (an .app or an OBS .plugin) with a Developer ID Application identity, inside out, with the hardened
# runtime and a secure timestamp, as notarization requires. FadesterMacHost (.NET) gets its JIT entitlements.
#   sign-tree.sh "<Developer ID Application: …>" <bundle>
set -euo pipefail
identity="$1"; bundle="$2"
here="$(cd "$(dirname "$0")" && pwd)"
sign() { /usr/bin/codesign --force --options runtime --timestamp --sign "$identity" "$@"; }

# 1. Loose Mach-O files that are not a bundle's main program (dylibs, helper tools); find -depth lists children first.
while IFS= read -r -d '' file; do
  /usr/bin/file -b "$file" | /usr/bin/grep -q 'Mach-O' || continue
  case "$file" in */Contents/MacOS/*) continue ;; esac
  if [ "$(/usr/bin/basename "$file")" = FadesterMacHost ]; then
    sign --entitlements "$here/dotnet-host.entitlements" "$file"
  else
    sign "$file"
  fi
done < <(/usr/bin/find "$bundle" -depth -type f -not -path '*.dSYM/*' -print0)

# 2. Nested bundles, deepest first, then the bundle itself.
while IFS= read -r -d '' nested; do
  sign "$nested"
done < <(/usr/bin/find "$bundle" -mindepth 1 -depth -type d \( -name '*.app' -o -name '*.framework' -o -name '*.plugin' -o -name '*.bundle' \) -not -path '*.dSYM*' -print0)
sign "$bundle"
/usr/bin/codesign --verify --deep --strict "$bundle"
