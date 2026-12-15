#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
docker compose exec -T borali-web nginx -t
docker compose exec -T borali-web sh -eu <<'CHECK'
probe() {
 code=$(curl --noproxy '*' -sS -X "$1" -o /dev/null -w '%{http_code}' "http://127.0.0.1$2")
 echo "$1 $2 $code"
 test "$code" = "$3"
}
probe GET /obidos 200
probe GET /api/health 200
probe GET /api/collections/cities/records 200
curl --noproxy "*" -fsS http://127.0.0.1/api/collections/cities/records | grep -q "Borali Teste"
probe GET /_/ 403
probe POST /backend/v1/borali/orders 403
probe POST /api/collections/orders/records 403
probe POST /api/batch 403
CHECK
