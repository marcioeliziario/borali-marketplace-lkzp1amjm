# Dependências de Backend — Central Administrativa Borali

Documento de **planejamento** (não é migração e não altera nenhuma coleção).
Registra, para cada funcionalidade pendente da Central admin, o contrato de
backend necessário antes de a interface correspondente sair de "pendência
declarada". Nada aqui é simulado no frontend: os módulos continuam exibindo
pendência até o contrato existir no servidor.

Regras vigentes respeitadas por todos os itens:

- Migração `0010`: `users.listRule/viewRule = id = @request.auth.id` — nenhum
  painel lista outros usuários hoje. O item de clientes exige **exceção de
  leitura autorizada**, criada como migração futura (nunca burlada no client).
- `merchant_dues`: só haverá botão de registrar pagamento se a regra `update`
  da coleção autorizar o admin; caso contrário permanece pendência declarada.
- Status canônicos: mensalidades `a_pagar | paga | vencida | carencia |
bloqueada | isenta`; pedidos `delivered | cancelled`; lojas
  `pending | approved | rejected | suspended`.

---

## 1. Marketing — banners e campanhas

| Campo                    | Proposta                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coleção proposta         | `marketing_campaigns`                                                                                                                                                                                                     |
| Campos propostos         | `title` (texto), `kind` (select: `banner \| promo`), `city_id` (relação opcional p/ alcance local), `image` (arquivo), `link_url` (url), `starts_at` / `ends_at` (data), `is_active` (bool), `created_by` (relação users) |
| Regras de acesso         | `listRule/viewRule`: `is_active = true` público OU admin (`@request.auth.role = "admin"`); `createRule/updateRule/deleteRule`: somente admin                                                                              |
| Uso no frontend          | Módulo "Marketing" da Central admin passa de pendência declarada para CRUD real; banners alimentariam Home/cidade                                                                                                         |
| Pendência declarada hoje | `AdminMarketingPlaceholder`                                                                                                                                                                                               |

## 2. Atendimento / Suporte

| Campo                         | Proposta                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coleção proposta              | `support_tickets`                                                                                                                                                                                                                                                                                                                                                                            |
| Campos propostos              | `number` (auto), `subject` (texto), `kind` (select: `solicitacao \| reclamacao \| duvida`), `priority` (select: `baixa \| media \| alta`), `status` (select: `aberto \| em_andamento \| resolvido`), `customer_id` (relação users, opcional), `store_id` (relação stores, opcional), `assigned_to` (relação users — responsável admin), `opened_via` (select: `admin \| lojista \| cliente`) |
| Coleção complementar proposta | `support_messages` (`ticket_id`, `author_id`, `message`, `created`) para o histórico da conversa                                                                                                                                                                                                                                                                                             |
| Regras de acesso              | `listRule/viewRule`: admin; participantes do ticket leem apenas o próprio (`assigned_to = @request.auth.id \|\| customer_id = @request.auth.id`); `createRule`: admin e lojista autenticado; `updateRule/deleteRule`: somente admin                                                                                                                                                          |
| Uso no frontend               | Módulo "Suporte" da Central admin (fila, prioridade, responsável, status)                                                                                                                                                                                                                                                                                                                    |
| Pendência declarada hoje      | `AdminSupportPlaceholder`                                                                                                                                                                                                                                                                                                                                                                    |

## 3. Configurações gerais da plataforma

| Campo            | Proposta                                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coleção proposta | `platform_settings` (registro único, `id = "global"`)                                                                                                                       |
| Campos propostos | `support_email`, `support_phone`, `dues_day_of_month` (int), `default_carencia_days` (int), `maintenance_mode` (bool), `terms_url`, `updated_by` (relação users), `updated` |
| Regras de acesso | `viewRule`: público (valores não sensíveis exibidos no site); `listRule`: admin; `createRule/updateRule/deleteRule`: somente admin                                          |
| Uso no frontend  | Módulo "Configurações" da Central admin (`AdminSettingsPlaceholder`)                                                                                                        |
| Observação       | Alternativa: `pb_settings` via hook server-side (`$app.findFirstCollection`) — mas coleção explícita é mais auditável no `audit_log`                                        |

## 4. Convite de administradores e lojistas (server-side)

Hoje não existe fluxo de convite: criar usuário com senha padrão ou marcar
`verified` artificialmente é proibido. Contrato necessário:

| Campo                    | Proposta                                                                                                                                                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Endpoint proposto        | Hook server-side `POST /backend/v1/borali/admin/invites` (autoriza `role = "admin"`)                                                                                                                                                                                     |
| Comportamento proposto   | Cria registro em `admin_invites` (`email`, `role`: `admin \| merchant`, `store_id` opcional, `token` opaco de uso único, `expires_at` ≤ 72h, `status`: `pendente \| aceito \| expirado`, `created_by`) e envia e-mail transacional com link `/aceitar-convite?token=...` |
| Aceite                   | Página pública chama hook `POST /backend/v1/borali/admin/invites/accept`, que valida token/expiração, cria o `users` com a **senha informada no aceite** e `verified = true` (verificação real do e-mail pelo token, nunca artificial), vincula `store_id` se lojista    |
| Regras de acesso         | `admin_invites`: `listRule` somente admin; sem regra pública — todo o fluxo por hooks autenticados; token é consumido server-side                                                                                                                                        |
| Uso no frontend          | Módulo "Administradores" (`AdminAdminsPlaceholder`) e provisionamento de lojistas                                                                                                                                                                                        |
| Pendência declarada hoje | `AdminAdminsPlaceholder`                                                                                                                                                                                                                                                 |

Ciclo de vida completo do administrador (tudo pendente de backend):

| Capacidade  | Contrato necessário                                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Convite     | Fluxo acima (`admin_invites` + aceite com senha própria e verificação real de e-mail)                                                                                                                                                                        |
| Permissões  | Hoje `users.role` só distingue `admin` e `customer`; para permissões granulares (ex.: só leitura, só financeiro) seria preciso novo campo `admin_scope` (select) na coleção `users` e regras que o respeitem — migração futura, avaliar antes de expor na UI |
| Suspensão   | Campo proposto `is_active` (bool) em `users` (ou status dedicado) + regra de login que bloqueie administrador suspenso; toda suspensão grava `audit_log` (`action = admin.suspend`, `target_user_id`, `admin_id`, `reason`)                                  |
| Recuperação | Reutilizar o fluxo nativo de `users.requestPasswordReset/confirmPasswordReset` — sem redefinir senha por terceiros; o admin que perdeu o acesso usa o próprio e-mail, nunca um colega define senha por ele                                                   |
| Histórico   | Todas as ações de gestão de administradores (convite criado, aceite, suspensão, reativação, remoção) em `audit_log`, consultáveis pelo módulo "Auditoria" já existente                                                                                       |
| Remoção     | Soft-delete (não excluir o registro `users`): manter a trilha de pedidos e de `audit_log` referenciável; proposta de `is_active = false` + `email` anonimizado apenas se exigido por LGPD                                                                    |

## 5. Módulo de Clientes — exceção de leitura autorizada

A migração `0010` impede listar outros usuários e isso **não deve ser burlado**.
Para o módulo de clientes sair de pendência, é necessária uma migração futura
com exceção explícita e auditável:

| Campo                | Proposta                                                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Migração proposta    | Nova migração que ajuste `users.listRule/viewRule` para admin com escopo mínimo: `@request.auth.role = "admin"`                                                                                                          |
| Escopo dos dados     | Somente campos não sensíveis: `name`, `email`, `created` (data de cadastro), `role`, situação da conta; **nunca** senha/hash/token                                                                                       |
| Endpoints propostos  | Leitura via list/view nativo do PocketBase (regra acima) + hook `POST /backend/v1/borali/admin/customers/:id/suspend` e `.../reactivate`, ambos exclusivos de admin e gravando em `audit_log`                            |
| Autorização e trilha | Toda suspensão/reativação grava `audit_log` (`action`, `target_user_id`, `admin_id`, `reason` opcional)                                                                                                                  |
| Histórico de pedidos | Join existente: `orders` já filtra por `user_id` — o painel de clientes lista pedidos do cliente apenas com a regra de leitura de `orders` vigente (admin já tem acesso de leitura aos pedidos para o módulo de pedidos) |
| Uso no frontend      | Módulo "Clientes" (`AdminCustomersPlaceholder`)                                                                                                                                                                          |

## 6. Financeiro — escrita em `merchant_dues` (condicional)

A visão mensal/anual, receita recebida vs a receber, vencidos, calendário e
exportação CSV são **somente leitura** e já operam com os status reais.
O botão "registrar pagamento" só será exposto se a regra `update` da coleção
`merchant_dues` permitir o admin escrever (a verificar na migração vigente).
Caso a regra não cubra o admin, o registro de pagamento permanece **pendência
declarada** no painel — nunca um botão que falha.

---

## 7. Provisionamento pendente — Ricardo Barbosa (execução manual, painel Skip Cloud)

Registro explícito de provisionamento humano, **fora de qualquer migração ou
código** (proibido criar usuário com senha padrão ou marcar verificação
artificial):

- **Pessoa:** Ricardo Barbosa — `ricardohlsb@aol.com`
- **Papel:** administrador geral (`role = "admin"`)
- **Como:** criação manual no painel Skip Cloud (coleção `users`)
- **Senha:** individual, definida pelo próprio usuário no primeiro acesso —
  nenhuma senha padrão, temporária ou compartilhada
- **E-mail:** confirmação real pelo usuário (verificação genuína; nunca
  marcar `verified = true` artificialmente)
- **Pós-provisionamento:** verificar no módulo "Administradores" (hoje
  `AdminAdminsPlaceholder`, pendência declarada) e registrar a criação no
  `audit_log` conforme a seção 4

Enquanto isso não acontecer, o módulo de administradores permanece pendência
declarada na interface — nada é simulado.

## Resumo

| Item                                          | Coleção/endpoint proposto                           | Frontend hoje                        |
| --------------------------------------------- | --------------------------------------------------- | ------------------------------------ |
| Marketing                                     | `marketing_campaigns`                               | Pendência declarada                  |
| Suporte                                       | `support_tickets` + `support_messages`              | Pendência declarada                  |
| Configurações                                 | `platform_settings`                                 | Pendência declarada                  |
| Convites                                      | hooks `/borali/admin/invites*` + `admin_invites`    | Pendência declarada                  |
| Clientes                                      | exceção de regra `users` + hooks suspend/reactivate | Pendência declarada                  |
| Registrar pagamento                           | condicionado à regra `update` de `merchant_dues`    | Leitura operacional                  |
| Provisionamento Ricardo Barbosa (admin geral) | criação manual no painel Skip Cloud                 | Fora da interface — pendência manual |
