/**
 * BORALI — Migração 0011: mensalidades MANUAIS dos lojistas (Prioridade 2 —
 * "Simplificação dos pagamentos"). SEM integração Mercado Pago/MJ Digital Pay:
 * pagamento registrado manualmente pelo admin; o link Pix externo é apenas um
 * texto/URL cadastrável pelo admin (o lojista só lê).
 *
 * Ciclo de vida (timezone America/Santarem, aplicada pelo hook dues-cycle):
 *   a_pagar → vencida (após due_date) → carencia (3 dias completos) → bloqueada
 *   paga (admin registra) → reativação IMEDIATA; isenta = isenção administrativa.
 *
 * Regras de segurança (validadas no backend, não no frontend):
 *   - SOMENTE admin (role='admin' via @request.auth) cria/edita/exclui;
 *   - o lojista autenticado lista/vê APENAS as mensalidades da PRÓPRIA loja
 *     (comparação contra @request.auth.store_id) — nunca altera nada;
 *   - anônimo: nada.
 */
migrate(
  (app) => {
    const storesId = app.findCollectionByNameOrId('stores').id

    const collection = new Collection({
      name: 'merchant_dues',
      type: 'base',
      listRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && store_id = @request.auth.store_id)",
      viewRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && store_id = @request.auth.store_id)",
      createRule: "@request.auth.role = 'admin'",
      updateRule: "@request.auth.role = 'admin'",
      deleteRule: "@request.auth.role = 'admin'",
      fields: [
        {
          name: 'store_id',
          type: 'relation',
          required: true,
          collectionId: storesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        // Mês de referência "AAAA-MM" (texto, único por loja)
        { name: 'reference_month', type: 'text', required: true, min: 7, max: 7 },
        { name: 'amount', type: 'number', required: false, min: 0 },
        { name: 'due_date', type: 'date', required: true },
        { name: 'paid_at', type: 'date' },
        // pix | dinheiro | transferencia | outro
        {
          name: 'payment_method',
          type: 'select',
          maxSelect: 1,
          values: ['pix', 'dinheiro', 'transferencia', 'outro'],
        },
        // Comprovante/observação do pagamento manual (texto)
        { name: 'payment_note', type: 'text', max: 1000 },
        // Link externo de pagamento Pix (Mercado Pago etc.) configurado pelo admin
        { name: 'external_pix_url', type: 'url' },
        // a_pagar | paga | vencida | carencia | bloqueada | isenta
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['a_pagar', 'paga', 'vencida', 'carencia', 'bloqueada', 'isenta'],
        },
        // Isenção administrativa (gratuidade)
        { name: 'is_exempt', type: 'bool' },
        // Motivo da prorrogação excepcional do vencimento (auditoria)
        { name: 'postpone_reason', type: 'text', max: 500 },
        { name: 'notes', type: 'text', max: 1000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_dues_store_month ON merchant_dues (store_id, reference_month)',
        'CREATE INDEX idx_dues_store ON merchant_dues (store_id)',
        'CREATE INDEX idx_dues_status ON merchant_dues (status)',
      ],
    })

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('merchant_dues')
    app.delete(collection)
  },
)
