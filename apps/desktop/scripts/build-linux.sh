#!/usr/bin/env bash
# Build Qterm (Wails v3, purego GTK3/WebKit2GTK) and package a Linux tarball.
#
# Usage (from apps/desktop):
#   ./scripts/build-linux.sh [amd64|arm64] [path/to/hosts.json]
#
# Output:
#   build/bin/Qterm-linux-<arch>.tar.gz

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ARCH="${1:-}"
HOSTS_JSON="${2:-}"

if [[ -z "$ARCH" ]]; then
  case "$(uname -m)" in
    x86_64|amd64) ARCH=amd64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *)
      echo "error: unsupported Linux architecture: $(uname -m)" >&2
      exit 1
      ;;
  esac
fi

case "$ARCH" in
  amd64|arm64) ;;
  *)
    echo "error: arch must be amd64 or arm64 (got $ARCH)" >&2
    exit 1
    ;;
esac

VERSION="$(python3 -c "import json; print(json.load(open('wails.json'))['info']['productVersion'])")"
APP_NAME="Qterm"
BIN_NAME="q-term"
BIN_DIR="$ROOT/build/bin"
ARCHIVE="$BIN_DIR/${APP_NAME}-linux-${ARCH}.tar.gz"

if [[ "${QTERM_SKIP_FRONTEND:-}" != "1" ]]; then
  echo "==> Frontend"
  (cd frontend && pnpm run build)

  if command -v wails3 >/dev/null 2>&1; then
    echo "==> Bindings"
    wails3 generate bindings -ts -i -d frontend/bindings -clean >/dev/null
  fi
fi

STAGE_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/qterm-linux.XXXXXX")"
cleanup() { rm -rf "$STAGE_ROOT"; }
trap cleanup EXIT

STAGE="$STAGE_ROOT/qterm"
mkdir -p "$STAGE"

echo "==> Building ${APP_NAME} v${VERSION} (linux/${ARCH})"
CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH" \
  go build -tags "production purego gtk3" -trimpath -buildvcs=false -ldflags="-w -s" \
  -o "$STAGE/$BIN_NAME" .
chmod 755 "$STAGE/$BIN_NAME"

if [[ -f build/appicon.png ]]; then
  cp build/appicon.png "$STAGE/icon.png"
fi

printf '%s\n' "$VERSION" > "$STAGE/VERSION"
# Says to other computers that this app can be attached to (machines/ssh.go).
printf '1\n' > "$STAGE/attach"

if [[ -n "$HOSTS_JSON" && -f "$HOSTS_JSON" ]]; then
  cp "$HOSTS_JSON" "$STAGE/hosts.json"
elif [[ -f "$BIN_DIR/hosts/hosts.json" ]]; then
  cp "$BIN_DIR/hosts/hosts.json" "$STAGE/hosts.json"
fi

cat > "$STAGE/qterm.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Qterm
Comment=One workspace for all your coding agents
Exec=@EXEC@ %U
Icon=@ICON@
Terminal=false
Categories=Development;TerminalEmulator;
StartupWMClass=Qterm
MimeType=x-scheme-handler/qterm;
DESKTOP

mkdir -p "$BIN_DIR"
rm -f "$ARCHIVE"
echo "==> Packaging tarball"
tar -C "$STAGE_ROOT" -czf "$ARCHIVE" qterm

echo
echo "Done."
echo "  Archive: $ARCHIVE"
ls -lh "$ARCHIVE" | sed 's/^/  /'
