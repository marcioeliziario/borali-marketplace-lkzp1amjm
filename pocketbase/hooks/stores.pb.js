// Os lojistas mantêm a edição da própria loja. Aprovação e suspensão são administrativas.
onRecordUpdateRequest((e) => {
  if (e.auth?.getString('role') === 'merchant') {
    const original = e.record.original()
    if (
      e.record.getString('status') !== original.getString('status') ||
      e.record.getBool('is_active') !== original.getBool('is_active')
    ) {
      throw new ForbiddenError('A operação de ativação ou status da loja exige um administrador.')
    }
  }
  e.next()
}, 'stores')
