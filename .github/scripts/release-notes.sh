#!/usr/bin/env bash
# Build GitHub Release notes from the PRs merged since the prior tag, or from
# the commits when they were pushed straight to main.
# Usage: release-notes.sh <tag> <version> [target_commitish]
# Writes markdown to stdout. Requires gh + network (GITHUB_TOKEN / GH_TOKEN).
set -euo pipefail

TAG="${1:-}"
VERSION="${2:-}"
TARGET="${3:-${GITHUB_SHA:-}}"
if [[ -z "$TAG" || -z "$VERSION" ]]; then
  echo "usage: $0 <tag> <version> [target_commitish]" >&2
  exit 2
fi

REPO="${GITHUB_REPOSITORY:-}"
if [[ -z "$REPO" ]]; then
  REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)"
fi
if [[ -z "$REPO" ]]; then
  echo "GITHUB_REPOSITORY is unset and gh could not resolve the repo" >&2
  exit 1
fi

# Newest published release that is not this tag (gh lists newest first).
PREV_TAG="$(
  gh release list \
    --repo "$REPO" \
    --exclude-drafts \
    --exclude-pre-releases \
    --limit 50 \
    --json tagName \
    -q '.[].tagName' \
    | grep -vxF "$TAG" \
    | head -n 1 \
    || true
)"

ARGS=(-f "tag_name=${TAG}")
if [[ -n "$TARGET" ]]; then
  ARGS+=(-f "target_commitish=${TARGET}")
fi
if [[ -n "$PREV_TAG" ]]; then
  ARGS+=(-f "previous_tag_name=${PREV_TAG}")
fi

CHANGELOG="$(gh api "repos/${REPO}/releases/generate-notes" "${ARGS[@]}" --jq .body)"
CHANGELOG="${CHANGELOG#"${CHANGELOG%%[![:space:]]*}"}"
CHANGELOG="${CHANGELOG%"${CHANGELOG##*[![:space:]]}"}"

# One group of commits, by type, as "- **Scope**: what changed". What users
# never see is left out: the site, docs, tests, chores and refactors. So is
# what the prior release already had under another hash.
commits_of() {
  local title="$1" type="$2" lines
  lines="$(
    git log --no-merges --reverse --cherry-pick --right-only --format=%s "${PREV_TAG}...${TARGET:-HEAD}" \
      | sed -nE \
        -e '/^[a-z]+\((web|site|ci|release)\)/d' \
        -e "s/^${type}\(([^)]+)\)!?: (.+)\$/- **\1**: \2/p" \
        -e "s/^${type}!?: (.+)\$/- \1/p" \
      | awk '
          match($0, /^- \*\*[^*]+\*\*/) {
            scope = substr($0, 5, RLENGTH - 6); gsub(/-/, " ", scope)
            print "- **" toupper(substr(scope, 1, 1)) substr(scope, 2) "**" substr($0, RLENGTH + 1); next
          }
          { print substr($0, 1, 2) toupper(substr($0, 3, 1)) substr($0, 4) }'
  )"
  [[ -z "$lines" ]] || printf '## %s\n\n%s\n\n' "$title" "$lines"
}

# GitHub only lists pull requests, so without any its notes are just a link.
if [[ -n "$PREV_TAG" ]] && ! grep -q '^\* ' <<<"$CHANGELOG" \
  && git rev-parse -q --verify "${PREV_TAG}^{commit}" >/dev/null; then
  CHANGELOG="$(commits_of New feat; commits_of Faster perf; commits_of Fixed fix; printf '%s' "$CHANGELOG")"
fi

if [[ -z "$CHANGELOG" ]]; then
  printf 'No changes recorded for %s.\n' "$TAG"
  exit 0
fi
printf '%s\n' "$CHANGELOG"
