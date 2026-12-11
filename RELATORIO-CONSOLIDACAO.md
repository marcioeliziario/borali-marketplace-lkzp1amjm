# Borali Marketplace · Consolidação técnica v0.0.69

**Parecer: GO para a próxima etapa de homologação isolada, com o checkout bloqueado.** A habilitação de pedidos reais depende das validações e mudanças estruturais abaixo.

- Base confirmada no GitHub: `162d6bbaf7b6edc10dab448345e8aff5877cb392` (`v0.0.69`).
- Branch: `codex/consolidacao-tecnica-v0.0.69`, criada diretamente nesse commit. O PR usa `main` como base de comparação. Na abertura, os dois commits posteriores de `main` alteravam somente `.skip.config.json`.
- Rodada local: 11 de dezembro de 2026. Node 24.22.3, pnpm 11.25.0, PocketBase 0.36.0, Chromium 156.0.8078.79. Frontend e banco escutaram apenas em loopback. O navegador bloqueou destinos externos, inclusive o script externo do GoSkip. O build recebeu explicitamente a URL local do PocketBase.

## Verificações

| Verificação | Resultado |
|---|---|
| `pnpm lint` | PASS com 88 avisos preexistentes. |
| `pnpm exec tsc -b` | PASS. |
| `pnpm build` | PASS. Vite avisou sobre chunk JS de aproximadamente 856 kB e importação dinâmica de pedidos que não gera um chunk separado. |
| `pnpm audit --json` | PASS, zero advisories após atualizar React Router de 7.18.4 a 7.18.7. A revisão inicial tinha dois avisos de severidade alta. |
| `node tests/notifications/run.js` | PASS, 31/31. O runner transpila e executa `merchantNotificationsStore.ts` do projeto. SDK, consultas, áudio, DOM e armazenamento usam mocks. Cobriu instância única, leitura, deduplicação, reconexão, sessão, falhas de áudio e corrida entre snapshot e evento realtime. |
| `node tests/homolog/run.js` | PASS, 13/13 sobre rotas, regras, hooks e SQLite reais. A suite passou a usar uma segunda loja real de teste em C7 e a conferir replay concorrente em C3. |
| `node tests/pwa/run.js` | PASS, três grupos. Cobriu lista permitida, exclusão de dados sensíveis e requisições autenticadas, credenciais omitidas, validação de MIME e de cache, atualização por mensagem e limpeza seletiva. |
| `node tests/browser/run.js` | PASS em 1440×900 e 390×844. Em cada viewport, o Chromium percorreu produto → carrinho → login com retorno ao checkout → endereço → Pix → bloqueio de envio, restrições de painel, logout, login de lojista e chegada de pedido sintético via realtime. Também verificou cache legado removido, cache alheio preservado, falha de consulta comercial offline e página de fallback. |
| PNG do PWA | PASS. Ícones regulares e maskable de 192×192 e 512×512. `apple-touch-icon` 180×180. Instalação nativa em iOS ficou fora desta execução. |
| Migrações | PASS. Instalação local limpa com seeds de laboratório, backup SQLite válido do schema em 0013, avanço para 0014 e 0015, integridade SQLite `ok` e reaplicação sem migrações novas. |

### Evidência HTTP

- C1: preço promocional recalculado no servidor. Subtotal R$ 8,00, taxa R$ 7,50 e total R$ 15,50.
- C2 e C10: inadimplência bloqueou a criação com 403. Após registrar pagamento sintético, a rota voltou a responder 200.
- C3: dois reenvios concorrentes receberam o mesmo ID com uma única baixa. C4: estoque de 5 para 4 e movimento −1. C5: três de cinco pedidos aceitos com estoque 3 e saldo final 0.
- C6 e C8: confirmação, preparo, cancelamento, histórico persistente e restauração de estoque. C12: uma restauração registrada na tentativa sequencial.
- C7 e C9: leitura e mudança de pedidos alheios recusadas, replay alheio com 403, alterações esperadas do lojista dono aceitas e criação anônima recusada com 401.
- C11a/b: atraso sintético de dois dias aceito e de quatro dias bloqueado com 403.

## Correções e arquivos

- **Pedidos e mensalidades.** `pocketbase/hooks/{orders,dues-cycle}.pb.js` e migrações `0014` e `0015`. Foram corrigidos índice composto, saldo zero no movimento, replay concorrente com verificação de titularidade, numeração global, leitura do contexto JSVM e carência em Santarém. A checagem de idempotência precede a baixa na transação. Migrações históricas continuam versionadas conforme a base.
- **Notificações.** `src/hooks/merchantNotificationsStore.ts` preserva os eventos realtime recebidos enquanto o snapshot estava em trânsito.
- **Login e painel.** `src/pages/Login.tsx` retorna ao checkout local solicitado após login do cliente. `src/pages/MerchantDashboard.tsx` monta os modais quando a loja vinculada está carregada.
- **PWA.** `public/sw.js` limita Cache Storage a arquivos estáticos públicos sem credenciais, elimina o cache comercial antigo na ativação e serve a página offline em navegação sem rede. `public/manifest.json`, `public/icons/`, `index.html` e `scripts/generate-pwa-icons.mjs` incorporam os PNGs da marca. O comentário obsoleto `src/lib/pwaIcons.ts` foi removido.
- **Dependências e QA.** `package.json`, `pnpm-lock.yaml`, `.gitignore`, `tests/homolog/`, `tests/notifications/run.js`, `tests/pwa/run.js` e `tests/browser/run.js`. O cliente HTTP de teste só aceita origens HTTP de loopback e recusa redirecionamentos. A reprodução está em [tests/homolog/README.md](tests/homolog/README.md).

## Limites e pendências

1. **Cancelamento transacional.** Hoje a restauração, a gravação do status e o histórico têm fronteiras de persistência separadas. Unificar a atualização do pedido e a restauração em uma transação, registrar o efeito por pedido/item e testar falha intermediária, repetição simultânea e mudança da política de controle de estoque após a venda. O ensaio C12 foi sequencial.
2. **Pedidos legados e permissões.** Inventariar registros existentes e reconciliar chaves, regras da coleção e o esquema instalado antes de aplicar as migrações em um ambiente persistente. Restringir estruturalmente os caminhos de mutação ao contrato do servidor e validar cobrança, retirada, entrega gratuita e gravação de valores zero nas demais coleções. O ensaio de atualização utilizou banco de laboratório sem histórico operacional.
3. **Dados iniciais e automações.** Separar a carga piloto histórica das migrações de schema em novos ambientes e revisar o provisionamento de contas. A primeira inicialização local executou os seeds históricos antes de eu isolar a carga piloto. Encerrei essa instância e descartei seu banco. A matriz final foi executada em outra instância, com os seeds históricos neutralizados na cópia temporária e fixtures sintéticos novos. O horário real de disparo do cron e o envio de e-mail não foram exercitados.
4. **PWA e dispositivos.** Repetir a atualização de um dispositivo com v1 ativo até a ativação confirmada do novo worker, além da instalação em iOS/Safari real. O Chromium em viewport mobile verificou a navegação responsiva e o fallback offline.
5. **Confirmação e pagamentos.** A interface preservou o bloqueio de envio e a suíte de navegador confirmou zero POSTs de checkout. A suíte HTTP criou apenas pedidos sintéticos diretamente na instância local. Liberação de envio ao backend e integrações de pagamento ficam para validação própria.

A instalação congelada do lockfile também passou com o pnpm 10.11.1 declarado pelo projeto.

O trabalho não conectou ao backend compartilhado, não publicou a aplicação, não alterou produção e não fez merge.
