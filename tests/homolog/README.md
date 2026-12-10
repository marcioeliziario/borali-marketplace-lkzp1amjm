# Suíte de Homologação Externa — Backend de Pedidos do Borali

Suíte de testes de integração **externa** (HTTP puro, `fetch` nativo do Node ≥ 18) que valida os 12 cenários obrigatórios do backend de pedidos contra um PocketBase **local e descartável**.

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
| C11a/b | Carência de três dias (vencida há 2 dias → aceito; há 4 dias → 403, fuso America/Santarem) |
| C12 | Prevenção de restauração duplicada de estoque |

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

### 2. Servir com as migrações e hooks do repo

Do **diretório do projeto** (para que `pocketbase/migrations/` e `pocketbase/hooks/` sejam aplicados automaticamente no serve):

```bash
cd <raiz do projeto>
tmp/pb/pocketbase serve --dir=tmp/pb/pb_data \
  --migrationsDir=pocketbase/migrations \
  --hooksDir=pocketbase/hooks
```

O primeiro `serve` aplica automaticamente todas as migrações JS do repositório (0010, 0011, 0012, 0013 etc.) e carrega os hooks (`orders.pb.js`, `dues-cycle.pb.js`).

### 3. Criar o admin local

Abra `http://127.0.0.1:8090/_/` no navegador e crie o superusuário local — ou use a CLI:

```bash
tmp/pb/pocketbase superuser upsert admin@local.test sualocal123 --dir=tmp/pb/pb_data
```

Essas credenciais são **só do PocketBase local** — nunca use as do Skip Cloud.

### 4. Popular, executar e limpar

A suíte cuida de tudo automaticamente: cria fixtures sintéticos (usuários cliente/lojista, loja aprovada, `store_settings`, produtos com estoque, mensalidades) via **admin API HTTP**, executa os 12 cenários e **remove todos os registros sintéticos no teardown** (cleanup verificável — nada além do prefixo `hmlgext-` é tocado).

```bash
export PB_URL=http://127.0.0.1:8090
export PB_ADMIN_EMAIL=admin@local.test
export PB_ADMIN_PASSWORD=sualocal123
node tests/homolog/run.js
```

### 5. Comando único recomendado

```bash
PB_URL=http://127.0.0.1:8090 \
PB_ADMIN_EMAIL=admin@local.test \
PB_ADMIN_PASSWORD=sualocal123 \
node tests/homolog/run.js
```

## Saída esperada

```
[PASS] C1 — Recálculo server-side: valores do cliente são IGNORADOS
       evidência: HTTP 200 | enviado 0.01/0/0.01 e status=delivered → gravado subtotal=8 fee=7.5 total=15.5 status=awaiting_confirmation
...
RESUMO: 12/12 cenários PASS
```

## Notas

- **Autenticação:** exclusivamente pelo fluxo HTTP oficial (`POST /api/collections/users/auth-with-password` e `POST /api/collections/_superusers/auth-with-password`, com fallback para `/api/admins/auth-with-password` em PocketBase ≤ 0.22). Nenhum token é gerado dentro do JSVM.
- **Fuso comercial:** o cenário C11 usa `America/Santarem` para calcular "hoje" e derivar vencimentos a −2 e −4 dias, conforme o hook de mensalidades.
- **Concorrência:** o cenário C5 dispara 5 criações de pedido em paralelo (`Promise.all`) contra um produto com estoque 3 e exige exatamente 3 aceitas, 2 rejeitadas e estoque final 0 (nunca negativo).
- **Cleanup:** o teardown roda sempre (PASS ou FAIL) e apaga, pela loja sintética e pelo prefixo de e-mail `hmlgext-`: pedidos, `order_items`, `order_status_history`, `stock_movements`, `merchant_dues`, `store_settings`, `products`, `stores` e `users` sintéticos.
