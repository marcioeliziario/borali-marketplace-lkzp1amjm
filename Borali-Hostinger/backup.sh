#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
dest=${1:?absolute backup path required}
[[ $dest = /* && ! -e $dest ]]
id=$(docker compose ps -q borali-db)
test -n "$id"
img=$(docker compose images -q borali-web)
test -n "$img"
trap 'docker compose start borali-db >&2' EXIT
docker compose stop borali-db
docker run --network none --rm --volumes-from "$id:ro" --entrypoint tar "$img" -C /pb_data -czf - . >"$dest.partial"
tar tzf "$dest.partial" | grep -x './data.db'
mv "$dest.partial" "$dest"
sha256sum "$dest" >"$dest.sha256"
