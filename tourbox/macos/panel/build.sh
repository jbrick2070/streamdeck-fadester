#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
repo="$(cd ../../.. && pwd)"
# --store builds the Mac App Store edition (docs/MAC-APP-STORE.md) in build/store: no native T-bar helper (the App
# Sandbox forbids Accessibility), Info.plist FadesterEdition=store, its own bundle identifier, and the sandbox
# entitlements in store/. Ad-hoc signed unless --sign (an Apple Distribution identity) and --profile (the Mac App
# Store provisioning profile for that bundle identifier) are given together.
usage='Usage: build.sh [--ui-only | --store [--sign IDENTITY --profile PROFILE]]'
mode=""; store=0; sign_identity=""; profile=""
while (($#)); do
  case "$1" in
    --ui-only) mode=--ui-only;;
    --store) store=1;;
    --sign) sign_identity="${2:?$usage}"; shift;;
    --profile) profile="${2:?$usage}"; shift;;
    *) echo "$usage" >&2; exit 2;;
  esac
  shift
done
if [[ -n "$mode" && "$store" == 1 ]] || { [[ "$store" == 0 ]] && [[ -n "$sign_identity$profile" ]]; } || [[ -n "$sign_identity" && -z "$profile" ]] || [[ -z "$sign_identity" && -n "$profile" ]]; then
  echo "$usage" >&2; exit 2
fi
if [[ -n "$profile" ]]; then profile="$(cd "$(dirname "$profile")" && pwd)/$(basename "$profile")"; test -f "$profile" || { echo "No profile at $profile" >&2; exit 2; }; fi
# The store edition's bundle identifier: register it in the developer account before signing for the store.
store_id="${FADESTER_STORE_BUNDLE_ID:-io.github.jbrick2070.fadester-companion}"
architecture="$(uname -m)"
case "$architecture" in arm64) rid=osx-arm64;; x86_64) rid=osx-x64;; *) echo 'Unsupported architecture' >&2; exit 2;; esac
app="$PWD/build/Fadester Companion.app"
if [[ "$mode" == --ui-only ]]; then app="$PWD/build/Fadester Companion UI Preview.app"; fi
if [[ "$store" == 1 ]]; then app="$PWD/build/store/Fadester Companion.app"; rm -rf "$app"; fi
python="${PYTHON:-python3}"
resources="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$resources/presets" "$resources/artwork/icons" "$resources/artwork/devices"
cp Info.plist "$app/Contents/Info.plist"
# What macOS shows when it asks for the Downloads folder, in the suite's 13 languages (lproj/<language>.lproj/InfoPlist.strings).
for folder in lproj/*.lproj; do
  mkdir -p "$resources/$(basename "$folder")"
  cp "$folder/InfoPlist.strings" "$resources/$(basename "$folder")/InfoPlist.strings"
done
test "$(ls -d "$resources"/*.lproj | wc -l | tr -d " ")" = 13 || { echo "Expected 13 InfoPlist.strings languages" >&2; exit 1; }
# The version the app shows is the release's: Fadester Companion's in installer/components.json.
companion_version="$("$python" -c 'import json, sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["components"]["companion"]["version"])' "$repo/installer/components.json")"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $companion_version" "$app/Contents/Info.plist"
if [[ "$store" == 1 ]]; then
  # The App Store wants a build number that grows with every upload of the same version.
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $store_id" -c "Set :CFBundleVersion ${FADESTER_BUILD_NUMBER:-1}" \
    -c "Add :FadesterEdition string store" -c "Add :LSApplicationCategoryType string public.app-category.utilities" "$app/Contents/Info.plist"
fi
localized_presets="$PWD/build/localized-presets"
localized_mac="$PWD/build/localized-mac-presets"
rm -rf "$localized_presets" "$localized_mac"
"$python" "$repo/tourbox/presets/build.py" --check --localized-out "$localized_presets"
"$python" "$repo/tourbox/presets/build_macos.py" --check --localized-out "$localized_mac"
cp "$repo/tourbox/presets/map.json" "$resources/presets/"
# Each language's Control map and Mac TourBox preset (the same shortcuts, translated labels), as the Windows
# ZIP has them in presets/<locale>/. The Windows .tb files written beside those maps are not bundled.
for folder in "$localized_presets"/*/; do
  locale="$(basename "$folder")"
  mkdir -p "$resources/presets/$locale"
  cp "$folder/map.json" "$resources/presets/$locale/map.json"
  cp "$localized_mac/$locale/OBS Fadester for TourBox.tb" "$resources/presets/$locale/OBS Fadester for TourBox.tb"
done
rm -rf "$localized_presets" "$localized_mac"
cp "$repo/tourbox/presets/macos/OBS Fadester for TourBox.tb" "$resources/presets/"
cp "$repo/tourbox/artwork/icons/"*.png "$resources/artwork/icons/"
for device in stream-deck opendeck midi; do cp "$repo/tourbox/artwork/devices/$device.png" "$resources/artwork/devices/"; done
icon_src="$repo/tourbox/store/assets/Square44x44Logo.targetsize-256.png"
if [[ -f "$icon_src" ]]; then
  iconset="$PWD/build/AppIcon.iconset"
  rm -rf "$iconset"
  mkdir -p "$iconset"
  for spec in "16 icon_16x16.png" "32 icon_16x16@2x.png" "32 icon_32x32.png" "64 icon_32x32@2x.png" "128 icon_128x128.png" "256 icon_128x128@2x.png" "256 icon_256x256.png" "512 icon_256x256@2x.png" "512 icon_512x512.png" "1024 icon_512x512@2x.png"; do
    px="${spec%% *}"
    name="${spec#* }"
    /usr/bin/sips -s format png -z "$px" "$px" "$icon_src" --out "$iconset/$name" >/dev/null
  done
  /usr/bin/iconutil -c icns "$iconset" -o "$resources/AppIcon.icns"
  rm -rf "$iconset"
fi
cp "$repo/LICENSE" "$resources/LICENSE"
cp README.md "$resources/README.md"
# The help home's offline copy for the Mac (help/<language>/…, START-HERE.html), from docs/help-src; Help opens the
# panel's language. It needs Node and the repository's packages (npm ci); a Node under ~/.local/node counts too.
if [[ -d "$HOME/.local/node/bin" ]]; then export PATH="$HOME/.local/node/bin:$PATH"; fi
command -v node >/dev/null || { echo "Building needs Node (npm ci in the repository) for the offline help." >&2; exit 1; }
(cd "$repo" && node --import tsx scripts/help/build-help.ts --offline "$resources" --platform mac --version "$companion_version")
for locale in en de es fr it ja ko nl pt-BR ru tr zh-CN zh-TW; do
  test -f "$resources/help/$locale/index.html" || { echo "Missing offline help help/$locale/index.html" >&2; exit 1; }
done
# The panel's 13 languages come from the Windows panel's catalog; refuse a stale PanelStrings.swift.
node make-strings.cjs --check
# The store edition is universal (Apple silicon and Intel): the panel and the Shortcuts helper as one program each,
# the .NET host once per architecture (host-arm64, host-x64; RuntimePaths.host). The download edition is per chip.
slices=("$architecture"); [[ "$store" == 1 ]] && slices=(arm64 x86_64)
store_flags=(); [[ "$store" == 1 ]] && store_flags=(-D FADESTER_STORE)
panel_slices=()
for slice in "${slices[@]}"; do
  /usr/bin/swiftc -swift-version 5 -parse-as-library -O -warnings-as-errors \
    -target "$slice-apple-macosx12.0" -framework AppKit -framework ApplicationServices -framework CryptoKit -framework Security \
    ${store_flags[@]+"${store_flags[@]}"} \
    PanelStrings.swift PanelText.swift Model.swift ObsDiscovery.swift UpdateCheck.swift HostController.swift ShowMe.swift Panel.swift Main.swift \
    -o "$app/Contents/MacOS/Fadester Companion-$slice"
  panel_slices+=("$app/Contents/MacOS/Fadester Companion-$slice")
done
/usr/bin/lipo -create "${panel_slices[@]}" -output "$app/Contents/MacOS/Fadester Companion"
rm -f "${panel_slices[@]}"
if [[ "$mode" != --ui-only ]]; then
  dotnet="${DOTNET:-}"
  if [[ -z "$dotnet" ]]; then
    if command -v dotnet >/dev/null; then dotnet="$(command -v dotnet)"; else dotnet="$HOME/.dotnet/dotnet"; fi
  fi
  mkdir -p "$resources/runtime" "$resources/vjster/obs"
  vjster_obs=""
  for candidate in "$repo/io.github.jbrick2070.fadester-for-obs.sdPlugin/bin/vjster/obs" "$repo/com.jbrick2070.vjster.sdPlugin/bin/obs"; do
    if [[ -f "$candidate/player.html" && -f "$candidate/player.js" ]]; then vjster_obs="$candidate"; break; fi
  done
  if [[ -z "$vjster_obs" ]]; then
    (cd "$repo" && npm run build:vjster-page)
    vjster_obs="$repo/com.jbrick2070.vjster.sdPlugin/bin/obs"
  fi
  cp "$vjster_obs/player.html" "$vjster_obs/player.js" "$resources/vjster/obs/"
  publish_host() { # runtime identifier, folder
    "$dotnet" publish "$repo/tourbox/macos/host/FadesterMacHost.csproj" -c Release -r "$1" --self-contained true \
      -p:PublishSingleFile=true -p:DebugType=None "-p:Version=$companion_version" -p:IncludeSourceRevisionInInformationalVersion=false \
      -o "$2" --nologo
  }
  if [[ "$store" == 1 ]]; then
    publish_host osx-arm64 "$resources/host-arm64"
    publish_host osx-x64 "$resources/host-x64"
    hosts=("$resources/host-arm64/FadesterMacHost" "$resources/host-x64/FadesterMacHost")
    native_host="$resources/host-$([[ "$architecture" == arm64 ]] && echo arm64 || echo x64)/FadesterMacHost"
  else
    publish_host "$rid" "$resources/runtime"
    hosts=("$resources/runtime/FadesterMacHost"); native_host="${hosts[0]}"
  fi
  FADESTER_UNIVERSAL="$store" bash "$repo/tourbox/macos/input/build.sh"
  /usr/bin/ditto "$repo/tourbox/macos/input/build/Fadester Companion Shortcuts.app" "$resources/runtime/Fadester Companion Shortcuts.app"
  # The native T-bar helper uses Accessibility, which the store edition cannot have.
  if [[ "$store" == 0 ]]; then
    bash "$repo/tourbox/macos/native/build.sh"
    /usr/bin/ditto "$repo/tourbox/macos/native/build/Fadester Companion T-bar.app" "$resources/runtime/Fadester Companion T-bar.app"
  fi
  for one in "${hosts[@]}"; do /usr/bin/codesign --force --sign - --identifier io.github.jbrick2070.fadester-tourbox.host "$one"; done
  mkdir -p "$resources/runtime-notices"
  sdkroot="${DOTNET_ROOT:-$(dirname "$dotnet")}"
  cp "$sdkroot/LICENSE.txt" "$sdkroot/ThirdPartyNotices.txt" "$resources/runtime-notices/"
  # This Mac runs its own architecture's host (the other is checked by its build and its signature).
  "$native_host" --self-test
  if [[ "$store" == 0 ]]; then "$resources/runtime/Fadester Companion T-bar.app/Contents/MacOS/FadesterNativeSlider" --self-test; fi
  "$resources/runtime/Fadester Companion Shortcuts.app/Contents/MacOS/FadesterMacShortcuts" --self-test --map "$resources/presets/map.json"
fi
/usr/bin/codesign --force --sign - --identifier io.github.jbrick2070.fadester-tourbox.panel "$app"
/usr/bin/codesign --verify --deep --strict "$app"
"$app/Contents/MacOS/Fadester Companion" --self-test
if [[ "$store" == 0 ]]; then
  echo "Built $app ($architecture). Ad-hoc signature only; not notarized. No live OBS, shortcuts or GUI launched."
  exit 0
fi

# The store edition: the self-tests above ran before the sandbox (a sandboxed run would make a container on this
# Mac). Now sign inside out: each child inherits the panel's sandbox, and only the panel holds real entitlements.
test ! -e "$resources/runtime/Fadester Companion T-bar.app" || { echo "The store edition must not hold the T-bar helper" >&2; exit 1; }
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $store_id.shortcuts" "$resources/runtime/Fadester Companion Shortcuts.app/Contents/Info.plist"
panel_entitlements="$PWD/store/panel.entitlements"
sign=(/usr/bin/codesign --force --sign -)
if [[ -n "$sign_identity" ]]; then
  sign=(/usr/bin/codesign --force --sign "$sign_identity" --options runtime --timestamp)
  profile_plist="$(mktemp)"; panel_entitlements="$(mktemp).entitlements"
  trap 'rm -f "$profile_plist" "$panel_entitlements"' EXIT
  /usr/bin/security cms -D -i "$profile" > "$profile_plist"
  team="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.developer.team-identifier' "$profile_plist")"
  application="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.application-identifier' "$profile_plist")"
  test "$application" = "$team.$store_id" || { echo "The profile is for $application, not $team.$store_id" >&2; exit 1; }
  cp "$PWD/store/panel.entitlements" "$panel_entitlements"
  /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string $application" \
    -c "Add :com.apple.developer.team-identifier string $team" "$panel_entitlements"
  cp "$profile" "$app/Contents/embedded.provisionprofile"
  /usr/bin/xattr -d com.apple.quarantine "$app/Contents/embedded.provisionprofile" 2>/dev/null || true
fi
# Strip any leftover extended attributes (e.g. com.apple.quarantine, ITMS-91109) before signing.
/usr/bin/xattr -cr "$app"
for one in "${hosts[@]}"; do "${sign[@]}" --entitlements "$PWD/store/host.entitlements" --identifier "$store_id.host" "$one"; done
"${sign[@]}" --entitlements "$PWD/store/child.entitlements" "$resources/runtime/Fadester Companion Shortcuts.app"
"${sign[@]}" --entitlements "$panel_entitlements" "$app"
# productbuild preserves file modes under /Applications. A private build umask can leave
# even the signature unreadable to other users (App Store validation error 90255).
/bin/chmod -R a+rX "$app"
/usr/bin/codesign --verify --deep --strict "$app"
# What the sandbox test showed each part needs is what each part holds.
entitled() {
  local held; held="$(mktemp)"
  /usr/bin/codesign -d --entitlements - --xml "$1" > "$held" 2>/dev/null
  /usr/libexec/PlistBuddy -c "Print :$2" "$held" 2>/dev/null || true
  rm -f "$held"
}
for key in com.apple.security.app-sandbox com.apple.security.network.client com.apple.security.network.server com.apple.security.files.downloads.read-write \
  com.apple.security.files.user-selected.read-write com.apple.security.files.bookmarks.app-scope; do
  test "$(entitled "$app" "$key")" = true || { echo "The store panel lacks $key" >&2; exit 1; }
done
for child in "${hosts[@]}" "$resources/runtime/Fadester Companion Shortcuts.app"; do
  test "$(entitled "$child" com.apple.security.inherit)" = true || { echo "$child does not inherit the sandbox" >&2; exit 1; }
done
for one in "${hosts[@]}"; do test "$(entitled "$one" com.apple.security.cs.allow-jit)" = true || { echo "$one lacks allow-jit" >&2; exit 1; }; done
# Universal: both chips in the panel and the Shortcuts helper, and each host for its own.
for program in "$app/Contents/MacOS/Fadester Companion" "$resources/runtime/Fadester Companion Shortcuts.app/Contents/MacOS/FadesterMacShortcuts"; do
  test "$(/usr/bin/lipo -archs "$program")" = "arm64 x86_64" || test "$(/usr/bin/lipo -archs "$program")" = "x86_64 arm64" || { echo "$program is not universal" >&2; exit 1; }
done
test "$(/usr/bin/lipo -archs "$resources/host-arm64/FadesterMacHost")" = arm64 && test "$(/usr/bin/lipo -archs "$resources/host-x64/FadesterMacHost")" = x86_64
test ! -e "$resources/runtime/FadesterMacHost" || { echo "The universal store build keeps its hosts in host-arm64 and host-x64" >&2; exit 1; }
test "$(/usr/libexec/PlistBuddy -c 'Print :FadesterEdition' "$app/Contents/Info.plist")" = store
echo "Built the Mac App Store edition $app (universal: arm64 and x86_64, $store_id), $([[ -n "$sign_identity" ]] && echo "signed by $sign_identity" || echo "ad-hoc signed: for testing, not for upload")."
