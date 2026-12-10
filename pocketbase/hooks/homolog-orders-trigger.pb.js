/**
 * TEMPORÁRIO — disparo ÚNICO do probe de homologação de pedidos (Onda 2A).
 * Agenda-se ~2 min após o deploy, chama a rota do probe via HTTP (mesma
 * instância), remove a si mesmo do agendador (cronRemove) e fica registrado
 * no stream crons. NÃO permanece: o arquivo é excluído do projeto após o run.
 */
cronAdd('borali-homolog-orders-trigger', '* * * * *', () => {
  cronRemove('borali-homolog-orders-trigger')
  try {
    const res = $http.send({
      url: 'https://borali-marketplace-4248f.shrd01.internal.goskip.dev/backend/v1/borali/homolog/orders/run',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 120,
      body: '{}',
    })
    console.log(
      '[HOMOLOG-TRIGGER] status=' +
        res.statusCode +
        ' body=' +
        String(res.body || '').slice(0, 300),
    )
  } catch (err) {
    console.log('[HOMOLOG-TRIGGER] falhou: ' + err)
  }
})
