# Suíte de Homologação Externa — Backend de Pedidos do Borali

Suíte de testes de integração **externa** (HTTP puro, `fetch` nativo do Node ≥ 18) que valida 17 verificações nos cenários C1–C15 do backend de pedidos contra um PocketBase **local e descartável**.

> **Importante:** o PocketBase local é descartável e **NÃO tem acesso aos dados de produção**. Nunca aponte `PB_URL` para o Skip Cloud ou qualquer instância real.

## Cenários cobertos

| # | Cenário |
|---|---------|
| C1 | Recálculo de preços e taxas no servidor (valores do cliente ignorados) |
| C2 | Bloqueio por inadimplência (mensalidade `bloqueada` → 403) |
| C3 | Idempotência (mesma `idempotency_key` → mesmo pedido, `idempotent_replay`) |
| C4 | Baixa transacional de estoque + `stock_movements` |
| C5 | Concorrência e prevenção de estoque negativo (pedidos paralelos) |
| C6 | Transições de status e persistência (`order_status_history`) |
| C7 | Isolamento entre clientes e lojistas |
| C8 | Restauração de estoque em cancelamentos |
| C9 | Bloqueio de acesso direto indevido (API da coleção, PATCH de cliente, rota anônima) |
| C10 | Reativação comercial após pagamento da mensalidade |
| C11a/b/c | Carência de três dias (vencida há 2 dias → aceito; há 4 dias → 403; isenta vencida → aceita, fuso America/Santarem) |
| C12 | Prevenção de restauração duplicada de estoque |
| C13 | Rollback integral quando um item falha |
| C14 | Cancelamento concorrente: uma restauração e uma transição |
| C15 | Ajuste manual concorrente sem perda de estoque |

Cada cenário imprime `PASS` ou `FAIL` individual com **evidência** (status HTTP, valores esperados vs recebidos) e a suíte termina com exit code `0` (tudo PASS) ou `1` (algum FAIL).

## Procedimento exato (máquina local)

### 1. Baixar o PocketBase (binário descartável)

As migrações/hooks do repo usam a API do JSVM estilo **v0.36** (`routerAdd`, `onRecordUpdateRequest`, `$app.findRecordsByFilter` com **null** como params ou objeto de params, `e.next()` obrigatório no update hook). Baixe o PocketBase mais recente compatível (v0.36+):

```bash
mkdir -p tmp/pb && cd tmp/pb
curl -LO https://github.com/pocketbase/pocketbase/releases/download/v0.36.0/pocketbase_0.36.0_linux_amd64.zip
unzip pocketbase_0.36.0_linux_amd64.zip
```

(No macOS troque para `darwin_amd64` / `darwin_arm64`; no Windows, `windows_amd64.zip`.) Consulte https://github.com/pocketbase/pocketbase/releases para a versão mais recente.

### 2. Preparar as migrações e um banco descartável

A preparação copia as migrações para um diretório temporário. As migrações 0004, 0005 e 0006 preservam seus números, mas são fronteiras no-op: os dados piloto ficam no seed opt-in e nenhuma migração histórica do repositório é reescrita.

```bash
PB_DATA=$(mktemp -d)
PB_MIGRATIONS=$(node tests/homolog/prepare-migrations.js)
export PB_URL=http://127.0.0.1:8090
export PB_ADMIN_EMAIL=admin@local.test
export PB_ADMIN_PASSWORD="$(openssl rand -hex 16)"

tmp/pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" \
  --dir="$PB_DATA" --migrationsDir="$PB_MIGRATIONS"
tmp/pb/pocketbase serve --http=127.0.0.1:8090 --dir="$PB_DATA" \
  --migrationsDir="$PB_MIGRATIONS" --hooksDir=pocketbase/hooks
```

Execute o comando `serve` em segundo plano ou mantenha os mesmos valores de ambiente em outro terminal. Ao terminar, encerre o servidor e descarte os diretórios temporários.

### 4. Popular, executar e limpar

A suíte cuida de tudo automaticamente: cria fixtures sintéticos (usuários cliente/lojista, loja aprovada, `store_settings`, produtos com estoque, mensalidades) via **admin API HTTP**, executa as 17 verificações e **remove todos os registros sintéticos no teardown** (cleanup verificável — nada além do prefixo `hmlgext-` é tocado).

```bash
node tests/homolog/run.js
```

### 5. Navegação e PWA

```bash
VITE_POCKETBASE_URL="$PB_URL" pnpm build
pnpm preview --host 127.0.0.1 --port 14174 --strictPort
```

Com o preview em execução e as mesmas variáveis de ambiente do PocketBase, rode `node tests/browser/run.js`. Defina `CHROMIUM_PATH` se o Chromium estiver fora de `/usr/bin/chromium`. Rode `node tests/pwa/run.js` para testar os eventos do service worker isoladamente.

Para a matriz de permissões e as ferramentas administrativas da v0.0.87, rode `node tests/browser/admin.js` com o mesmo preview, PocketBase e variáveis. Use uma instância descartável e execute as suítes de browser uma por vez.

## Saída esperada

```
[PASS] C1 — Recálculo server-side: valores do cliente são IGNORADOS
       evidência: HTTP 200 | enviado 0.01/0/0.01 e status=delivered → gravado subtotal=8 fee=7.5 total=15.5 status=awaiting_confirmation
...
RESUMO: 17/17 cenários PASS
```

## Notas

- **Autenticação:** exclusivamente pelo fluxo HTTP oficial (`POST /api/collections/users/auth-with-password` e `POST /api/collections/_superusers/auth-with-password`, com fallback para `/api/admins/auth-with-password` em PocketBase ≤ 0.22). Nenhum token é gerado dentro do JSVM.
- **Fuso comercial:** o cenário C11 usa `America/Santarem` para calcular "hoje" e derivar vencimentos a −2 e −4 dias, conforme o hook de mensalidades.
- **Concorrência:** o cenário C5 dispara 5 criações de pedido em paralelo (`Promise.all`) contra um produto com estoque 3 e exige exatamente 3 aceitas, 2 rejeitadas e estoque final 0 (nunca negativo).
- **Cleanup:** o teardown roda sempre (PASS ou FAIL) e apaga, pela loja sintética e pelo prefixo de e-mail `hmlgext-`: pedidos, `order_items`, `order_status_history`, `stock_movements`, `merchant_dues`, `store_settings`, `products`, `stores` e `users` sintéticos.
