# Relatório de consolidação técnica — Borali Marketplace

Data: 2026-12-12
Referência: v0.0.69 — `162d6bbaf7b6edc10dab448345e8aff5877cb392`
Branch: `codex/consolidacao-tecnica-v0.0.69-local`

## Escopo e isolamento

A referência e o commit foram confirmados antes do trabalho. A execução ocorreu no checkout local e nenhum teste foi apontado para o backend compartilhado do GoSkip. O PocketBase de homologação foi iniciado em `127.0.0.1` com diretório temporário e cleanup automático.

## Validações

| Verificação | Resultado | Evidência |
|---|---|---|
| `pnpm install --frozen-lockfile` | PASS | Dependências já estavam alinhadas ao lockfile |
| `pnpm lint` | PASS com warnings | Warnings de imports/variáveis não usadas e uma dependência de `useEffect`; não bloquearam o comando |
| `pnpm typecheck` | PASS | `tsc --noEmit` |
| `pnpm build` | PASS com aviso | Bundle principal acima de 500 kB; build concluído |
| `git diff --check` | PASS | Sem erros de whitespace |
| Ícones PWA | PASS | 180x180, 192x192 e 512x512 validados com `sips` |
| `tests/notifications/run.js` | NÃO EXISTE | A suíte solicitada não está presente no checkout |
| Navegação automatizada desktop/mobile | NÃO EXECUTADA | O preview Browser não pôde iniciar neste ambiente: a configuração local tentou anexar `goskip`, que não está habilitado |

## Homologação PocketBase

A suíte existente foi auditada. Ela chama a API PocketBase real da instância indicada por `PB_URL`, portanto não é teste unitário falso. Porém, a execução local falhou antes dos casos de domínio, durante a criação/login do usuário de teste, com `Something went wrong while processing your request`.

A causa adicional identificada é que a migração de seed original continha um e-mail pessoal. O seed foi ajustado para `admin@borali.test`, e os testes passaram a usar credenciais sintéticas. A falha de execução permanece porque o script usa o binário PocketBase `0.22.10`, enquanto o schema e a dependência frontend estão alinhados a uma geração posterior; a tentativa de trocar o download para `0.26.9` encontrou um artefato inexistente para a URL construída e foi revertida. A homologação fica NO-GO até alinhar a versão/binário e diagnosticar o erro de criação da coleção auth.

## Alterações técnicas

- Adicionado `typecheck` ao `package.json` e restaurada a versão do projeto para `0.0.69`.
- Adicionados ícones PNG em `public/icons/`, incluindo `apple-touch-icon.png`.
- Manifesto e `index.html` passaram a referenciar os ícones PNG; idioma da página ajustado para `pt-BR`.
- Adicionado registro de `public/sw.js` somente em produção.
- Service worker usa cache allowlist para shell público. Requisições não-GET, origens externas, `/api/`, `/backend/` e requests com `Authorization` não são cacheadas.
- Seed local deixou de usar e-mail pessoal e passou a usar identidade sintética.
- Especificação aprovada registrada em `docs/superpowers/specs/2026-12-11-consolidacao-tecnica-borali-design.md`.

## Pendências estruturais

1. Corrigir o script de PocketBase para uma versão compatível com as migrações/hooks atuais e fazer a suíte rodar integralmente.
2. Criar `tests/notifications/run.js` ou registrar formalmente a suíte de notificações equivalente e seus contratos.
3. Configurar um preview local independente do GoSkip para executar navegação automatizada em desktop e mobile.
4. Revisar os warnings do lint e dividir o bundle principal quando a consolidação de performance entrar no escopo.
5. Implementar cálculo server-side de preços/estoque e checkout antes de habilitar criação de pedidos; o hook atual bloqueia pedidos deliberadamente.

## Parecer

**NO-GO para a próxima etapa de homologação.** Lint, typecheck, build, política de cache e ícones PWA foram validados. A homologação PocketBase não completou os casos, a suíte de notificações não existe e os testes de navegação não puderam ser executados; esses pontos precisam ser resolvidos antes da homologação.
