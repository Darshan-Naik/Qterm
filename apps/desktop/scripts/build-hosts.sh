#!/usr/bin/env bash
# Builds the host: the app with no window, which Qterm puts on the machines the
# user connects that don't have the app. One per kind of machine, compressed,
# into the folder given, with hosts.json listing what each is. They are
# published with the release, and the app carries only the list.
#   scripts/build-hosts.sh <folder> [linux-amd64 linux-arm64 …]
# A dev build takes them from build/bin/hosts (or $QTERM_HOST_DIR): run
# `pnpm build:hosts` from the repo root before adding a machine.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$1"; shift
kinds=("$@")
[[ ${#kinds[@]} -gt 0 ]] || kinds=(linux-amd64 linux-arm64 darwin-arm64 darwin-amd64)
mkdir -p "$out"
sum() { shasum -a 256 "$1" | cut -d' ' -f1; }
entries=()
for kind in "${kinds[@]}"; do
  tmp="$out/.qterm-host-$kind"
  # Linux needs no C at all, so one file runs on any of them. A Mac's own
  # parts do. No build id or path in it: the same source is the same file.
  cgo=0; [[ "$kind" == darwin-* ]] && cgo=1
  GOOS="${kind%-*}" GOARCH="${kind#*-}" CGO_ENABLED="$cgo" \
    go build -tags engine -trimpath -buildvcs=false -ldflags="-s -w -buildid=" -o "$tmp" .
  gzip -9 -n -c "$tmp" > "$out/qterm-host-$kind.gz"
  # `build` is hostlink.BuildOf: what the program calls itself.
  build="$(sum "$tmp")"
  entries+=("\"$kind\":{\"sha256\":\"$(sum "$out/qterm-host-$kind.gz")\",\"build\":\"${build:0:16}\"}")
  rm -f "$tmp"
  echo "$kind $(du -h "$out/qterm-host-$kind.gz" | cut -f1)"
done
(IFS=,; echo "{${entries[*]}}") > "$out/hosts.json"
