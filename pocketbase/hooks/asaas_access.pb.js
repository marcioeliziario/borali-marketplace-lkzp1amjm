// As ações de pagamento, leitura e conclusão de pedidos anteriores permanecem disponíveis.
for (const bind of [onRecordCreateRequest, onRecordUpdateRequest, onRecordDeleteRequest]) {
  bind(
    (e) => {
      if (
        $os.getenv('BORALI_ASAAS_MODE') === 'sandbox' &&
        e.auth &&
        e.auth.getString('role') === 'merchant'
      ) {
        const store = e.auth.getString('store_id')
        const target =
          e.record.collection().name === 'stores' ? e.record.id : e.record.getString('store_id')
        if (!store || target !== store) throw new ForbiddenError('Loja inválida')
        require(__hooks + '/borali-access.js').guard(e.app, store)
      }
      e.next()
    },
    'products',
    'stores',
    'store_settings',
  )
}
