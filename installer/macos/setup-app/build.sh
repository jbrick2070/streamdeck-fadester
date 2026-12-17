#!/bin/bash
# Builds "Fadester Suite Setup.app" (universal) around a suite package from ../build-suite.sh, and packs it in a
# disk image with the window macOS users expect: the app, Help, nothing else.
#
#   installer/macos/setup-app/build.sh <Fadester-Suite-<version>-macOS.pkg> <output folder>
#       [--sign "Developer ID Application: Name (TEAMID)"] [--notarize <notarytool profile>]
#       [--version <X.Y.Z>] for a Mac-only Suite release
#
# Unsigned (ad-hoc) without --sign. The package inside should be signed with the Developer ID Installer identity
# by build-suite.sh first; this script signs the app and the disk image, and notarizes the disk image.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
pkg="${1:?suite package}"; out="${2:?output folder}"; shift 2
sign=''; notarize=''; suite=''
while [ $# -gt 0 ]; do
  case "$1" in
    --sign) sign="$2"; shift 2 ;;
    --notarize) notarize="$2"; shift 2 ;;
    --version) suite="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
[ -z "$notarize" ] || [ -n "$sign" ] || { echo "--notarize needs --sign." >&2; exit 2; }
[ -f "$pkg" ] || { echo "Not found: $pkg" >&2; exit 1; }

json() { /usr/bin/plutil -extract "$2" raw -o - "$1"; }
suite="${suite:-$(json "$repo/package.json" version)}"
[[ "$suite" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid Mac Suite version: $suite" >&2; exit 2; }
mac_pins="$repo/installer/macos/components.json"; win_pins="$repo/installer/components.json"

mkdir -p "$out"; out="$(cd "$out" && pwd)"
work="$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/fadester-setup.XXXXXX")"
trap 'rm -rf "$work"' EXIT
# Fadester for OBS: the version of the plugin in this package (build-suite.sh reads it from the plugin itself).
/usr/sbin/pkgutil --expand "$pkg" "$work/pkg"
sd_version="$(/usr/bin/xmllint --xpath 'string(/pkg-info/@version)' "$work/pkg/fadester-for-obs.pkg/PackageInfo")"
[[ "$sd_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$pkg: invalid Fadester for OBS version: $sd_version" >&2; exit 1; }
app="$work/Fadester Suite Setup.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

for arch in arm64 x86_64; do
  /usr/bin/swiftc -swift-version 5 -parse-as-library -O -warnings-as-errors \
    -target "$arch-apple-macosx13.0" -framework AppKit -framework SwiftUI \
    "$here/Setup.swift" -o "$work/setup-$arch"
done
/usr/bin/lipo -create "$work/setup-arm64" "$work/setup-x86_64" -output "$app/Contents/MacOS/Fadester Suite Setup"

/usr/bin/sed "s/@SUITE_VERSION@/$suite/g" "$here/Info.plist" > "$app/Contents/Info.plist"
/usr/bin/plutil -lint -s "$app/Contents/Info.plist"
cp "$pkg" "$app/Contents/Resources/Fadester-Suite.pkg"
cat > "$app/Contents/Resources/suite.json" <<EOF
{"suite": "$suite", "midiFadester": "$(json "$mac_pins" components.midiFadester.version)",
 "playlister": "$(json "$mac_pins" components.playlister.version)",
 "fadesterForObs": "$sd_version",
 "companion": "$(json "$win_pins" components.companion.version)"}
EOF
/usr/bin/plutil -lint -s "$app/Contents/Resources/suite.json" 2>/dev/null || /usr/bin/python3 -m json.tool "$app/Contents/Resources/suite.json" >/dev/null

# The suite's own three-fader icon (the Windows wizard's artwork), on the Mac's rounded square.
icon_src="$repo/installer/art/wizard-small-250.png"
iconset="$work/AppIcon.iconset"; mkdir -p "$iconset"
/usr/bin/swift - "$icon_src" "$work/icon-1024.png" <<'SWIFT'
import AppKit
let source = NSImage(contentsOfFile: CommandLine.arguments[1])!
let size = 1024.0, inset = 100.0, tile = NSRect(x: inset, y: inset, width: size - 2 * inset, height: size - 2 * inset)
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
let shape = NSBezierPath(roundedRect: tile, xRadius: 185, yRadius: 185)
NSGradient(starting: NSColor(calibratedRed: 0.17, green: 0.19, blue: 0.24, alpha: 1),
           ending: NSColor(calibratedRed: 0.07, green: 0.08, blue: 0.11, alpha: 1))!.draw(in: shape, angle: -90)
let art = tile.insetBy(dx: 150, dy: 150)
let scale = min(art.width / source.size.width, art.height / source.size.height)
let drawn = NSSize(width: source.size.width * scale, height: source.size.height * scale)
source.draw(in: NSRect(x: art.midX - drawn.width / 2, y: art.midY - drawn.height / 2, width: drawn.width, height: drawn.height))
image.unlockFocus()
let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
try! bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
SWIFT
for spec in "16 icon_16x16.png" "32 icon_16x16@2x.png" "32 icon_32x32.png" "64 icon_32x32@2x.png" "128 icon_128x128.png" \
  "256 icon_128x128@2x.png" "256 icon_256x256.png" "512 icon_256x256@2x.png" "512 icon_512x512.png" "1024 icon_512x512@2x.png"; do
  /usr/bin/sips -s format png -z "${spec%% *}" "${spec%% *}" "$work/icon-1024.png" --out "$iconset/${spec#* }" >/dev/null
done
/usr/bin/iconutil -c icns "$iconset" -o "$app/Contents/Resources/AppIcon.icns"

if [ -n "$sign" ]; then
  /usr/bin/codesign --force --options runtime --timestamp --sign "$sign" "$app"
else
  /usr/bin/codesign --force --sign - "$app"
fi
/usr/bin/codesign --verify --strict "$app"
"$app/Contents/MacOS/Fadester Suite Setup" --self-test

# The disk image: the app and a Help link; opens as a small window.
stage="$work/dmg"; mkdir -p "$stage"
/usr/bin/ditto "$app" "$stage/Fadester Suite Setup.app"
cat > "$stage/Help.webloc" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>URL</key><string>https://jbrick2070.github.io/streamdeck-fadester/help/en/companion-mac.html</string></dict></plist>
EOF
dmg="$out/Fadester-Suite-$suite-macOS.dmg"
rm -f "$dmg" "$dmg.sha256"
/usr/bin/hdiutil create -quiet -volname "Fadester Suite $suite" -srcfolder "$stage" -fs APFS -format ULFO "$dmg"
if [ -n "$sign" ]; then
  /usr/bin/codesign --force --timestamp --sign "$sign" "$dmg"
fi
if [ -n "$notarize" ]; then
  /usr/bin/xcrun notarytool submit "$dmg" --keychain-profile "$notarize" --wait
  /usr/bin/xcrun stapler staple "$dmg"
fi
/usr/bin/ditto "$app" "$out/Fadester Suite Setup.app"
(cd "$out" && /usr/bin/shasum -a 256 "$(basename "$dmg")" > "$(basename "$dmg").sha256")
echo "Built $dmg ($(/usr/bin/stat -f %z "$dmg") bytes); $(cat "$dmg.sha256")"
[ -n "$sign" ] || echo 'Ad-hoc signed, not notarized: on another Mac, Gatekeeper asks for Open Anyway.'
