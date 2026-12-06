#!/usr/bin/env bash
# Shared by the owner installer and its unprivileged regression test.
track_b_install_app_parents() {
  local release=$1 directory
  shift
  for directory in backend frontend; do
    test -d "$release/$directory" && test ! -L "$release/$directory" || return 1
  done
  "$@" -d -m 0750 -- "$release/backend" "$release/frontend"
}

track_b_write_release_archive() {
  local build=$1 archive
  archive=$(/usr/bin/realpath -m -- "$2") || return 1
  test -f "$build/REVISION" || return 1
  (
    set -euo pipefail
    # Emit explicit directories before files so extraction never invents these
    # parents using the owner's private umask. Only these two entries change mode.
    local temporary
    temporary=$(/usr/bin/mktemp "$archive.XXXXXXXX")
    trap '/usr/bin/rm -f -- "$temporary"' EXIT
    cd "$build"
    /usr/bin/tar --create --file "$temporary" --no-recursion --mode=0750 backend frontend
    /usr/bin/tar --append --file "$temporary" REVISION backend/package.json backend/dist backend/node_modules frontend/dist deploy/track-b docs/track-b/provider-persistence-proposal.sql
    /usr/bin/gzip -c "$temporary" > "$archive"
  )
}
