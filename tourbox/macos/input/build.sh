#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="$PWD/build/Fadester Companion Shortcuts.app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/Info.plist"
architecture="$(/usr/bin/uname -m)"
case "$architecture" in arm64|x86_64) ;; *) echo 'Unsupported architecture' >&2; exit 2;; esac
# FADESTER_UNIVERSAL=1 (the Mac App Store build) makes one program for Apple silicon and Intel.
architectures="$architecture"; [[ "${FADESTER_UNIVERSAL:-}" == 1 ]] && architectures="arm64 x86_64"
slices=()
for slice in $architectures; do
  /usr/bin/swiftc -swift-version 5 -parse-as-library -O -warnings-as-errors \
    -target "$slice-apple-macosx12.0" -framework AppKit -framework Carbon \
    Core.swift Main.swift -o "$app/Contents/MacOS/FadesterMacShortcuts-$slice"
  slices+=("$app/Contents/MacOS/FadesterMacShortcuts-$slice")
done
/usr/bin/lipo -create "${slices[@]}" -output "$app/Contents/MacOS/FadesterMacShortcuts"
/bin/rm -f "${slices[@]}"
architecture="$(/usr/bin/lipo -archs "$app/Contents/MacOS/FadesterMacShortcuts")"
/usr/bin/codesign --force --sign - --identifier io.github.jbrick2070.fadester-tourbox.shortcuts "$app"
/usr/bin/codesign --verify "$app"
echo "Built Fadester Companion Shortcuts ($architecture). No shortcuts registered or app launched."
