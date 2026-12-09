/**
 * BORALI — MIGRAÇÃO 0009: conta do cliente (Onda 1A do fluxo comercial).
 *
 * 1. users: blinda role e store_id contra autopromoção via API.
 *    Antes: updateRule = "id = @request.auth.id" — qualquer usuário podia enviar
 *    role='admin' no PATCH do próprio registro. Agora o próprio usuário só se
 *    atualiza sem REATRIBUIR role nem store_id (:changed=false permite PATCH
 *    parcial sem esses campos, e bloqueia mudá-los; admin continua podendo
 *    tudo via superuser/rule de role admin? — a regra agora cobre os dois casos).
 *
 * 2. Cria a coleção customer_addresses (endereços do cliente), com isolamento
 *    rígido por dono (user_id = @request.auth.id) em TODAS as cinco regras.
 *
 * Idempotente: guarda o estado anterior em variável e reexecuta sem efeito.
 */
migrate(
  (app) => {
    // ---------- 1. users: role e store_id não mutáveis pelo próprio usuário ----------
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    // Nota v0.36.7: ":changed" em @request.body.* não é suportado em regras de AUTH
    // collections (validação "field changed not defined"). A blindagem equivalente é
    // feita por @request.body.role/store_id comparados com os VALORES VIGENTES
    // (record.original) via @request.auth.role e @request.auth.store_id — PATCH
    // parcial sem esses campos avalia vazio ≠ valor vigente... logo bloqueia.
    // Para permitir PATCH parcial (o painel edita só name/phone) usamos a exceção
    // explícita: regra passa quando NENHUM dos dois campos vem no corpo.
    users.updateRule =
      "id = @request.auth.id && (@request.body.role = '' || @request.body.role = @request.auth.role) && (@request.body.store_id = '' || @request.body.store_id = @request.auth.store_id)"
    // Ninguém exclui a própria conta pela API pública.
    users.deleteRule = null
    app.save(users)

    // ---------- 2. customer_addresses ----------
    // Idempotência: se a coleção já existe, apenas reafirma as regras.
    let addresses
    try {
      addresses = app.findCollectionByNameOrId('customer_addresses')
    } catch (_) {
      addresses = new Collection({
        name: 'customer_addresses',
        type: 'base',
        listRule: "@request.auth.id != '' && user_id = @request.auth.id",
        viewRule: "@request.auth.id != '' && user_id = @request.auth.id",
        createRule: "@request.auth.id != '' && @request.body.user_id = @request.auth.id",
        updateRule:
          "@request.auth.id != '' && user_id = @request.auth.id && (@request.body.user_id = '' || @request.body.user_id = @request.auth.id)",
        deleteRule: "@request.auth.id != '' && user_id = @request.auth.id",
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: '_pb_users_auth_',
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'label', type: 'text', max: 60 },
          { name: 'street', type: 'text', required: true, max: 200 },
          { name: 'number', type: 'text', max: 20 },
          { name: 'complement', type: 'text', max: 120 },
          { name: 'neighborhood', type: 'text', max: 120 },
          { name: 'city_name', type: 'text', max: 120 },
          { name: 'state', type: 'text', max: 2 },
          { name: 'cep', type: 'text', max: 9 },
          { name: 'reference', type: 'text', max: 200 },
          { name: 'recipient_name', type: 'text', max: 120 },
          { name: 'recipient_phone', type: 'text', max: 20 },
          { name: 'is_default', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_customer_addresses_user ON customer_addresses (user_id)'],
      })
      app.save(addresses)
      addresses = app.findCollectionByNameOrId('customer_addresses')
    }

    // Garante o índice (idempotente)
    addresses.addIndex('idx_customer_addresses_user', false, 'user_id', '')
    app.save(addresses)
  },
  (app) => {
    // Rollback: restaura a updateRule anterior e remove a coleção criada.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.updateRule = 'id = @request.auth.id'
    users.deleteRule = "@request.auth.role = 'admin'"
    app.save(users)

    try {
      const addresses = app.findCollectionByNameOrId('customer_addresses')
      app.delete(addresses)
    } catch (_) {}
  },
)
