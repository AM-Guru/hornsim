#!/usr/bin/env bash

set -Eeuo pipefail

readonly PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly DEPLOY_HOST="${1:-${HORNSIM_DEPLOY_HOST:-homeassistant}}"
readonly DEPLOY_TARGET="${2:-${HORNSIM_DEPLOY_TARGET:-/root/share/hornsim}}"

if [[ ! "$DEPLOY_HOST" =~ ^[A-Za-z0-9._@-]+$ ]]; then
  printf 'Invalid deployment host: %s\n' "$DEPLOY_HOST" >&2
  exit 2
fi

if [[ ! "$DEPLOY_TARGET" =~ ^/[A-Za-z0-9._/-]+$ || "$DEPLOY_TARGET" == "/" ]]; then
  printf 'Invalid deployment target: %s\n' "$DEPLOY_TARGET" >&2
  exit 2
fi

tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/hornsim-deploy.XXXXXX")"
archive="$tmp_dir/hornsim.tar.gz"
remote_archive="/tmp/hornsim-deploy-$$.tar.gz"

cleanup() {
  rm -rf -- "$tmp_dir"
}

trap cleanup EXIT
trap 'exit 130' HUP INT TERM

printf 'Building HornSim...\n'
cd "$PROJECT_ROOT"
npm run build

if [[ ! -f dist/index.html ]]; then
  printf 'Build did not produce dist/index.html.\n' >&2
  exit 1
fi

printf 'Packaging production build...\n'
COPYFILE_DISABLE=1 tar --exclude='.DS_Store' -C dist -czf "$archive" .

printf 'Uploading to %s...\n' "$DEPLOY_HOST"
scp -q "$archive" "$DEPLOY_HOST:$remote_archive"

printf 'Activating %s on %s...\n' "$DEPLOY_TARGET" "$DEPLOY_HOST"
ssh "$DEPLOY_HOST" sh -s -- "$DEPLOY_TARGET" "$remote_archive" <<'REMOTE_SCRIPT'
set -eu

target="$1"
archive="$2"
parent="$(dirname "$target")"
name="$(basename "$target")"
staging="$parent/.$name.deploy.$$"
backup="$parent/.$name.backup.$$"
had_backup=0
committed=0

cleanup() {
  status="$?"
  trap - EXIT HUP INT TERM
  rm -f "$archive"

  if [ "$committed" -eq 0 ]; then
    rm -rf "$staging"
    if [ "$had_backup" -eq 1 ] && [ ! -e "$target" ] && [ -e "$backup" ]; then
      mv "$backup" "$target" || true
    fi
  else
    rm -rf "$backup"
  fi

  exit "$status"
}

trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir -p "$parent"
rm -rf "$staging" "$backup"
mkdir "$staging"
tar -xzf "$archive" -C "$staging"
test -f "$staging/index.html"

if [ -e "$target" ]; then
  mv "$target" "$backup"
  had_backup=1
fi

mv "$staging" "$target"
committed=1
REMOTE_SCRIPT

printf 'HornSim deployed successfully to %s:%s\n' "$DEPLOY_HOST" "$DEPLOY_TARGET"
