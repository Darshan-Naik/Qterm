#!/bin/bash
# Installs the latest Qterm, or replaces the installed copy with it, and opens
# it. Automatically detects macOS (Apple silicon) and Linux (x86_64, arm64):
#
#   curl -fsSL https://qterm.in/install | bash
#
# The release workflow attaches this file to every release. On macOS, the build
# has no Developer ID signature, so macOS blocks a copy downloaded through a
# browser. Browsers mark downloads as quarantined and curl doesn't, so a copy
# installed this way opens cleanly.

set -euo pipefail

SITE="${QTERM_RELEASE_SITE:-https://github.com/Darshan-Naik/Qterm/releases}"
BUNDLE_ID=com.darshannaik.qterm
MAC_NAME=Qterm.app
EXECUTABLE=q-term

fail() {
  echo "$1" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing required tool: $1. Install it, then run this again."
}

WORK=""
cleanup() {
  [[ -n "$WORK" ]] || return 0
  if [[ -d "$WORK/mnt" ]]; then
    hdiutil detach "$WORK/mnt" -quiet 2>/dev/null \
      || hdiutil detach "$WORK/mnt" -force -quiet 2>/dev/null || true
  fi
  rm -rf "$WORK"
  WORK=""
}

# Both files from one release, by its tag: "latest" can move between the two.
download() {
  local asset="$1" url tag
  if [[ -n "${QTERM_VERSION:-}" ]]; then
    tag="v${QTERM_VERSION#v}"
  else
    url="$(curl -fsSL -o /dev/null -w '%{url_effective}' "$SITE/latest")" || return 1
    tag="${url##*/}"
    [[ "$tag" == v* ]] || return 1
  fi
  curl -fsSL --retry 3 -o "$WORK/SHA256SUMS" "$SITE/download/$tag/SHA256SUMS" || return 1
  echo "Downloading Qterm ${tag#v} ($asset)"
  if [[ -t 1 ]]; then
    curl -fL --retry 3 --progress-bar -o "$WORK/$asset" "$SITE/download/$tag/$asset"
  else
    curl -fsSL --retry 3 -o "$WORK/$asset" "$SITE/download/$tag/$asset"
  fi
}

verify_sha256() {
  local asset="$1" line
  line="$(grep -E " \*?${asset}$" "$WORK/SHA256SUMS" | head -n 1 || true)"
  [[ -n "$line" ]] || return 1
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$WORK" && printf '%s\n' "$line" | sha256sum -c - >/dev/null 2>&1)
  elif command -v shasum >/dev/null 2>&1; then
    (cd "$WORK" && printf '%s\n' "$line" | shasum -a 256 -c - >/dev/null 2>&1)
  else
    fail "Missing sha256sum or shasum to verify the download."
  fi
}

# In 256 colours: Terminal only draws 24-bit ones on recent macOS.
banner() {
  local colors=(255 252 249 246 243 240) row i=0
  echo
  while IFS= read -r row; do
    printf '\033[38;5;%sm%s\033[0m\n' "${colors[$i]}" "$row"
    i=$((i + 1))
  done <<'ART'
 ██████╗ ████████╗███████╗██████╗ ███╗   ███╗
██╔═══██╗╚══██╔══╝██╔════╝██╔══██╗████╗ ████║
██║   ██║   ██║   █████╗  ██████╔╝██╔████╔██║
██║▄▄ ██║   ██║   ██╔══╝  ██╔══██╗██║╚██╔╝██║
╚██████╔╝   ██║   ███████╗██║  ██║██║ ╚═╝ ██║
 ╚══▀▀═╝    ╚═╝   ╚══════╝╚═╝  ╚═╝╚═╝     ╚═╝
ART
  printf 'One calm workspace for every coding agent.\n\n'
}

# Whether the app itself is open, from any of these executables. Agents run the
# same one as a helper (commands.go), and theirs stay for as long as the agent
# does, after Qterm has quit or been deleted. Replacing the app leaves those be.
# ps, not pgrep: pgrep leaves out its own ancestors, and this may be running in
# one of the app's own terminals. -ww, or ps cuts lines to the window's width.
running() {
  local line exe ps_out
  ps_out="$(ps -axww -o args= 2>/dev/null || ps -e -o args= 2>/dev/null || true)"
  while IFS= read -r line; do
    for exe in "$@"; do
      case "$line" in
        "$exe mcp" | "$exe mcp "* | "$exe mcp-run "* | "$exe attach") ;;
        "$exe" | "$exe "*) return 0 ;;
      esac
    done
  done <<< "$ps_out"
  return 1
}

# ── macOS ────────────────────────────────────────────────────────────────────

# /bin/test, not bash's own: bash goes by the groups it started with. macOS also
# remembers who is in which group, and goes on refusing for a minute or more
# after admin rights are turned on, unless it is told to forget.
mac_writable() {
  dsmemberutil flushcache 2>/dev/null || true
  /bin/test -w "$1"
}

# Everyone's copy goes in the same place. Adding an app there takes admin
# rights, so without them it goes in the user's own folder.
# QTERM_INSTALL_DIR is for trying this out.
mac_folder() {
  if [[ -n "${QTERM_INSTALL_DIR:-}" ]]; then
    echo "$QTERM_INSTALL_DIR"
  elif [[ -d "/Applications/$MAC_NAME/Contents" ]] || mac_writable /Applications; then
    echo /Applications
  else
    echo "$HOME/Applications"
  fi
}

# Replaces what is inside the bundle, not the bundle itself: that needs no
# write access to /Applications (the in-app updater does the same).
place_macos() {
  local from="$1" app="$2" old="$2/.qterm-previous"
  mkdir -p "$app" || return 1
  if [[ -d "$app/Contents" ]]; then
    rm -rf "$old" && mv "$app/Contents" "$old" || return 1
  fi
  if ditto "$from" "$app"; then
    rm -rf "$old"
    return 0
  fi
  rm -rf "$app/Contents"
  if [[ -d "$old" ]]; then
    mv "$old" "$app/Contents"
  else
    rmdir "$app" 2>/dev/null || true
  fi
  return 1
}

install_macos() {
  [[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" == 1 ]] || fail "Qterm on macOS needs an Apple silicon Mac."

  local asset="Qterm-macos-arm64.dmg"
  local dir app own="$HOME/Applications/$MAC_NAME"
  dir="$(mac_folder)"
  app="$dir/$MAC_NAME"

  if running "$app/Contents/MacOS/$EXECUTABLE" "$own/Contents/MacOS/$EXECUTABLE"; then
    fail "Qterm is open. Quit it, then run this from Terminal."
  fi
  # Installed from another account: only an admin can take that copy away.
  if [[ -d "$app/Contents" && ! ( -w "$app" && -w "$app/Contents" ) ]]; then
    fail "Another account installed $app. Move it to the Trash as an admin, then run this again."
  fi

  WORK="$(mktemp -d)"
  trap cleanup EXIT

  [[ ! -t 1 ]] || banner
  download "$asset" || fail "Couldn't download Qterm. Check your network, then run this again."
  verify_sha256 "$asset" || fail "The download is damaged. Run this again."

  mkdir "$WORK/mnt"
  hdiutil attach "$WORK/$asset" -nobrowse -readonly -noverify -quiet \
    -mountpoint "$WORK/mnt" </dev/null || fail "Couldn't open the download. Run this again."
  local new="$WORK/mnt/$MAC_NAME" plist="Contents/Info.plist"
  [[ "$(plutil -extract CFBundleIdentifier raw -o - "$new/$plist" 2>/dev/null)" == "$BUNDLE_ID" ]] \
    || fail "The download doesn't hold Qterm."

  echo "Installing in $dir"
  place_macos "$new" "$app" || fail "Couldn't replace $app. Move it to the Trash, then run this again."
  # From an earlier copy that came through a browser.
  xattr -dr com.apple.quarantine "$app" 2>/dev/null || true

  # An earlier copy from before there were admin rights: two would drift apart.
  if [[ "$dir" == /Applications && -d "$own" ]]; then
    rm -rf "$own" || echo "Couldn't remove the older copy at $own." >&2
  fi

  # Before the wait below, so a window closed there leaves nothing mounted.
  cleanup
  trap - EXIT

  local version tty
  version="$(plutil -extract CFBundleShortVersionString raw -o - "$app/$plist")"
  # Keys come from the terminal itself: stdin is this script when it is piped
  # to bash.
  if [[ -t 1 && -z "${QTERM_NO_OPEN:-}" ]] && tty="$(stty -g </dev/tty 2>/dev/null)"; then
    printf '\nQterm %s is ready. Press any key to open it. ' "$version"
    # A Ctrl-C here would leave the terminal not showing what is typed.
    trap "stty '$tty' </dev/tty; echo" EXIT
    read -rsn 1 </dev/tty || true
  else
    echo "Qterm $version is ready."
  fi
  [[ -n "${QTERM_INSTALL_DIR:-}" || -n "${QTERM_NO_OPEN:-}" ]] || open "$app"
}

# ── Linux ────────────────────────────────────────────────────────────────────

linux_folder() {
  if [[ -n "${QTERM_INSTALL_DIR:-}" ]]; then
    echo "$QTERM_INSTALL_DIR"
  else
    echo "${XDG_DATA_HOME:-$HOME/.local/share}/qterm"
  fi
}

place_linux() {
  local src="$1" dst="$2" old="$2/.qterm-previous"
  mkdir -p "$dst" || return 1
  rm -rf "$old"
  mkdir -p "$old" || return 1

  local entry moved=0
  for entry in "$dst"/*; do
    [[ -e "$entry" ]] || continue
    mv "$entry" "$old/" || {
      for entry in "$old"/*; do
        [[ -e "$entry" ]] || continue
        mv "$entry" "$dst/" 2>/dev/null || true
      done
      rm -rf "$old"
      return 1
    }
    moved=1
  done

  if cp -a "$src"/. "$dst"/; then
    chmod 755 "$dst/$EXECUTABLE"
    rm -rf "$old"
    return 0
  fi

  for entry in "$dst"/*; do
    [[ -e "$entry" ]] || continue
    rm -rf "$entry"
  done
  if [[ "$moved" == 1 ]]; then
    for entry in "$old"/*; do
      [[ -e "$entry" ]] || continue
      mv "$entry" "$dst/" 2>/dev/null || true
    done
  fi
  rm -rf "$old"
  return 1
}

has_webkit_gtk() {
  if command -v ldconfig >/dev/null 2>&1; then
    ldconfig -p 2>/dev/null | grep -q "libwebkit2gtk-4\.1\.so\.0" && return 0
  fi
  local lib
  for lib in \
    /usr/lib/libwebkit2gtk-4.1.so.0 \
    /usr/lib64/libwebkit2gtk-4.1.so.0 \
    /usr/lib/x86_64-linux-gnu/libwebkit2gtk-4.1.so.0 \
    /usr/lib/aarch64-linux-gnu/libwebkit2gtk-4.1.so.0; do
    [[ -e "$lib" ]] && return 0
  done
  return 1
}

webkit_install_hint() {
  local id="" like=""
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    id="$(. /etc/os-release && echo "${ID:-}")"
    # shellcheck disable=SC1091
    like="$(. /etc/os-release && echo "${ID_LIKE:-}")"
  fi
  case " $id $like " in
    *" ubuntu "*|*" debian "*|*" pop "*|*" linuxmint "*)
      echo "  sudo apt update && sudo apt install -y libwebkit2gtk-4.1-0" ;;
    *" fedora "*|*" rhel "*|*" centos "*|*" rocky "*|*" alma "*)
      echo "  sudo dnf install -y webkit2gtk4.1" ;;
    *" arch "*|*" manjaro "*|*" endeavouros "*)
      echo "  sudo pacman -S --needed webkit2gtk-4.1" ;;
    *" opensuse "*|*" suse "*)
      echo "  sudo zypper install -y libwebkit2gtk-4_1-0" ;;
    *)
      echo "  Install your distro's WebKit2GTK 4.1 package (libwebkit2gtk-4.1.so.0)." ;;
  esac
}

install_linux_desktop_entry() {
  local dir="$1"
  local data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
  local apps_dir="$data_home/applications"
  local icons_dir="$data_home/icons/hicolor/512x512/apps"
  local icon_path="$dir/icon.png"

  mkdir -p "$apps_dir" "$icons_dir" 2>/dev/null || return 0
  if [[ -f "$dir/icon.png" ]]; then
    cp "$dir/icon.png" "$icons_dir/qterm.png" 2>/dev/null || true
    icon_path="$icons_dir/qterm.png"
  fi

  if [[ -f "$dir/qterm.desktop" ]]; then
    sed \
      -e "s|@EXEC@|$dir/$EXECUTABLE|g" \
      -e "s|@ICON@|$icon_path|g" \
      "$dir/qterm.desktop" > "$apps_dir/qterm.desktop" 2>/dev/null || true
  else
    cat > "$apps_dir/qterm.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Qterm
Comment=One workspace for all your coding agents
Exec=$dir/$EXECUTABLE %U
Icon=$icon_path
Terminal=false
Categories=Development;TerminalEmulator;
StartupWMClass=Qterm
MimeType=x-scheme-handler/qterm;
DESKTOP
  fi

  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$apps_dir" >/dev/null 2>&1 || true
  fi
  if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -q "$data_home/icons/hicolor" >/dev/null 2>&1 || true
  fi
}

install_linux() {
  need_cmd tar

  local arch
  case "$(uname -m)" in
    x86_64|amd64) arch=amd64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) fail "Qterm on Linux supports x86_64 and arm64 (got $(uname -m))." ;;
  esac

  local asset="Qterm-linux-${arch}.tar.gz"
  local dir bin_dir bin_link
  dir="$(linux_folder)"
  bin_dir="${XDG_BIN_HOME:-$HOME/.local/bin}"
  bin_link="$bin_dir/$EXECUTABLE"

  if running "$dir/$EXECUTABLE" "$bin_link"; then
    fail "Qterm is open. Quit it, then run this again."
  fi
  if [[ -d "$dir" && ! -w "$dir" ]]; then
    fail "No write permission for $dir. Check ownership, or set QTERM_INSTALL_DIR."
  fi

  WORK="$(mktemp -d)"
  trap cleanup EXIT

  [[ ! -t 1 ]] || banner
  download "$asset" || fail "Couldn't download Qterm. Check your network, then run this again."
  verify_sha256 "$asset" || fail "The download is damaged. Run this again."

  mkdir -p "$WORK/extract"
  tar -xzf "$WORK/$asset" -C "$WORK/extract" || fail "Couldn't unpack the download. Run this again."
  local src="$WORK/extract/qterm"
  [[ -x "$src/$EXECUTABLE" ]] || fail "The download doesn't hold Qterm."

  echo "Installing in $dir"
  place_linux "$src" "$dir" || fail "Couldn't replace $dir. Check permissions, then run this again."

  if [[ -z "${QTERM_INSTALL_DIR:-}" ]]; then
    mkdir -p "$bin_dir"
    ln -sf "$dir/$EXECUTABLE" "$bin_link"
    install_linux_desktop_entry "$dir"
  fi

  cleanup
  trap - EXIT

  local version=""
  if [[ -f "$dir/VERSION" ]]; then
    version="$(tr -d '[:space:]' < "$dir/VERSION")"
  fi

  local missing_webkit=0
  if ! has_webkit_gtk; then
    missing_webkit=1
    echo
    echo "Qterm needs WebKit2GTK 4.1 to open its window. Install it with:"
    webkit_install_hint
  fi

  if [[ -z "${QTERM_INSTALL_DIR:-}" && ":$PATH:" != *":$bin_dir:"* ]]; then
    echo
    echo "Add $bin_dir to your PATH to launch with '$EXECUTABLE':"
    echo "  export PATH=\"$bin_dir:\$PATH\""
  fi

  local has_display=0
  if [[ -n "${DISPLAY:-}" || -n "${WAYLAND_DISPLAY:-}" ]]; then
    has_display=1
  fi

  local tty
  if [[ "$missing_webkit" == 0 && "$has_display" == 1 && -z "${QTERM_INSTALL_DIR:-}" && -z "${QTERM_NO_OPEN:-}" && -t 1 ]] \
    && tty="$(stty -g </dev/tty 2>/dev/null)"; then
    printf '\nQterm %s is ready. Press any key to open it. ' "${version:-}"
    trap "stty '$tty' </dev/tty; echo" EXIT
    read -rsn 1 </dev/tty || true
    echo
    nohup "$dir/$EXECUTABLE" >/dev/null 2>&1 </dev/null &
  else
    echo
    if [[ -n "$version" ]]; then
      echo "Qterm $version is ready."
    else
      echo "Qterm is ready."
    fi
    if [[ -z "${QTERM_INSTALL_DIR:-}" ]]; then
      echo "Launch it from your app menu or run: $bin_link"
    fi
  fi
}

# ── Entry point ──────────────────────────────────────────────────────────────

# All in a function, called on the last line, so a script cut off halfway
# through its download does nothing.
main() {
  need_cmd curl
  case "$(uname -s)" in
    Darwin) install_macos ;;
    Linux)  install_linux ;;
    MINGW*|MSYS*|CYGWIN*)
      if command -v powershell.exe >/dev/null 2>&1; then
        exec powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://qterm.in/install.ps1 | iex"
      fi
      fail "On Windows, run this in PowerShell: irm https://qterm.in/install.ps1 | iex"
      ;;
    *)
      fail "Qterm supports macOS (Apple silicon), Linux (x86_64, arm64), and Windows (x64, arm64). Detected: $(uname -s)."
      ;;
  esac
}

main "$@"
