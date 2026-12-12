# Borali | Assinaturas de lojistas no Asaas Sandbox

O PR #6 incorpora a consolidação v0.0.87 do PR #4. Substitui o vínculo único e o teto de duas cobranças pelo cadastro por loja e quatro ciclos recorrentes. Cobrança direta da plataforma ao lojista. Nenhum split ou comissão sobre vendas. A integração futura com MJ Digital Pay fica fora desta etapa. O checkout de compras do marketplace continua com o bloqueio da candidata técnica.

## Preços aprovados

| Plano | Ciclo Asaas | Pagamento antecipado |
|---|---|---:|
| Mensal | MONTHLY | R$ 39,90 |
| Trimestral | QUARTERLY | R$ 109,90 |
| Semestral | SEMIANNUALLY | R$ 209,90 |
| Anual | YEARLY | R$ 379,90 |

A migração 0022 cria a tabela privada de preços em centavos. BORALI_ASAAS_PRICE_CENTS deixou de ser utilizado. Em /admin/gestao-mensalidades, o administrador pode editar os preços para novas contratações e trocas. Os contratos e pagamentos existentes conservam os valores anteriores. O servidor valida a escolha. Não há teste gratuito ou parcelamento.

Os indicadores estimam a receita bruta recorrente das assinaturas ativas com vigência paga e sem revisão. ARR soma o valor da recorrência contratada multiplicado pelo número de ciclos anuais. MRR divide o total anual por 12. Cancelamentos deixam a projeção imediatamente, mesmo com acesso residual. Não representam caixa recebido.

## Ambiente isolado

1. Use PocketBase 0.36.0 descartável, banco novo, frontend separado e somente identidades de teste. Para a árvore completa use as migrações desta branch, incluindo 0014_asaas_sandbox, 0021_asaas_stores e 0022_borali_prices, e todos os arquivos de pocketbase/hooks, inclusive borali-access.js. O segundo 0014 tem nome distinto e trata pedidos. Não reaplique migrações históricas sobre uma base existente. Para uma cópia do PR anterior, confira o ledger, faça backup recuperável e aplique somente o que estiver pendente. A 0021 mantém os vínculos e os IDs de evento já registrados.
2. Use uma conta Asaas Sandbox dedicada ao Borali. Conceda leitura e escrita de clientes e assinaturas e leitura de cobranças. Mantenha a saída de rede do processo restrita por política de rede ao destino HTTPS api-sandbox.asaas.com na porta 443, com TLS validado. O JSVM segue redirecionamentos e não implementa bloqueio nativo por requisição. Não use uma instância com saída irrestrita ou acesso a outros ambientes. Configure o webhook exclusivamente em HTTPS no backend de teste.
3. Configure as variáveis abaixo no servidor. Revise a existência de documentos e preço antes de habilitar o modo, que aplica a restrição comercial a todas as lojas da instância. A chave deve ser de homologação. Nunca envie chave ou documento ao navegador. A configuração anterior por SUBJECT, CUSTOMER e SUBSCRIPTION não é necessária. Se havia uma reserva antiga, confira o vínculo persistido e sincronize antes de criar outra.
4. No frontend copie .env.example para .env.local, defina VITE_POCKETBASE_URL para a instância isolada e VITE_ASAAS_SANDBOX=true. Recompile com pnpm build. Apenas as duas variáveis públicas pertencem ao frontend. Desligar a interface não desativa o backend.

| Variável de servidor | Configuração |
|---|---|
| BORALI_ASAAS_MODE | sandbox habilita a integração. Ausente desliga as rotas e preserva a política manual. |
| BORALI_ASAAS_KEY | Chave de API Sandbox no cofre. O servidor exige o prefixo de homologação. |
| BORALI_ASAAS_WEBHOOK_TOKEN | Segredo aleatório independente, de 32 a 255 caracteres, idêntico ao token de autenticação do webhook. |
| BORALI_ASAAS_TEST_DOCUMENTS | Objeto JSON privado que associa o ID de cada loja a uma string de CPF ou CNPJ fictício aceito no Sandbox, com 11 ou 14 dígitos. Não usar dados reais. |

## Operação e aceite

1. Cadastre duas lojas de teste aprovadas e ativas. Vincule cada conta merchant pelo campo users.store_id. A primeira cobrança vence hoje em Santarém e gera o registro local na conciliação. Se já houver mensalidade do mês, só é aceita em aberto, sem isenção, com vencimento hoje e valor idêntico ao plano. Evite lançar mensalidades manuais dentro de períodos já cobertos.
2. No Asaas Sandbox cadastre entrega sequencial em /backend/v1/asaas/borali/webhook na origem HTTPS isolada, com o token no cabeçalho asaas-access-token. Assine SUBSCRIPTION_CREATED, SUBSCRIPTION_UPDATED, SUBSCRIPTION_INACTIVATED, SUBSCRIPTION_DELETED, PAYMENT_CREATED, PAYMENT_UPDATED, PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_OVERDUE, PAYMENT_DELETED, PAYMENT_RESTORED, PAYMENT_REFUNDED, PAYMENT_PARTIALLY_REFUNDED, PAYMENT_REFUND_IN_PROGRESS, PAYMENT_CREDIT_CARD_CAPTURE_REFUSED, PAYMENT_CHARGEBACK_REQUESTED, PAYMENT_CHARGEBACK_DISPUTE e PAYMENT_AWAITING_CHARGEBACK_REVERSAL.
3. No painel do lojista selecione o ciclo e escolha **Assinar no Sandbox**. O servidor localiza ou cria um cliente com notificações desativadas e referência externa borali seguida do ID da loja, separados por dois-pontos. Depois cria uma assinatura do ciclo escolhido com CREDIT_CARD. Confira a fatura hospedada e use somente cartão de teste do Asaas. A geração da fatura não confirma pagamento nem comprova o débito automático do ciclo seguinte.
4. Confira o pagamento pela entrega do evento e por **Consultar Asaas**. A rota autenticada usa o vínculo da conta. Só o admin seleciona outra loja. Eventos exigem token e ID, provocam releitura da assinatura e das cobranças paginadas e são gravados uma vez por ID na mesma transação da baixa. Eventos alheios são ignorados. Reenvie eventos fora de ordem e duplicados. Confira que outra loja não obtém acesso, faturas ou permissões de alteração.
5. Apenas CONFIRMED e RECEIVED baixam a competência conciliada. O primeiro pagamento libera a operação. Na renovação, a competência anterior paga mantém o acesso até o vencimento e nos três dias completos seguintes, conforme a migração 0011 e o ciclo de mensalidades em America/Santarem. No quarto dia o servidor bloqueia novos pedidos e alterações de catálogo, estoque e configurações da loja. A edição volta após a regularização. O painel, a consulta financeira e a conclusão dos pedidos anteriores permanecem disponíveis. Aprovação administrativa, isenção e baixa manual sem vínculo continuam independentes.
6. **Cancelar recorrência** interrompe renovações e preserva a vigência paga até a véspera da data final indicada. Não estorna valores nem cancela faturas já emitidas. Confira essas faturas no Asaas. **Reativar assinatura** define o próximo vencimento no fim do período vigente ou hoje, se expirado. A liquidação continua obrigatória. Assinatura excluída exige revisão administrativa.
7. Para mudar de plano, selecione o novo ciclo e confirme **Alterar na renovação**. A mudança exige vigência paga, sem cobrança da próxima competência já gerada. O Asaas recebe o novo valor integral, ciclo e próximo vencimento com updatePendingPayments desativado. Verifique o histórico, a primeira renovação e o valor na fatura. O cálculo usa meses de calendário, limitado ao último dia do mês de destino.
8. Estornos, disputas, baixa manual conflitante ou perda de confirmação exigem revisão. Não se apaga a baixa histórica. Se houver erro de comunicação, sincronize pela referência externa. Reservas de criação sem correspondência comprovada ficam retidas para investigação, sem repetir POST às cegas. Verifique no provedor antes de qualquer reparo. Erros temporários de webhook retornam falha para nova entrega. Monitore a fila no Sandbox e sincronize manualmente se necessário. A conciliação é síncrona, com timeout de 8 s por chamada e até dez páginas por consulta, recusando resultados incompletos.

## Verificação reproduzível

Na raiz da candidata com Node 24, pnpm, Python 3, Chromium e o executável oficial do PocketBase 0.36.0, execute

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec tsc -b --force
pnpm lint
VITE_POCKETBASE_URL=http://127.0.0.1:8090 VITE_ASAAS_SANDBOX=true pnpm build
TEST_BROWSER=1 POCKETBASE_BIN=/caminho/pocketbase pnpm test:asaas
```

O teste cria banco temporário, porta local, dados sintéticos e provedor HTTP simulado. O modo de navegador usa a porta 14176 e CHROMIUM_PATH, por padrão /usr/bin/chromium. Para a regressão geral de pedidos siga [a suíte HTTP](../../tests/homolog/README.md) em outro banco descartável, com o modo Asaas desligado.

## Reversão e limites

Interrompa as recorrências de teste no Sandbox, confira as faturas abertas e só então suspenda o webhook e desligue as flags. Preserve o banco, os vínculos e o histórico de eventos. Não reverta a migração apagando coleções. A remoção do .env da árvore atual não altera o histórico Git. Revise e rotacione valores anteriores se forem válidos.

O teste local não comprova a entrega externa HTTPS, a configuração da conta nem a autorização do cartão no Sandbox. Mantenha a candidata fora de produção até completar esse aceite e revisar o transporte de saída.

## Referências oficiais

[Clientes](https://docs.asaas.com/reference/criar-novo-cliente) · [Assinaturas](https://docs.asaas.com/reference/criar-nova-assinatura) · [Atualização e reativação](https://docs.asaas.com/reference/atualizar-assinatura-existente) · [Cobranças](https://docs.asaas.com/reference/listar-cobrancas) · [Eventos financeiros](https://docs.asaas.com/docs/webhook-para-cobrancas) · [Eventos de assinaturas](https://docs.asaas.com/docs/eventos-para-assinaturas)
