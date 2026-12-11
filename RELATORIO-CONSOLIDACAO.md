# Borali Marketplace · retomada técnica da consolidação

**Parecer:** a fundação técnica está pronta para revisão no PR #4, com o checkout comercial ainda bloqueado. A branch foi atualizada com a `main` vigente, recebeu o roadmap do PR #5 e foi validada somente em ambiente local descartável.

- `main` incorporada: `2dc6173` (v0.0.85; auto-commits recentes de configuração após 9085d41).
- PR #4 revisado: consolidação técnica e acabamento visual preservados.
- PR #5 incorporado: `0c57b13a29e781b41f7cf27834a4419d2e5cdb21`, roadmap de sete fases e estratégia de marketplace por assinatura.
- Branch de trabalho: `codex/borali-retomada`; atualização destinada à branch do PR #4, sem merge na `main`.
- Ambiente: Node/pnpm local, PocketBase descartável em loopback, dados sintéticos e Chrome local. Nenhum banco GoSkip/preview/produção foi acessado.

## Entregas desta rodada

- **Cancelamento transacional.** `PATCH /backend/v1/borali/orders/{id}/status` concentra a transição, restauração de estoque, `stock_restored`, movimentações por `order_id`/`order_item_id`, histórico e auditoria em uma transação. O índice parcial `0020_order_cancel_claim.js` impede duas transições `cancelled` para o mesmo pedido; uma corrida perdida é respondida como replay idempotente. Pedidos anteriores ao snapshot relacional usam o JSON legado como fallback de restauração.
- **Criação idempotente.** A chave é revalidada dentro da transação antes da baixa. O índice composto de `0017` ignora chaves vazias legadas, a numeração é collision-safe, chaves acima de 100 caracteres são rejeitadas e falhas em qualquer item fazem rollback de pedido, itens, movimentos e estoque. A rota aceita somente tokens `customer`.
- **Ajuste de estoque.** A rota manual lê e grava dentro de transação; a movimentação genérica do hook é reutilizada para não duplicar linhas.
- **Mensalidades.** O bloqueio server-side respeita carência de três dias em `America/Santarem` (UTC-3), ignora mensalidades isentas, pagamento com `paid_at` reativa imediatamente e o cron diário registra transições e um resumo idempotente.
- **Seeds.** As migrações históricas `0004`, `0005` e `0006` são fronteiras sem dados demonstrativos. A carga opt-in está em `scripts/seed-demo-pb.mjs` e `pocketbase/seeds/README.md`; duas execuções consecutivas são idempotentes.
- **Catálogo central 4A.** `0019_catalog_foundation_4a.js` cria apenas schema para taxonomia, produtos canônicos, EAN/GTIN, ofertas por loja e vínculo opcional em `products`. Não há backfill nem linhas demonstrativas nesta etapa.
- **Roadmap.** `ROADMAP.md` e `src/pages/RoadmapPage.tsx` seguem o PR #5; a timeline e os componentes visuais existentes foram preservados. A expansão administrativa da main foi incorporada com visão financeira somente leitura, confirmação de ações sensíveis, histórico de lojas e contratos planejados em `docs/backend-dependencies.md`.
- **Checkout.** O frontend continua sem enviar a criação comercial real; a homologação HTTP usa somente pedidos sintéticos locais.

## Evidências executadas

| Verificação                              | Resultado                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`         | PASS.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `pnpm lint`                              | PASS, somente avisos preexistentes de imports/variáveis e dependências de hooks.                                                                                                                                                                                                                                                                                                                        |
| `pnpm exec tsc -b`                       | PASS.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `pnpm build`                             | PASS. Vite mantém avisos conhecidos de importação dinâmica e chunk grande (~899 kB minificado).                                                                                                                                                                                                                                                                                                         |
| `pnpm format:check` / `git diff --check` | PASS.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `node tests/notifications/run.js`        | PASS, 31/31.                                                                                                                                                                                                                                                                                                                                                                                            |
| `node tests/pwa/run.js`                  | PASS, três grupos.                                                                                                                                                                                                                                                                                                                                                                                      |
| `node tests/homolog/run.js`              | PASS, **17/17** em PocketBase 0.36.0 descartável: replay concorrente, isolamento entre duas lojas, rollback multi-item, cancelamento concorrente, uma restauração, mensalidade isenta e cinco ajustes manuais concorrentes. Teardown confirmou `TAG` e `TAG-other` removidos.                                                                                                                           |
| `node tests/browser/run.js`              | PASS em 1440×900 e 390×844 com Chrome local: carrinho/login/logout, checkout bloqueado, permissões, realtime e fallback offline.                                                                                                                                                                                                                                                                        |
| Seed demonstrativo                       | PASS: duas execuções produziram a mesma cidade, duas lojas e seis produtos; pedidos e mensalidades permaneceram em zero.                                                                                                                                                                                                                                                                                |
| Cron real                                | PASS revalidado em PocketBase 0.36.0 descartável, loopback. Uma cópia temporária do hook usou `* * * * *` somente para acelerar a prova; uma mensalidade sintética vencida há cinco dias transitou `a_pagar → bloqueada` em ~5 s. `audit_log` registrou `dues.bloqueada` e `dues.cycle.daily` com `{bloqueada:1}`; o disparo seguinte gerou apenas resumo vazio. O hook original continua `12 6 * * *`. |

## Matriz HTTP resumida

- C1: servidor recalculou subtotal R$ 8,00, frete R$ 7,50 e total R$ 15,50, ignorando valores enviados pelo cliente.
- C2/C10: mensalidade bloqueada retornou 403; após `paid_at`, a loja voltou a aceitar pedido com 200.
- C3: duas requisições concorrentes com a mesma chave retornaram o mesmo pedido e consumiram uma unidade.
- C4/C5: baixa vinculada ao pedido; de cinco pedidos paralelos em estoque 3, três passaram e o saldo terminou em 0.
- C6/C8/C12/C14: máquina de estados, histórico, restauração única, rollback da corrida e estoque restaurado exatamente uma vez.
- C7/C9: cliente e lojista não atravessam lojas; mutação direta da coleção, PATCH de cliente, criação com token merchant, chave longa e acesso anônimo foram recusados.
- C11a/C11b/C11c: vencimento há dois dias foi aceito; há quatro dias foi bloqueado; mensalidade `is_exempt=true` vencida há dez dias foi aceita.
- C13/C15: falha no segundo item não baixou o primeiro; cinco ajustes concorrentes produziram cinco movimentos e nenhum lost update.

## Migrações e permissões

A instalação limpa executou as migrações estruturais até `0020`, incluindo o índice de idempotência, os campos de restauração, a rota exclusiva de status, o fundamento do catálogo e o claim parcial de cancelamento. As coleções de pedidos, itens, histórico e configurações mantêm escrita server-side conforme as regras; o PATCH direto da coleção `orders` é bloqueado. A suíte externa validou as permissões por cliente, lojista, admin e usuário anônimo.

## Limites mantidos

- O checkout real, pagamentos online, publicação e qualquer escrita em banco compartilhado permanecem bloqueados.
- A fundação do catálogo ainda não faz backfill de produtos existentes nem oferece leitura de código de barras; essas são etapas posteriores do roadmap.
- A prova do cron acelerou a expressão em uma cópia temporária do hook para não esperar o horário diário; ela validou o scheduler real, a transição e a idempotência.
- Instalação nativa em iOS/Safari não fez parte desta rodada.

O resultado foi preparado para revisão no GitHub. Não houve merge na `main`, publicação ou acesso ao banco compartilhado.
