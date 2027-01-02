package update

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const appNameInDMG = "Qterm.app"

// AppBundleFromExecutable returns the .app path that contains exe, if any.
func AppBundleFromExecutable(exe string) (string, bool) {
	const marker = ".app/Contents/MacOS/"
	i := strings.Index(exe, marker)
	if i < 0 {
		return "", false
	}
	return exe[:i+len(".app")], true
}

// RunningAppBundle is the installed Qterm.app when this process is inside one.
func RunningAppBundle() (string, bool) {
	exe, err := os.Executable()
	if err != nil {
		return "", false
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return AppBundleFromExecutable(exe)
}

// InstallDirFromExecutable returns the Linux install folder containing exe
// when it holds a packaged Qterm installation (marked by VERSION).
func InstallDirFromExecutable(exe string) (string, bool) {
	if exe == "" {
		return "", false
	}
	dir := filepath.Dir(exe)
	st, err := os.Stat(filepath.Join(dir, "VERSION"))
	if err != nil || st.IsDir() {
		return "", false
	}
	return dir, true
}

// RunningInstallDir is the installed Linux Qterm folder when running from one.
func RunningInstallDir() (string, bool) {
	exe, err := os.Executable()
	if err != nil {
		return "", false
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return InstallDirFromExecutable(exe)
}

// CanSelfUpdate reports whether this running build is an installed app that
// can replace itself on update.
func CanSelfUpdate() bool {
	switch runtime.GOOS {
	case "darwin":
		_, ok := RunningAppBundle()
		return ok
	case "linux", "windows":
		_, ok := RunningInstallDir()
		return ok
	default:
		return false
	}
}

// After is what the helper does once the new version is in place.
type After string

const (
	// Open starts the app: the user asked for the restart.
	Open After = "open"
	// OpenBehind starts it without taking the focus: nobody asked.
	OpenBehind After = "background"
	// StayClosed leaves it closed: the user quit, and that was the point.
	StayClosed After = "none"
)

// ApplyScript is the helper that outlives the app: it waits for Qterm to quit,
// swaps in the version from the DMG, and starts it. There is no UI left to
// report into, so every way it can fail puts the old version back and starts
// that instead.
//
// The bundle's contents are swapped, not the bundle: that needs no rights over
// /Applications, and keeps Dock entries pointing at the app.
func ApplyScript() string {
	return `#!/bin/bash
set -u
PID="${1:?}"
DMG="${2:?}"
APP="${3:?}"
AFTER="${4:-open}"
SRC_NAME="` + appNameInDMG + `"
HDIUTIL="${QTERM_HDIUTIL:-/usr/bin/hdiutil}"
OPEN="${QTERM_OPEN:-/usr/bin/open}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/qterm-update.XXXXXX")" || exit 1
MNT="$WORK/mnt"
NEW="$WORK/new.app"
OLD="$APP/.qterm-previous"

# kill -0 also succeeds for a zombie, so ask for the state.
running() {
  local state
  state="$(/bin/ps -o state= -p "$PID" 2>/dev/null)" || return 1
  [[ -n "$state" && "$state" != Z* ]]
}

put_back() {
  [[ -d "$OLD" ]] || return 0
  for entry in "$OLD"/*; do
    [[ -e "$entry" ]] || continue
    rm -rf "$APP/$(basename "$entry")"
    mv "$entry" "$APP/"
  done
  rm -rf "$OLD"
}

finish() {
  put_back
  "$HDIUTIL" detach "$MNT" -quiet >/dev/null 2>&1 || "$HDIUTIL" detach "$MNT" -force -quiet >/dev/null 2>&1
  rm -rf "$WORK"
  case "$AFTER" in
    open) "$OPEN" "$APP" ;;
    background) "$OPEN" -g "$APP" ;;
  esac
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

fail() {
  echo "update: $1" >&2
  exit 1
}

for _ in $(seq 1 1500); do
  running || break
  sleep 0.2
done
if running; then
  AFTER=none
  fail "Qterm is still open"
fi

mkdir -p "$MNT"
"$HDIUTIL" attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" >/dev/null || fail "could not open the installer"
SRC="$MNT/$SRC_NAME"
if [[ ! -d "$SRC" ]]; then
  SRC="$(/usr/bin/find "$MNT" -maxdepth 2 -name '*.app' -type d -print -quit)"
fi
[[ -n "$SRC" && -d "$SRC/Contents/MacOS" ]] || fail "$SRC_NAME missing in installer"

# A whole copy first: the app is only touched once everything is at hand.
/usr/bin/ditto "$SRC" "$NEW" || fail "could not copy the new version"
/usr/bin/xattr -cr "$NEW" >/dev/null 2>&1

rm -rf "$OLD"
mkdir "$OLD" || fail "no permission to change $APP"
for entry in "$APP"/*; do
  [[ -e "$entry" ]] || continue
  mv "$entry" "$OLD/" || fail "could not move the old version aside"
done
for entry in "$NEW"/*; do
  mv "$entry" "$APP/" || fail "could not move the new version in"
done
rm -rf "$OLD"
touch "$APP"
`
}

func writeApplyScript(dir string) (string, error) {
	if dir == "" {
		dir = os.TempDir()
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, "qterm-apply.sh")
	if err := os.WriteFile(path, []byte(ApplyScript()), 0o755); err != nil {
		return "", fmt.Errorf("update helper: %w", err)
	}
	return path, nil
}

// LinuxApplyScript is the detached Linux update helper: it waits for Qterm to
// quit, unpacks the verified tarball, swaps the files inside the install
// directory with rollback on failure, and relaunches q-term when requested.
func LinuxApplyScript() string {
	return `#!/bin/bash
set -u
PID="${1:?}"
ARCHIVE="${2:?}"
APP_DIR="${3:?}"
AFTER="${4:-open}"
TAR="${QTERM_TAR:-tar}"
LAUNCH="${QTERM_LAUNCH:-}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/qterm-update.XXXXXX")" || exit 1
NEW="$WORK/new"
OLD="$APP_DIR/.qterm-previous"

running() {
  local state
  state="$(ps -o state= -p "$PID" 2>/dev/null)" || return 1
  state="${state//[[:space:]]/}"
  [[ -n "$state" && "$state" != Z* ]]
}

put_back() {
  [[ -d "$OLD" ]] || return 0
  for entry in "$OLD"/*; do
    [[ -e "$entry" ]] || continue
    rm -rf "$APP_DIR/$(basename "$entry")"
    mv "$entry" "$APP_DIR/"
  done
  rm -rf "$OLD"
}

finish() {
  put_back
  rm -rf "$WORK"
  case "$AFTER" in
    open|background)
      if [[ -n "$LAUNCH" ]]; then
        "$LAUNCH" "$APP_DIR/q-term"
      else
        nohup "$APP_DIR/q-term" >/dev/null 2>&1 </dev/null &
      fi
      ;;
  esac
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

fail() {
  echo "update: $1" >&2
  exit 1
}

for _ in $(seq 1 1500); do
  running || break
  sleep 0.2
done
if running; then
  AFTER=none
  fail "Qterm is still open"
fi

mkdir -p "$NEW"
"$TAR" -xzf "$ARCHIVE" -C "$NEW" >/dev/null || fail "could not extract the update"
SRC="$NEW/qterm"
[[ -x "$SRC/q-term" ]] || fail "q-term missing in update archive"

rm -rf "$OLD"
mkdir "$OLD" || fail "no permission to change $APP_DIR"
for entry in "$APP_DIR"/*; do
  [[ -e "$entry" ]] || continue
  mv "$entry" "$OLD/" || fail "could not move the old version aside"
done
for entry in "$SRC"/*; do
  [[ -e "$entry" ]] || continue
  mv "$entry" "$APP_DIR/" || fail "could not move the new version in"
done
chmod 755 "$APP_DIR/q-term"
rm -rf "$OLD"
`
}

func writeLinuxApplyScript(dir string) (string, error) {
	if dir == "" {
		dir = os.TempDir()
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, "qterm-apply-linux.sh")
	if err := os.WriteFile(path, []byte(LinuxApplyScript()), 0o755); err != nil {
		return "", fmt.Errorf("update helper: %w", err)
	}
	return path, nil
}

// WindowsApplyScript is the detached PowerShell update helper: it waits for
// Qterm to quit, extracts the verified zip, swaps the install folder contents
// with rollback on failure, and relaunches q-term.exe when requested.
func WindowsApplyScript() string {
	return `param(
  [Parameter(Mandatory=$true)][int]$TargetPid,
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][string]$AppDir,
  [string]$After = "open"
)
$ErrorActionPreference = "Stop"

$Work = Join-Path ([System.IO.Path]::GetTempPath()) ("qterm-update-" + [System.Guid]::NewGuid().ToString("N"))
$NewDir = Join-Path $Work "new"
$OldDir = Join-Path $AppDir ".qterm-previous"

function Put-Back {
  if (-not (Test-Path $OldDir)) { return }
  Get-ChildItem -LiteralPath $OldDir -Force | ForEach-Object {
    $dest = Join-Path $AppDir $_.Name
    if (Test-Path $dest) { Remove-Item -LiteralPath $dest -Recurse -Force -ErrorAction SilentlyContinue }
    Move-Item -LiteralPath $_.FullName -Destination $AppDir -Force
  }
  Remove-Item -LiteralPath $OldDir -Recurse -Force -ErrorAction SilentlyContinue
}

try {
  for ($i = 0; $i -lt 1500; $i++) {
    if (-not (Get-Process -Id $TargetPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 200
  }
  if (Get-Process -Id $TargetPid -ErrorAction SilentlyContinue) {
    $After = "none"
    throw "Qterm is still open"
  }

  New-Item -ItemType Directory -Path $NewDir -Force | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $NewDir -Force
  $Src = Join-Path $NewDir "qterm"
  if (-not (Test-Path (Join-Path $Src "q-term.exe"))) {
    throw "q-term.exe missing in update archive"
  }

  if (Test-Path $OldDir) { Remove-Item -LiteralPath $OldDir -Recurse -Force }
  New-Item -ItemType Directory -Path $OldDir -Force | Out-Null

  Get-ChildItem -LiteralPath $AppDir -Force | Where-Object { $_.Name -ne ".qterm-previous" } | ForEach-Object {
    Move-Item -LiteralPath $_.FullName -Destination $OldDir -Force
  }
  Get-ChildItem -LiteralPath $Src -Force | ForEach-Object {
    Move-Item -LiteralPath $_.FullName -Destination $AppDir -Force
  }
  Remove-Item -LiteralPath $OldDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  Write-Error ("update: " + $_.Exception.Message)
  Put-Back
} finally {
  if (Test-Path $Work) { Remove-Item -LiteralPath $Work -Recurse -Force -ErrorAction SilentlyContinue }
  if ($After -eq "open" -or $After -eq "background") {
    $exe = Join-Path $AppDir "q-term.exe"
    if (Test-Path $exe) {
      Start-Process -FilePath $exe -WorkingDirectory $AppDir | Out-Null
    }
  }
}
`
}

func writeWindowsApplyScript(dir string) (string, error) {
	if dir == "" {
		dir = os.TempDir()
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, "qterm-apply.ps1")
	if err := os.WriteFile(path, []byte(WindowsApplyScript()), 0o644); err != nil {
		return "", fmt.Errorf("update helper: %w", err)
	}
	return path, nil
}
