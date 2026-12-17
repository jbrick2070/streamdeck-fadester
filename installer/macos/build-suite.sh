#!/bin/bash
# Builds the Fadester Suite installer for the Mac: one .pkg that installs Midi Fadester and Playlister
# (OBS plugins), Fadester for OBS (handed to Stream Deck) and Fadester Companion (Apple silicon or
# Intel, chosen by the Mac it runs on). Everything goes to the signed-in person's home folder, so no
# administrator password is asked. See installer/macos/README.md.
#
#   installer/macos/build-suite.sh <output folder> [options]
#     --companion-arm64 <zip>   Fadester-Companion-macOS-arm64-<version>.zip (default: this version's release)
#     --companion-x64 <zip>     Fadester-Companion-macOS-x64-<version>.zip   (default: this version's release)
#     --streamdeck <file>       the .streamDeckPlugin (default: the pin in installer/components.json)
#     --version <X.Y.Z>         Mac-only Suite version (default: the shared suite release version)
#     --sign <identity>         "Developer ID Installer: Name (TEAMID)"; unsigned without it
#     --sign-app <identity>     "Developer ID Application: Name (TEAMID)": re-signs every program inside (OBS plugins,
#                               Fadester Companion) with the hardened runtime, as notarization requires
#     --notarize <profile>      notarytool keychain profile; needs --sign. Submits, waits and staples.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
out=''; co_arm=''; co_x64=''; sd=''; sign=''; sign_app=''; notarize=''; suite_version=''
while [ $# -gt 0 ]; do
  case "$1" in
    --companion-arm64) co_arm="$2"; shift 2 ;;
    --companion-x64) co_x64="$2"; shift 2 ;;
    --streamdeck) sd="$2"; shift 2 ;;
    --version) suite_version="$2"; shift 2 ;;
    --sign) sign="$2"; shift 2 ;;
    --sign-app) sign_app="$2"; shift 2 ;;
    --notarize) notarize="$2"; shift 2 ;;
    -*) echo "Unknown option: $1" >&2; exit 2 ;;
    *) [ -z "$out" ] || { echo "Only one output folder, please." >&2; exit 2; }; out="$1"; shift ;;
  esac
done
[ -n "$out" ] || { echo "Usage: build-suite.sh <output folder> [options]" >&2; exit 2; }
[ -z "$notarize" ] || { [ -n "$sign" ] && [ -n "$sign_app" ]; } || { echo "--notarize needs --sign and --sign-app." >&2; exit 2; }
[ "$(uname -s)" = Darwin ] || { echo "This script runs on macOS only." >&2; exit 2; }

json() { /usr/bin/plutil -extract "$2" raw -o - "$1"; }
sha() { /usr/bin/shasum -a 256 "$1" | /usr/bin/awk '{print $1}'; }
fetch() { # url file sha256
  /usr/bin/curl --fail --location --silent --show-error --proto '=https' --tlsv1.2 -o "$2" "$1"
  local got; got="$(sha "$2")"
  [ "$got" = "$3" ] || { echo "SHA-256 mismatch for $1: expected $3, got $got" >&2; exit 1; }
}

mac_pins="$here/components.json"
win_pins="$repo/installer/components.json"
suite_version="${suite_version:-$(json "$repo/package.json" version)}"
[[ "$suite_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid Mac Suite version: $suite_version" >&2; exit 2; }
midi_version="$(json "$mac_pins" components.midiFadester.version)"
play_version="$(json "$mac_pins" components.playlister.version)"
co_version="$(json "$win_pins" components.companion.version)"

mkdir -p "$out"; out="$(cd "$out" && pwd)"
work="$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/fadester-suite.XXXXXX")"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/dl" "$work/packages" "$work/resources"

# 1. The OBS plugins: each plugin's own released package, verified, with its component package taken
#    out unchanged (nothing is merged or rebuilt). With --sign-app the plugin inside is signed with Developer ID and
#    the component is rebuilt around it with the same identifier, version, install location and scripts.
for key in midiFadester playlister; do
  file="$work/dl/$(json "$mac_pins" "components.$key.file")"
  fetch "$(json "$mac_pins" "components.$key.url")" "$file" "$(json "$mac_pins" "components.$key.sha256")"
  /usr/sbin/pkgutil --expand "$file" "$work/x-$key"
  inner="$(json "$mac_pins" "components.$key.innerPackage")"
  [ -d "$work/x-$key/$inner" ] || { echo "$key: $inner is not in its package." >&2; exit 1; }
  if [ -z "$sign_app" ]; then
    /usr/sbin/pkgutil --flatten "$work/x-$key/$inner" "$work/packages/$inner"
    continue
  fi
  /usr/sbin/pkgutil --expand-full "$file" "$work/full-$key"
  full="$work/full-$key/$inner"
  find "$full/Payload" -maxdepth 6 -type d -name '*.plugin' -not -name '*.dSYM' -print0 |
    while IFS= read -r -d '' plugin; do bash "$here/signing/sign-tree.sh" "$sign_app" "$plugin"; done
  /usr/bin/pkgbuild --quiet --analyze --root "$full/Payload" "$work/$key.plist"
  index=0
  while /usr/bin/plutil -extract "$index.RootRelativeBundlePath" raw -o /dev/null "$work/$key.plist" 2>/dev/null; do
    /usr/bin/plutil -replace "$index.BundleIsRelocatable" -bool false "$work/$key.plist"
    index=$((index + 1))
  done
  scripts=()
  [ ! -d "$full/Scripts" ] || scripts=(--scripts "$full/Scripts")
  /usr/bin/pkgbuild --quiet --root "$full/Payload" --install-location / --component-plist "$work/$key.plist" \
    --identifier "$(json "$mac_pins" "components.$key.identifier")" --version "$(json "$mac_pins" "components.$key.version")" \
    ${scripts[@]+"${scripts[@]}"} "$work/packages/$inner"
done

# 2. Fadester for OBS: staged in the person's Library; its postinstall opens it, so Stream Deck imports it.
sd_name='io.github.jbrick2070.fadester-for-obs.streamDeckPlugin'
if [ -z "$sd" ]; then
  sd="$work/dl/$sd_name"
  fetch "$(json "$win_pins" components.fadesterForObs.url)" "$sd" "$(json "$win_pins" components.fadesterForObs.sha256)"
fi
[ -f "$sd" ] || { echo "Not found: $sd" >&2; exit 1; }
# The version is the plugin's own, not the pin's: a release build passes the plugin it has just built, which is newer
# than the last published one. Setup compares it with the installed plugin, so a wrong one hides the update.
/usr/bin/unzip -p "$sd" io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json > "$work/sd-manifest.json"
sd_version="$(json "$work/sd-manifest.json" Version | /usr/bin/cut -d. -f1-3)"
[[ "$sd_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$sd: invalid plugin version: $sd_version" >&2; exit 1; }
# Notarization looks inside the .streamDeckPlugin (a ZIP): with --sign-app every Mac program in it (koffi's darwin
# .node files) is signed with Developer ID, the hardened runtime and a timestamp, and the ZIP is made again with the
# same layout. The pinned download is checked before this; Stream Deck reads the plugin as before.
if [ -n "$sign_app" ]; then
  mkdir -p "$work/sd-unzip"
  /usr/bin/ditto -x -k "$sd" "$work/sd-unzip"
  while IFS= read -r -d '' file; do
    /usr/bin/file -b "$file" | /usr/bin/grep -q 'Mach-O' || continue
    /usr/bin/codesign --force --options runtime --timestamp --sign "$sign_app" "$file"
    /usr/bin/codesign --verify --strict "$file"
  done < <(/usr/bin/find "$work/sd-unzip" -type f -print0)
  (cd "$work/sd-unzip" && /usr/bin/zip -q -r -X -y "$work/sd-signed.zip" .)
  sd="$work/sd-signed.zip"
fi
mkdir -p "$work/sd-root/Library/Application Support/Fadester Suite"
/bin/cat "$sd" > "$work/sd-root/Library/Application Support/Fadester Suite/$sd_name"
/usr/bin/pkgbuild --quiet --root "$work/sd-root" --install-location / \
  --identifier io.github.jbrick2070.fadester-suite.streamdeck --version "$sd_version" \
  --scripts "$here/scripts/streamdeck" "$work/packages/fadester-for-obs.pkg"

# 3. Fadester Companion: one package per architecture, from the release ZIPs. The app is copied as
#    built (its ad-hoc or Developer ID signature stays). Not relocatable: Installer must not "update"
#    a copy of the app it finds somewhere else, such as one unzipped in Downloads.
companion() { # arch zip expected-lipo-arch
  local arch="$1" zip="$2" want="$3" root="$work/co-$1"
  if [ -z "$zip" ]; then
    zip="$work/dl/Fadester-Companion-macOS-$arch-$co_version.zip"
    /usr/bin/curl --fail --location --silent --show-error --proto '=https' --tlsv1.2 -o "$zip" \
      "https://github.com/jbrick2070/streamdeck-fadester/releases/download/v$co_version/Fadester-Companion-macOS-$arch-$co_version.zip"
  fi
  [ -f "$zip" ] || { echo "Not found: $zip" >&2; exit 1; }
  /usr/bin/ditto -x -k "$zip" "$work/unzip-$arch"
  local app="$work/unzip-$arch/Fadester Companion/Fadester Companion.app"
  [ -d "$app" ] || { echo "$zip has no Fadester Companion.app." >&2; exit 1; }
  local got; got="$(/usr/bin/lipo -archs "$app/Contents/MacOS/Fadester Companion")"
  [ "$got" = "$want" ] || { echo "$zip: the app is $got, expected $want." >&2; exit 1; }
  local version; version="$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist")"
  [ "$version" = "$co_version" ] || { echo "$zip: the app is $version, expected $co_version." >&2; exit 1; }
  mkdir -p "$root/Applications"
  /usr/bin/ditto --norsrc --noextattr --noqtn "$app" "$root/Applications/Fadester Companion.app"
  [ -z "$sign_app" ] || bash "$here/signing/sign-tree.sh" "$sign_app" "$root/Applications/Fadester Companion.app"
  /usr/bin/codesign --verify --deep --strict "$root/Applications/Fadester Companion.app" ||
    { echo "$zip: the app's signature does not verify." >&2; exit 1; }
  /usr/bin/pkgbuild --quiet --analyze --root "$root" "$work/co-$arch.plist"
  local index=0
  while /usr/bin/plutil -extract "$index.RootRelativeBundlePath" raw -o /dev/null "$work/co-$arch.plist" 2>/dev/null; do
    /usr/bin/plutil -replace "$index.BundleIsRelocatable" -bool false "$work/co-$arch.plist"
    index=$((index + 1))
  done
  [ "$index" -gt 0 ] || { echo "$zip: no app bundle found for the package." >&2; exit 1; }
  /usr/bin/pkgbuild --quiet --root "$root" --install-location / --component-plist "$work/co-$arch.plist" \
    --identifier "io.github.jbrick2070.fadester-suite.companion.$arch" --version "$co_version" \
    "$work/packages/fadester-companion-$arch.pkg"
}
companion arm64 "$co_arm" arm64
companion x64 "$co_x64" x86_64

# 4. The pages and the list of parts, with this build's versions filled in.
fill() {
  /usr/bin/sed -e "s/@SUITE_VERSION@/$suite_version/g" -e "s/@MIDI_VERSION@/$midi_version/g" \
    -e "s/@PLAYLISTER_VERSION@/$play_version/g" -e "s/@SD_VERSION@/$sd_version/g" \
    -e "s/@COMPANION_VERSION@/$co_version/g" "$1" > "$2"
}
mkdir -p "$work/resources/en.lproj"
fill "$here/resources/welcome.html" "$work/resources/en.lproj/welcome.html"
fill "$here/resources/conclusion.html" "$work/resources/en.lproj/conclusion.html"
fill "$here/distribution.xml" "$work/distribution.xml"
if /usr/bin/grep -q '@[A-Z_]*@' "$work/distribution.xml" "$work/resources/en.lproj/"*.html; then
  echo "A @PLACEHOLDER@ was left unfilled." >&2; exit 1
fi

# 5. One installer.
pkg="$out/Fadester-Suite-$suite_version-macOS.pkg"
rm -f "$pkg" "$pkg.sha256"
sign_args=()
[ -z "$sign" ] || sign_args=(--sign "$sign" --timestamp)
/usr/bin/productbuild --quiet --distribution "$work/distribution.xml" --package-path "$work/packages" \
  --resources "$work/resources" ${sign_args[@]+"${sign_args[@]}"} "$pkg"

if [ -n "$notarize" ]; then
  /usr/bin/xcrun notarytool submit "$pkg" --keychain-profile "$notarize" --wait
  /usr/bin/xcrun stapler staple "$pkg"
fi

# 6. Check the file that ships: it must hold exactly the five parts, each where it belongs.
check="$work/check"
/usr/sbin/pkgutil --expand "$pkg" "$check"
for part in midi-fadester.pkg obs-playlister.pkg fadester-for-obs.pkg fadester-companion-arm64.pkg fadester-companion-x64.pkg; do
  [ -f "$check/$part/Payload" ] || { echo "The installer is missing $part." >&2; exit 1; }
done
[ -x "$check/fadester-for-obs.pkg/Scripts/postinstall" ] || { echo "Fadester for OBS lost its postinstall." >&2; exit 1; }
for arch in arm64 x64; do
  /usr/bin/grep -q 'relocatable="false"' "$check/fadester-companion-$arch.pkg/PackageInfo" ||
    { echo "Fadester Companion ($arch) must not be relocatable." >&2; exit 1; }
  /usr/bin/lsbom -s "$check/fadester-companion-$arch.pkg/Bom" > "$work/bom-$arch.txt"
  /usr/bin/grep -q '^\./Applications/Fadester Companion\.app/Contents/MacOS/Fadester Companion$' "$work/bom-$arch.txt" ||
    { echo "Fadester Companion ($arch) is not at Applications/Fadester Companion.app." >&2; exit 1; }
  if /usr/bin/grep -q 'relocatable="true"' "$check/fadester-companion-$arch.pkg/PackageInfo"; then
    echo "Fadester Companion ($arch) has a relocatable bundle." >&2; exit 1
  fi
done
(cd "$out" && /usr/bin/shasum -a 256 "$(basename "$pkg")" > "$(basename "$pkg").sha256")
if [ -n "$sign" ]; then
  /usr/sbin/pkgutil --check-signature "$pkg" | /usr/bin/head -4
  echo "Built $pkg ($(/usr/bin/stat -f %z "$pkg") bytes), signed${notarize:+ and notarized}; $(cat "$pkg.sha256")"
else
  echo "Built $pkg ($(/usr/bin/stat -f %z "$pkg") bytes); $(cat "$pkg.sha256")"
  echo 'Unsigned and not notarized: on another Mac, Gatekeeper asks for Open Anyway (System Settings, Privacy & Security).'
fi
