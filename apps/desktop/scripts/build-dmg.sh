#!/usr/bin/env bash
# Build Qterm.app (Wails v3) and package a macOS DMG for Apple Silicon.
#
# Usage (from apps/desktop):
#   ./scripts/build-dmg.sh
#   ./scripts/build-dmg.sh arm64
#
# Output:
#   build/bin/*.app
#   build/bin/Qterm-macos-arm64.dmg

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v wails3 >/dev/null 2>&1; then
  echo "error: wails3 CLI not found (install: go install github.com/wailsapp/wails/v3/cmd/wails3@v3.1.0)" >&2
  exit 1
fi

ARCH="${1:-}"
if [[ -z "$ARCH" ]]; then
  case "$(uname -m)" in
    arm64|aarch64) ARCH=arm64 ;;
    *)
      echo "error: Qterm ships Apple Silicon only (got $(uname -m))" >&2
      exit 1
      ;;
  esac
fi

if [[ "$ARCH" != "arm64" ]]; then
  echo "error: arch must be arm64 (Apple Silicon). Intel builds are not shipped." >&2
  exit 1
fi

VERSION="$(python3 -c "import json; print(json.load(open('wails.json'))['info']['productVersion'])")"
APP_NAME="Qterm"
BIN_NAME="q-term"
BIN_DIR="$ROOT/build/bin"
DMG_DOWNLOAD="$BIN_DIR/${APP_NAME}-macos-arm64.dmg"
APP_BUNDLE="$BIN_DIR/${APP_NAME}.app"

# Keep Info.plist short version aligned with wails.json on each release build.
python3 - "$VERSION" <<'PY'
import re
import sys
from pathlib import Path

version = sys.argv[1]
path = Path("build/darwin/Info.plist")
text = path.read_text()
text = re.sub(
    r"(<key>CFBundleVersion</key>\s*<string>)[^<]+",
    rf"\g<1>{version}",
    text,
)
text = re.sub(
    r"(<key>CFBundleShortVersionString</key>\s*<string>)[^<]+",
    rf"\g<1>{version}",
    text,
)
path.write_text(text)
PY

echo "==> Native helpers (computer use + dictation)"
node build/build-native-helpers.cjs || true

echo "==> ripgrep"
node build/fetch-ripgrep.cjs || true

echo "==> Frontend"
(cd frontend && pnpm run build)

echo "==> Bindings"
wails3 generate bindings -ts -i -d frontend/bindings -clean >/dev/null

echo "==> Icons"
mkdir -p build/darwin
if [[ ! -f build/darwin/icons.icns ]]; then
  wails3 generate icons -input build/appicon.png -macfilename build/darwin/icons.icns -windowsfilename build/windows/icon.ico || true
fi

echo "==> Building ${APP_NAME} v${VERSION} (darwin/arm64)"
mkdir -p "$BIN_DIR"
wails3 tool prepare-macos-output --dir "$BIN_DIR" || true
CGO_ENABLED=1 GOOS=darwin GOARCH=arm64 \
  go build -tags "production private_mac_apis" -trimpath -buildvcs=false -ldflags="-w -s" \
  -o "$BIN_DIR/$BIN_NAME" .

echo "==> Assembling .app"
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources" "$APP_BUNDLE/Contents/MacOS/helpers"
cp "$BIN_DIR/$BIN_NAME" "$APP_BUNDLE/Contents/MacOS/$BIN_NAME"
cp build/darwin/Info.plist "$APP_BUNDLE/Contents/Info.plist"
if [[ -f build/darwin/icons.icns ]]; then
  cp build/darwin/icons.icns "$APP_BUNDLE/Contents/Resources/icons.icns"
fi
if [[ -f build/darwin/Assets.car ]]; then
  cp build/darwin/Assets.car "$APP_BUNDLE/Contents/Resources/Assets.car"
fi
for helper in qterm-computer-use qterm-dictation rg; do
  if [[ -f "build/native/$helper" ]]; then
    cp "build/native/$helper" "$APP_BUNDLE/Contents/MacOS/helpers/$helper"
    chmod +x "$APP_BUNDLE/Contents/MacOS/helpers/$helper"
  fi
done
chmod +x "$APP_BUNDLE/Contents/MacOS/$BIN_NAME"

echo "==> Hosts for the user's other machines"
# Published beside the DMG, which has only their checksums: see build-hosts.sh.
rm -rf "$BIN_DIR/hosts"
./scripts/build-hosts.sh "$BIN_DIR/hosts"
cp "$BIN_DIR/hosts/hosts.json" "$APP_BUNDLE/Contents/Resources/hosts.json"
# Says to other computers that this app can be attached to (machines/ssh.go).
echo 1 > "$APP_BUNDLE/Contents/Resources/attach"

# Ad hoc: there is no paid certificate. Such a signature is known by its hash,
# which changes with every build, and so would every privacy grant given to the
# app (Accessibility, microphone, notifications). Naming the app by its id
# instead keeps them across updates. That is for the bundle alone: what is
# nested has ids of its own. Last, as any change after it would break the seal.
echo "==> Signing"
BUNDLE_ID="$(plutil -extract CFBundleIdentifier raw -o - "$APP_BUNDLE/Contents/Info.plist")"
xattr -cr "$APP_BUNDLE"
codesign --force --deep --sign - "$APP_BUNDLE"
codesign --force --sign - -r "=designated => identifier \"$BUNDLE_ID\"" "$APP_BUNDLE"
codesign --verify --deep --strict "$APP_BUNDLE"

echo "==> Packaging DMG"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/qterm-dmg.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

cp -R "$APP_BUNDLE" "$STAGE/${APP_NAME}.app"
ln -s /Applications "$STAGE/Applications"

rm -f "$DMG_DOWNLOAD"
hdiutil create \
  -volname "$APP_NAME" \
  -srcfolder "$STAGE" \
  -ov \
  -format ULMO \
  "$DMG_DOWNLOAD"

echo
echo "Done."
echo "  App:  $APP_BUNDLE"
echo "  DMG:  $DMG_DOWNLOAD"
ls -lh "$DMG_DOWNLOAD" "$APP_BUNDLE/Contents/MacOS/"* 2>/dev/null | sed 's/^/  /'
