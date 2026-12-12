# Consolidação técnica do Borali Marketplace

## Objetivo

Consolidar a referência v0.0.69 em uma branch independente, validar o frontend e a camada PocketBase somente com dados sintéticos locais, corrigir falhas verificadas e entregar um PR em rascunho acompanhado de relatório e parecer GO/NO-GO.

## Escopo

A entrega cobre auditoria de dependências e código, lint, typecheck, build, testes de notificações quando disponíveis, homologação contra PocketBase descartável, ícones PWA, service worker, fluxos de autenticação/carrinho/checkout/notificações/permissões e navegação automatizada em desktop e mobile.

O trabalho não conecta o backend compartilhado do GoSkip, não publica, não habilita pedidos reais, não altera produção e não faz merge na main. Alterações locais já presentes no checkout serão preservadas e avaliadas.

## Estratégia técnica

1. Confirmar a existência do commit `162d6bbaf7b6edc10dab448345e8aff5877cb392` e trabalhar na branch `codex/consolidacao-tecnica-v0.0.69-local`.
2. Executar a auditoria estática e registrar contratos, dependências, scripts ausentes, riscos de configuração e pendências de migração.
3. Executar lint, typecheck e build. Corrigir somente problemas reproduzíveis e compatíveis com os contratos existentes.
4. Inicializar o PocketBase em `127.0.0.1` com diretório temporário, migrações/hooks do checkout e cleanup no encerramento. Nenhuma variável apontará para serviço compartilhado.
5. Exercitar testes de homologação e verificar que cada caso chama a API PocketBase real da instância temporária. Testes inexistentes ou que não exercitem a implementação efetiva serão registrados.
6. Implementar/ajustar o PWA sem cachear respostas dinâmicas ou autenticadas. Preços, estoque, pedidos, notificações, dados pessoais e respostas com autorização ficam fora do cache; somente assets públicos versionados podem usar cache.
7. Gerar PNGs de ícones a partir da identidade visual existente, incluindo `apple-touch-icon`, atualizar manifesto e HTML e validar dimensões e referências.
8. Testar rotas e interações essenciais em desktop e mobile com servidor local, sem chamadas ao backend compartilhado. Erros do navegador, rede e service worker serão registrados.

## Critérios de aceitação

- Commit de referência e branch são confirmados.
- `lint`, `typecheck` e `build` passam, ou falhas ficam descritas com causa e impacto.
- Homologação usa processo PocketBase local isolado e termina com cleanup.
- Testes exercitam a API/implementação efetiva ou identificam claramente a lacuna.
- Nenhum caminho de cache armazena dados dinâmicos sensíveis ou respostas autenticadas.
- Ícones PNG, inclusive `apple-touch-icon`, existem, têm dimensões válidas e são referenciados.
- Fluxos essenciais têm evidência de navegação em desktop e mobile ou uma limitação reproduzível documentada.
- Relatório inclui arquivos modificados, comandos, resultados, pendências estruturais e GO/NO-GO.
- PR é aberto em rascunho; não há merge na main nem publicação.
