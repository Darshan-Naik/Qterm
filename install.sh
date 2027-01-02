#!/bin/bash
# Installs the latest Qterm, or replaces the installed copy with it, and opens
# it:
#
#   curl -fsSL https://qterm.darshannaik.com/install | bash
#
# The release workflow attaches this file to every release. The build has no
# Developer ID signature, so macOS blocks a copy a browser downloaded. Browsers
# mark what they download as quarantined and curl doesn't, so a copy installed
# this way just opens.

set -euo pipefail

SITE=https://github.com/Darshan-Naik/Qterm/releases
BUNDLE_ID=com.darshannaik.qterm
NAME=Qterm.app
EXECUTABLE=q-term
DMG=Qterm-macos-arm64.dmg

fail() {
  echo "$1" >&2
  exit 1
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
  local url tag
  url="$(curl -fsSL -o /dev/null -w '%{url_effective}' "$SITE/latest")" || return 1
  tag="${url##*/}"
  [[ "$tag" == v* ]] || return 1
  curl -fsSL --retry 3 -o "$WORK/SHA256SUMS" "$SITE/download/$tag/SHA256SUMS" || return 1
  echo "Downloading Qterm ${tag#v}"
  if [[ -t 1 ]]; then
    curl -fL --retry 3 --progress-bar -o "$WORK/$DMG" "$SITE/download/$tag/$DMG"
  else
    curl -fsSL --retry 3 -o "$WORK/$DMG" "$SITE/download/$tag/$DMG"
  fi
}

# Replaces what is inside the bundle, not the bundle itself: that needs no
# write access to /Applications (the in-app updater does the same).
place() {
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
    rmdir "$app" 2>/dev/null
  fi
  return 1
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
  printf 'One calm Mac workspace for every coding agent.\n\n'
}

# /bin/test, not bash's own: bash goes by the groups it started with. macOS also
# remembers who is in which group, and goes on refusing for a minute or more
# after admin rights are turned on, unless it is told to forget.
writable() {
  dsmemberutil flushcache 2>/dev/null || true
  /bin/test -w "$1"
}

# Everyone's copy goes in the same place. Adding an app there takes admin
# rights, so without them it goes in the user's own folder.
# QTERM_INSTALL_DIR is for trying this out.
folder() {
  if [[ -n "${QTERM_INSTALL_DIR:-}" ]]; then
    echo "$QTERM_INSTALL_DIR"
  elif [[ -d "/Applications/$NAME/Contents" ]] || writable /Applications; then
    echo /Applications
  else
    echo "$HOME/Applications"
  fi
}

# Whether the app itself is open, from any of these executables. Agents run the
# same one as a helper (commands.go), and theirs stay for as long as the agent
# does, after Qterm has quit or been deleted. Replacing the app leaves those be.
# ps, not pgrep: pgrep leaves out its own ancestors, and this may be running in
# one of the app's own terminals. -ww, or ps cuts lines to the window's width.
running() {
  local line exe
  while IFS= read -r line; do
    for exe in "$@"; do
      case "$line" in
        "$exe mcp" | "$exe mcp "* | "$exe mcp-run "* | "$exe attach") ;;
        "$exe" | "$exe "*) return 0 ;;
      esac
    done
  done < <(ps -axww -o args=)
  return 1
}

# All in a function, called on the last line, so a script cut off halfway
# through its download does nothing.
main() {
  [[ "$(uname -s)" == Darwin ]] || fail "Qterm is a Mac app."
  [[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" == 1 ]] || fail "Qterm needs an Apple silicon Mac."

  local dir app own="$HOME/Applications/$NAME"
  dir="$(folder)"
  app="$dir/$NAME"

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
  download || fail "Couldn't download Qterm. Check your network, then run this again."
  (cd "$WORK" && grep " \*\{0,1\}$DMG\$" SHA256SUMS | shasum -a 256 -c - >/dev/null 2>&1) \
    || fail "The download is damaged. Run this again."

  mkdir "$WORK/mnt"
  hdiutil attach "$WORK/$DMG" -nobrowse -readonly -noverify -quiet \
    -mountpoint "$WORK/mnt" </dev/null || fail "Couldn't open the download. Run this again."
  local new="$WORK/mnt/$NAME" plist="Contents/Info.plist"
  [[ "$(plutil -extract CFBundleIdentifier raw -o - "$new/$plist" 2>/dev/null)" == "$BUNDLE_ID" ]] \
    || fail "The download doesn't hold Qterm."

  echo "Installing in $dir"
  place "$new" "$app" || fail "Couldn't replace $app. Move it to the Trash, then run this again."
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
  if [[ -t 1 ]] && tty="$(stty -g </dev/tty 2>/dev/null)"; then
    printf '\nQterm %s is ready. Press any key to open it. ' "$version"
    # A Ctrl-C here would leave the terminal not showing what is typed.
    trap "stty '$tty' </dev/tty; echo" EXIT
    read -rsn 1 </dev/tty || true
  else
    echo "Qterm $version is ready."
  fi
  [[ -n "${QTERM_INSTALL_DIR:-}" ]] || open "$app"
}

main "$@"
