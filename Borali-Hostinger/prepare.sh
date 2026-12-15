#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C .. archive HEAD -- src public index.html package.json pnpm-lock.yaml pnpm-workspace.yaml 'tsconfig*' 'vite*' tailwind.config.ts postcss.config.js pocketbase/migrations pocketbase/hooks | tar -xC "$tmp"
(
 cd "$tmp"
 sed -i '/^import CheckoutPage /d;s|<CheckoutPage />|<Navigate to="/" replace />|' src/App.tsx
 ! grep -q CheckoutPage src/App.tsx || exit 1
 test "$(pnpm -v)" = 11.25.0
 pnpm install --frozen-lockfile
 VITE_POCKETBASE_URL=https://borali-hom.mjdigital.cloud pnpm build
 grep -rqF https://borali-hom.mjdigital.cloud dist/assets
 curl --retry 3 -fsSL https://github.com/pocketbase/pocketbase/releases/download/v0.36.0/pocketbase_0.36.0_linux_amd64.zip -o pb.zip
 echo '8a49425c867c62b9327c2f132a4229aba22fbd2f380578ae860264aaea1307de  pb.zip' | sha256sum -c
 mkdir -p stage
 unzip -q pb.zip pocketbase -d stage
 mv dist pocketbase/migrations stage/
 mkdir stage/hooks
 cp pocketbase/hooks/{stores,products,orders}.pb.js stage/hooks/
 cp pocketbase/migrations/9002_hom_fixtures.js stage/migrations/
)
rm -rf .stage
mv "$tmp/stage" .stage
