# Relatório de homologação externa — Borali Marketplace v0.0.54

## Escopo e segurança

- Repositório: `marcioeliziario/borali-marketplace-lkzp1amjm`
- Commit de referência confirmado: `83b87f525f2eb7d28e53f674f3cd3b18cfcae326` (`v0.0.54`)
- Branch de correção: `homolog/borali-v0.0.54-fixes`
- HEAD homologado: `9816401` (`fix atomic manual stock adjustments`)
- PocketBase: `v0.36.0`, instância local descartável, diretório de dados temporário
- Suíte: `tests/homolog/README.md` e `tests/homolog/`
- Nenhum banco de produção, preview remoto, cobrança, publicação ou interface comercial foi acessado.
- Todos os dados foram sintéticos, com prefixo `hmlgext-`; o teardown confirmou a remoção dos fixtures.

## Execução reproduzível

A rodada final foi executada em uma instância nova:

```bash
PB_URL=http://127.0.0.1:8095 \
PB_ADMIN_EMAIL=admin@local.test \
PB_ADMIN_PASSWORD=<senha-local> \
node tests/homolog/run.js
```

O servidor foi iniciado com as migrações e hooks do repositório:

```bash
tmp/pb/pocketbase serve --http=127.0.0.1:8095 \
  --dir=/tmp/borali-homolog-final2-20261210/data \
  --migrationsDir=pocketbase/migrations \
  --hooksDir=pocketbase/hooks
```

Resultado final: **13/13 PASS, exit code 0**. O README chama os casos de 12 cenários porque C11 é apresentado como um cenário, mas a suíte registra C11a e C11b separadamente; por isso o total observado é 13 asserções.

## Cenários individualizados

| Cenário | Resultado real | Evidência da rodada final |
|---|---|---|
| C1 — recálculo server-side | **PASS** | HTTP 200; entrada fraudulenta `0.01/0/0.01`, `status=delivered`; gravado `subtotal=8`, `fee=7.5`, `total=15.5`, `status=awaiting_confirmation`, nome do perfil preservado. |
| C2 — inadimplência bloqueada | **PASS** | HTTP 403 com mensagem de bloqueio; 0 pedidos gravados com a chave. |
| C3 — idempotência | **PASS** | Segunda chamada HTTP 200 devolveu o mesmo `id` e `idempotent_replay=true`. |
| C4 — baixa transacional | **PASS** | HTTP 200; estoque B `5→4`; movimentação final `delta=-1`, motivo `Pedido (baixa automática)`. |
| C5 — concorrência e estoque negativo | **PASS** | 5 chamadas paralelas, respostas `200,400,400,200,200`; 3 aceitas, 2 rejeitadas; estoque C `3→0`, sem valor negativo. |
| C6 — máquina de estados | **PASS** | `confirmed=200`, `preparing=200`, `cancelled=200`; transição inválida `cancelled→delivered=400`; status e histórico persistidos. |
| C7 — isolamento | **PASS** | Cliente B listou 0 pedidos e recebeu 404 ao abrir pedido alheio; lojista atualizou o próprio pedido com HTTP 200; não havia pedido de outra loja no banco local. |
| C8 — restauração no cancelamento | **PASS** | Estoque B `4→3→4` após criação e cancelamento. |
| C9 — acesso direto indevido | **PASS** | POST direto na coleção HTTP 400; PATCH de status por cliente HTTP 404; rota oficial anônima HTTP 401. |
| C10 — reativação após pagamento | **PASS** | Mensalidade bloqueada: HTTP 403; após `paid_at`/`paga`: novo pedido HTTP 200. |
| C11a — carência de 2 dias | **PASS** | `due_date=2026-12-09 12:00:00.000Z`; HTTP 200 dentro da carência de três dias. |
| C11b — fora da carência, 4 dias | **PASS** | `due_date=2026-12-07 12:00:00.000Z`; HTTP 403. |
| C12 — restauração duplicada | **PASS** | Estoque ficou em 4 após o primeiro cancelamento e tentativa inválida seguinte; HTTP 400 na segunda transição; exatamente 1 movimentação de restauração. |

## Auditoria adicional de estoque manual

A revisão integral de `products.pb.js` encontrou um defeito fora dos 12 cenários: `/backend/v1/borali/stock/adjust` fazia leitura e gravação fora de transação, causando lost updates concorrentes, e gravava uma movimentação adicional além do hook pós-atualização.

Depois da correção e em outro PocketBase local v0.36.0:

- Um ajuste `-1`: HTTP 200, estoque `5→4`, exatamente uma movimentação com o motivo solicitado.
- Cinco ajustes `+1` paralelos: cinco HTTP 200, estoque `4→9`, cinco movimentações, nenhum incremento perdido.

## Revisão dos hooks e autenticação

- `pocketbase/hooks/orders.pb.js`: autenticação obrigatória; `e.requestInfo()`; preços, taxas e status recalculados no servidor; idempotência verificada antes da baixa; transação de estoque; `order_id` nas movimentações; número de pedido collision-safe; transições e restauração com marcador `stock_restored` idempotente.
- `pocketbase/hooks/dues-cycle.pb.js`: cron diário em `America/Santarem`/UTC-3; carência `due+1..due+3`; bloqueio a partir de `due+4`; bloqueio server-side no fechamento; pagamento registrado reativa imediatamente; superusuário local aceito na atualização.
- `pocketbase/hooks/products.pb.js`: sanitização de campos administrativos; isolamento de loja; ajuste manual transacional e sem movimentação duplicada; limites de estoque preservados.
- `pocketbase/migrations/0010_user_rules_lockdown.js`: cadastro anônimo somente como cliente sem loja e leitura do próprio usuário.
- `pocketbase/migrations/0011_merchant_dues.js`: mensalidades somente para admin criar/editar/excluir; lojista apenas lê a própria loja.
- `pocketbase/migrations/0013_orders_rules_lockdown.js`: pedidos isolados por cliente/lojista; itens e histórico somente server-side.

## Investigação do corpo vazio

Foi feito um probe controlado no PocketBase 0.36.0. Em hooks de requisição, `typeof e.requestInfo` é `function`; acessar `e.requestInfo` como propriedade produziu objeto sem o corpo útil. Chamar `e.requestInfo()` retornou o JSON enviado. O `$http.send` também entregou corretamente corpos enviados por `JSON.stringify` e pelo formato legado de dados.

Conclusão: o corpo vazio vinha do uso incorreto de `e.requestInfo` como propriedade em handlers de requisição; não é limitação do JSVM nem falha de `$http.send`. Em `onRecordEnrich`, que recebe `requestInfo` como propriedade no evento de enriquecimento, a forma por propriedade permanece correta.

## Correções e arquivos modificados

Commits da branch:

- `d2f8311` — idempotência, estoque, carência e restauração.
- `1b11aef` — fixtures, índice de idempotência, superusuário e CommonJS.
- `5621891` — números de pedido concorrentes, cálculo da carência e fixtures determinísticos.
- `9816401` — ajuste manual de estoque atômico e sem movimentação duplicada.

Arquivos modificados desde `83b87f5`:

- `pocketbase/hooks/orders.pb.js`
- `pocketbase/hooks/dues-cycle.pb.js`
- `pocketbase/hooks/products.pb.js`
- `pocketbase/migrations/0014_order_stock_guards.js`
- `pocketbase/migrations/0015_fix_orders_idempotency_index.js`
- `tests/homolog/lib/fixtures.js`
- `tests/homolog/package.json`
- `tests/homolog/run.js`
- `HOMOLOGATION_REPORT.md`

## Regressão, lint, typecheck e build

| Comando | Resultado |
|---|---|
| `pnpm install --frozen-lockfile` | PASS |
| `pnpm test` | PASS; o projeto informa que não possui testes próprios |
| suíte externa em PB 0.36.0 | PASS — 13/13, exit 0 |
| `pnpm lint` | PASS — warnings preexistentes de imports/variáveis não usados e uma dependência de `useEffect` |
| `pnpm format:check` | PASS |
| `pnpm exec tsc --noEmit -p tsconfig.app.json` | PASS |
| `pnpm exec tsc --noEmit -p tsconfig.node.json` | PASS |
| `pnpm build` | PASS; aviso não bloqueante de chunk JavaScript acima de 500 kB |

## Transferência para o Skip

A pasta externa preparada é `../borali-skip-transfer-v0054/` e contém **somente** os cinco arquivos de runtime que precisam ser transferidos:

```text
pocketbase/hooks/orders.pb.js
pocketbase/hooks/dues-cycle.pb.js
pocketbase/hooks/products.pb.js
pocketbase/migrations/0014_order_stock_guards.js
pocketbase/migrations/0015_fix_orders_idempotency_index.js
```

Instruções:

1. Transferir esses arquivos mantendo os caminhos relativos.
2. Aplicar as migrações em ordem após as migrações existentes, com PocketBase compatível com v0.36.
3. Carregar os três hooks no diretório de hooks do Skip.
4. Reexecutar a suíte contra uma base local de homologação antes de qualquer publicação.
5. Não transferir `pb_data`, credenciais, fixtures, `tests/homolog`, `dist` ou dados gerados.

A branch está pronta para revisão em PR de rascunho; não houve publicação nem mutação remota.
