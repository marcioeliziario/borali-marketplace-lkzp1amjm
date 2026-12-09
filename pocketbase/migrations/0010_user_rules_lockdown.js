// 0010 — Blindagem de users: auto-cadastro anônimo somente como cliente
// e visibilidade restrita ao PRÓPRIO registro (list/view owner-only).
//
// DEFEITO 1 corrigido: createRule era ""/null (superusuários apenas), o que
// bloqueava o "Cadastro de Clientes" da Onda 1A. A regra nova aceita APENAS
// chamadas anônimas que criem conta com role 'customer' e SEM store_id.
// Qualquer tentativa com role admin/merchant/delivery ou store_id preenchido
// é rejeitada pelo próprio PocketBase (a regra só casa com o caso cliente).
//
// DEFEITO 2 corrigido: listRule/viewRule eram "@request.auth.id != ''", que
// deixava qualquer usuário autenticado LISTAR todos os usuários (e-mails,
// telefones, papéis). Passam a exigir id = @request.auth.id — cada usuário
// vê só o próprio registro. Nenhum painel do frontend depende de listar
// terceiros (grep por collection('users') retornou apenas auth/refresh,
// create do cadastro e update do próprio perfil).
//
// adminRule não é alterada (acesso de superusuário é gerenciado à parte).

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('users')

    // DEFEITO 1 — auto-cadastro anônimo permitido SOMENTE como cliente
    col.createRule =
      "@request.auth.id = '' && @request.body.role = 'customer' && (@request.body.store_id = '' || @request.body.store_id = null)"

    // DEFEITO 2 — cada usuário lista/vê apenas o próprio registro
    col.listRule = 'id = @request.auth.id'
    col.viewRule = 'id = @request.auth.id'

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('users')

    // Estado anterior (Onda 1A, migração 0009)
    col.createRule = ''
    col.listRule = "@request.auth.id != ''"
    col.viewRule = "@request.auth.id != ''"

    app.save(col)
  },
)
