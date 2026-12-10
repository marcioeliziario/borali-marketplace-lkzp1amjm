/**
 * TEMPORÁRIO — DISPARADOR do probe de homologação de PEDIDOS (Onda 2A).
 *
 * O probe (homolog-orders.pb.js) agenda um cron autolimpante ~2 min após o
 * deploy, mas o agendador do JSVM nesta instância não dispara o job (o log
 * homolog_orders_probe não aparece e o run não é gravado). Este arquivo usa o
 * MESMO padrão já validado no projeto (borali-cleanup-fatal): cron de 1 minuto
 * que executa UMA vez e se remove.
 *
 * Ele NÃO duplica a lógica: apenas CHAMA a rota de disparo do probe
 * (POST /backend/v1/borali/homolog/orders/run) que executa os 10 cenários
 * server-side com os fixtures sintéticos e grava o resumo em audit_log
 * (action='homolog.orders'), servido por GET .../homolog/orders/results.
 *
 * Será EXCLUÍDO do repositório após o run (padrão dos probes temporários).
 */
cronAdd('borali-orders-run', '* * * * *', () => {
  cronRemove('borali-orders-run')
  try {
    const res = $http.send({
      url:
        (String($os.getenv('VITE_POCKETBASE_URL')) || '').replace(/\/$/, '') +
        '/backend/v1/borali/homolog/orders/run',
      method: 'POST',
      headers: {},
      timeout: 120,
      body: '',
    })
    console.log('[orders-run] disparo concluído: ' + res.statusCode)
  } catch (err) {
    console.log('[orders-run] falha no disparo: ' + err)
  }
})
