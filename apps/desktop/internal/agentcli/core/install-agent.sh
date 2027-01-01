#!/bin/sh
# Installs an agent, and first what its installer needs, if the user agrees.
#   install-agent.sh <agent> <npm|curl|pipx|brew> <install command>
agent="$1"; tool="$2"; install="$3"
local="$HOME/.local"
PATH="$local/bin:$PATH"; export PATH

say() { printf '\033[33m%s\033[0m\n' "$1"; }
has() { command -v "$1" >/dev/null 2>&1; }
ask() {
  say "$1"
  printf 'Install it now? [Y/n] '
  read -r answer || exit 127
  case "$answer" in [nN]*) exit 127 ;; esac
}

# With the system's package manager, as root.
system_install() {
  root=""
  if [ "$(id -u)" != 0 ]; then
    if ! has sudo; then
      say "Installing $1 needs an administrator of this computer. Ask for $1, then try again."
      exit 1
    fi
    root="sudo"
  fi
  if has apt-get; then $root apt-get update && $root apt-get install -y "$1"
  elif has dnf; then $root dnf install -y "$1"
  elif has yum; then $root yum install -y "$1"
  elif has apk; then $root apk add "$1"
  elif has zypper; then $root zypper install -y "$1"
  elif has pacman; then $root pacman -S --noconfirm "$1"
  else say "Install $1 on this computer, then try again."; exit 1
  fi || exit 1
}

need_curl() {
  has curl && return
  ask "$agent needs curl, which isn't on this computer."
  system_install curl
}

# Node from nodejs.org, checked against its list, in the user's own folder.
node_line="latest-v24.x"
node_home="$local/share/qterm-node"
install_node() {
  case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) os="" ;; esac
  case "$(uname -m)" in x86_64 | amd64) cpu=x64 ;; aarch64 | arm64) cpu=arm64 ;; *) cpu="" ;; esac
  if [ -z "$os" ] || [ -z "$cpu" ] || ls /lib/ld-musl-* >/dev/null 2>&1; then
    say "Node.js has no download for this kind of computer. Install it with your package manager, then try again."
    exit 1
  fi
  from="https://nodejs.org/dist/$node_line"
  dir="$(mktemp -d)" || exit 1
  trap 'rm -rf "$dir"' EXIT
  curl -fsSL "$from/SHASUMS256.txt" -o "$dir/sums" || { say "Couldn't reach nodejs.org."; exit 1; }
  line="$(grep -E "  node-v[0-9.]+-$os-$cpu\.tar\.gz\$" "$dir/sums")"
  file="${line##* }"; want="${line%% *}"
  [ -n "$file" ] || { say "nodejs.org has no download for this computer."; exit 1; }
  echo "Downloading ${file%.tar.gz}"
  curl -f#SL "$from/$file" -o "$dir/node.tar.gz" || { say "The download was cut short."; exit 1; }
  if has sha256sum; then got="$(sha256sum "$dir/node.tar.gz")"; else got="$(shasum -a 256 "$dir/node.tar.gz")"; fi
  if [ "${got%% *}" != "$want" ]; then
    say "What was downloaded isn't what nodejs.org lists, so it wasn't used."
    exit 1
  fi
  mkdir -p "$local/share" "$local/bin" && tar -xzf "$dir/node.tar.gz" -C "$dir" || exit 1
  # A folder of our own. What the user keeps in theirs is never replaced.
  rm -rf "$node_home"
  mv "$dir/${file%.tar.gz}" "$node_home" || exit 1
  for bin in node npm npx; do
    if [ ! -e "$local/bin/$bin" ]; then ln -sf "$node_home/bin/$bin" "$local/bin/$bin"; fi
  done
  node --version >/dev/null 2>&1 || { say "Node.js doesn't run on this computer. Its system may be too old for it."; exit 1; }
}

# Whether npm may write where it puts global packages.
npm_writes() {
  prefix="$(npm prefix -g 2>/dev/null)" || return 1
  [ "$prefix" != "$node_home" ] || return 1
  for dir in "$prefix/lib/node_modules" "$prefix/lib" "$prefix"; do
    if [ -d "$dir" ]; then [ -w "$dir" ]; return; fi
  done
  return 1
}

case "$tool" in
  curl) need_curl ;;
  npm)
    if ! has npm; then
      need_curl
      ask "$agent needs Node.js, which isn't on this computer. It goes in your own folder ($local)."
      install_node
    fi
    # In the user's own folder too, rather than asking for root.
    npm_writes || install="$install --prefix \"$local\""
    ;;
  pipx)
    if ! has pipx; then
      ask "$agent needs pipx, which isn't on this computer."
      system_install pipx
    fi
    ;;
  brew)
    if ! has brew; then
      say "$agent installs with Homebrew, which isn't on this computer. Get it at https://brew.sh, then try again."
      exit 1
    fi
    ;;
esac
eval "$install" || { code=$?; say "$agent wasn't installed."; exit "$code"; }
say "$agent is installed."
