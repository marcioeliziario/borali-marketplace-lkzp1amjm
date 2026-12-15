#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
src=${1:?absolute backup path required}
[[ $src = /* ]]
sha256sum -c "$src.sha256"
project=borali-restore-$(openssl rand -hex 6)
vol=${project}_data
db=$(docker compose images -q borali-db)
web=$(docker compose images -q borali-web)
docker volume create "$vol"
trap 'docker rm -f "$project" >/dev/null 2>&1 || true; docker volume rm "$vol"' EXIT
docker run --network none --rm -i -v "$vol:/pb_data" --entrypoint sh "$web" -ec 'cd /pb_data; test -z "$(ls -A)"; tar xzf -; test -s data.db' <"$src"
docker run --network none -d --name "$project" -v "$vol:/pb_data" "$db"
docker run --rm --network "container:$project" --entrypoint curl "$web" --noproxy '*' --retry 8 --retry-connrefused -fsS http://127.0.0.1:8090/api/collections/cities/records | grep -q 'Borali Teste'
echo 'Restore OK'
