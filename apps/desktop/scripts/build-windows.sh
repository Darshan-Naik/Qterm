#!/usr/bin/env bash
# Build Qterm (Wails v3, WebView2) and package a Windows zip archive.
# Runs with CGO_ENABLED=0 on macOS, Linux, or Windows (Git Bash/WSL).
#
# Usage (from apps/desktop):
#   ./scripts/build-windows.sh [amd64|arm64] [path/to/hosts.json]
#
# Output:
#   build/bin/Qterm-windows-<arch>.zip

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ARCH="${1:-amd64}"
HOSTS_JSON="${2:-}"

case "$ARCH" in
  amd64|arm64) ;;
  *)
    echo "error: arch must be amd64 or arm64 (got $ARCH)" >&2
    exit 1
    ;;
esac

VERSION="$(python3 -c "import json; print(json.load(open('wails.json'))['info']['productVersion'])")"
APP_NAME="Qterm"
BIN_NAME="q-term.exe"
BIN_DIR="$ROOT/build/bin"
ARCHIVE="$BIN_DIR/${APP_NAME}-windows-${ARCH}.zip"

if [[ "${QTERM_SKIP_FRONTEND:-}" != "1" ]]; then
  echo "==> Frontend"
  (cd frontend && pnpm run build)

  if command -v wails3 >/dev/null 2>&1; then
    echo "==> Bindings"
    wails3 generate bindings -ts -i -d frontend/bindings -clean >/dev/null
  fi
fi

STAGE_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/qterm-windows.XXXXXX")"
cleanup() { rm -rf "$STAGE_ROOT"; }
trap cleanup EXIT

STAGE="$STAGE_ROOT/qterm"
mkdir -p "$STAGE"

echo "==> Building ${APP_NAME} v${VERSION} (windows/${ARCH})"
CGO_ENABLED=0 GOOS=windows GOARCH="$ARCH" \
  go build -tags "production" -trimpath -buildvcs=false -ldflags="-w -s -H=windowsgui" \
  -o "$STAGE/$BIN_NAME" .

if [[ -f build/windows/icon.ico ]]; then
  cp build/windows/icon.ico "$STAGE/icon.ico"
fi
if [[ -f build/appicon.png ]]; then
  cp build/appicon.png "$STAGE/icon.png"
fi

printf '%s\n' "$VERSION" > "$STAGE/VERSION"

if [[ -n "$HOSTS_JSON" && -f "$HOSTS_JSON" ]]; then
  cp "$HOSTS_JSON" "$STAGE/hosts.json"
elif [[ -f "$BIN_DIR/hosts/hosts.json" ]]; then
  cp "$BIN_DIR/hosts/hosts.json" "$STAGE/hosts.json"
fi

mkdir -p "$BIN_DIR"
rm -f "$ARCHIVE"
echo "==> Packaging zip"
python3 - "$STAGE_ROOT" "$ARCHIVE" <<'PY'
import pathlib, sys, zipfile

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for path in sorted((root / "qterm").rglob("*")):
        if path.is_file():
            zf.write(path, path.relative_to(root).as_posix())
PY

echo
echo "Done."
echo "  Archive: $ARCHIVE"
ls -lh "$ARCHIVE" | sed 's/^/  /'
