/**
 * BORALI — Ciclo de vida das MENSALIDADES dos lojistas (Prioridade 2 —
 * gestão MANUAL, sem Mercado Pago/MJ Digital Pay).
 *
 * O que este hook faz:
 *  1. CRON diário 06:12 UTC (03:12 America/Santarem) — varre merchant_dues:
 *     - isenta / paga: NUNCA reclassificadas pelo cron;
 *     - a_pagar: vencimento no futuro ou hoje;
 *     - carencia: 3 dias completos após o vencimento (due+1..due+3);
 *     - bloqueada: após a carência (due+4 em diante) — LOJA BLOQUEADA;
 *     - transições importantes e o resumo do dia vão para audit_log
 *       (1x por dia — NUNCA a cada minuto).
 *     Avisos de 5 e 1 dias de antecedência são calculados no painel a partir
 *     de due_date (sem poluir audit_log).
 *  2. BLOQUEIO server-side de novo pedido: onRecordCreateRequest em 'orders'
 *     rejeita com 403 se a loja tem mensalidade 'bloqueada' — não é só o
 *     botão do frontend.
 *  3. REATIVAÇÃO IMEDIATA: ao registrar pagamento (paid_at) o status vira
 *     'paga' no ato — a loja volta a receber pedidos sem esperar o cron.
 *
 * IMPORTANTE (JSVM do PocketBase): callbacks rodam em VM separada — TODAS as
 * funções e variáveis usadas dentro de um callback estão declaradas INLINE
 * nele (a plataforma rejeita referências a declarações de top-level).
 */

// ---------------------------------------------------------------------------
// 1) CRON diário — 06:12 UTC = 03:12 America/Santarem (1x por dia)
// ---------------------------------------------------------------------------

cronAdd('borali-dues-cycle', '12 6 * * *', () => {
  // America/Santarem = UTC-3 fixo (sem horário de verão)
  const todayStr = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)

  const toDateStr = (v) => {
    if (!v) return ''
    try {
      if (typeof v === 'string') return v.slice(0, 10)
      return new Date(v).toISOString().slice(0, 10)
    } catch (_) {
      return ''
    }
  }

  const daysBetween = (a, b) => {
    const da = new Date(a + 'T00:00:00Z').getTime()
    const db = new Date(b + 'T00:00:00Z').getTime()
    return Math.round((da - db) / 86400000)
  }

  const dueAudit = (action, rec, details) => {
    try {
      const c = $app.findCollectionByNameOrId('audit_log')
      const log = new Record(c)
      log.set('action', action)
      log.set('resource', 'merchant_dues')
      log.set('resource_id', rec.get('id'))
      log.set('user_email', 'system@dues-cycle')
      log.set('user_role', 'system')
      log.set('details', details || {})
      $app.save(log)
    } catch (err) {
      console.log('dues-cycle: falha ao gravar audit_log: ' + err)
    }
  }

  const counts = {}
  try {
    // isentas ficam fora; pagas são mantidas (recomputeOne ignora)
    const recs = $app.findRecordsByFilter('merchant_dues', 'is_exempt = false', '', 0, 0)
    for (const rec of recs) {
      const before = rec.getString('status')
      if (before === 'paga' || before === 'isenta') continue

      const dueStr = toDateStr(rec.get('due_date'))
      if (!dueStr) continue
      const diff = daysBetween(dueStr, todayStr) // >0 futuro; 0 hoje; <0 passado

      let next = before
      if (diff >= 0) {
        next = 'a_pagar' // vence hoje ou no futuro
      } else if (diff >= -3) {
        next = 'carencia' // 3 dias completos após o vencimento (due+1..due+3)
      } else {
        next = 'bloqueada' // após a carência — loja bloqueada
      }

      if (next === before) continue
      rec.set('status', next)
      $app.save(rec)
      counts[next] = (counts[next] || 0) + 1

      // Transições importantes → audit_log (o resumo diário também vai)
      if (next === 'carencia' || next === 'bloqueada') {
        dueAudit('dues.' + next, rec, {
          reference_month: rec.getString('reference_month'),
          due_date: dueStr,
          store_id: rec.getString('store_id'),
          previous_status: before,
        })
      }
    }

    // Resumo do dia (1 linha, não 1 por item)
    try {
      const c = $app.findCollectionByNameOrId('audit_log')
      const log = new Record(c)
      log.set('action', 'dues.cycle.daily')
      log.set('resource', 'merchant_dues')
      log.set('resource_id', todayStr)
      log.set('user_email', 'system@dues-cycle')
      log.set('user_role', 'system')
      log.set('details', counts)
      $app.save(log)
    } catch (err) {
      console.log('dues-cycle: falha ao gravar resumo: ' + err)
    }
  } catch (err) {
    console.log('dues-cycle recomputeDues erro: ' + err)
  }
})

// ---------------------------------------------------------------------------
// 2) BLOQUEIO server-side de novo pedido para loja com mensalidade bloqueada
// ---------------------------------------------------------------------------

onRecordCreateRequest((e) => {
  const info = e.requestInfo() // MÉTODO do RequestEvent (PB v0.36+)
  const body = (info && info.body) || {}
  const storeId = body.store_id || ''
  if (!storeId) {
    e.next()
    return
  }

  let blocked = false
  try {
    const recs = $app.findRecordsByFilter(
      'merchant_dues',
      "store_id = '" + String(storeId).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'",
      '',
      0,
      0,
      null,
    )
    const commercialDay = (value) => {
      const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
      return Number.isFinite(ms) ? new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10) : ''
    }
    const today = commercialDay(Date.now())
    const dayNumber = (s) => new Date(s + 'T00:00:00Z').getTime()
    for (const due of recs || []) {
      const status = due.getString('status')
      if (due.getBool('is_exempt') || status === 'paga' || status === 'isenta') continue
      if (status === 'bloqueada') {
        blocked = true
        break
      }
      const dueDay = commercialDay(due.get('due_date'))
      if (dueDay && today && dayNumber(today) - dayNumber(dueDay) >= 4 * 86400000) {
        blocked = true
        break
      }
    }
  } catch (err) {
    // Falha ao consultar: não bloqueia (não derruba o comércio por erro nosso)
    console.log('dues-cycle storeHasBlockedDues erro: ' + err)
    blocked = false
  }

  if (blocked) {
    return e.json(403, {
      code: 403,
      message:
        'Estabelecimento bloqueado por inadimplência — não recebe novos pedidos. Regularize a mensalidade para reabrir.',
    })
  }
  e.next()
}, 'orders')

// ---------------------------------------------------------------------------
// 3) REATIVAÇÃO IMEDIATA + auditoria de status no update (só admin passa —
//    a updateRule da coleção já exige admin; reforçamos aqui)
// ---------------------------------------------------------------------------

onRecordUpdateRequest((e) => {
  const info = e.requestInfo() // MÉTODO do RequestEvent (PB v0.36+)
  const auth = e.auth || (info && info.auth) || null
  const role = auth ? auth.getString('role') : ''
  const isSuperuser = typeof e.hasSuperuserAuth === 'function' && e.hasSuperuserAuth()

  if (role !== 'admin' && !isSuperuser) {
    return e.json(403, { code: 403, message: 'Apenas admin altera mensalidades.' })
  }

  const toDateStr = (v) => {
    if (!v) return ''
    try {
      if (typeof v === 'string') return v.slice(0, 10)
      return new Date(v).toISOString().slice(0, 10)
    } catch (_) {
      return ''
    }
  }

  const dueAuditLocal = (action, rec, details) => {
    try {
      const c = $app.findCollectionByNameOrId('audit_log')
      const log = new Record(c)
      log.set('action', action)
      log.set('resource', 'merchant_dues')
      log.set('resource_id', rec.get('id'))
      log.set('user_email', auth ? auth.getString('email') : '')
      log.set('user_role', role)
      log.set('details', details || {})
      $app.save(log)
    } catch (err) {
      console.log('dues-cycle: falha ao gravar audit_log (update): ' + err)
    }
  }

  const before = e.record.original().getString('status')
  const paidAt = e.record.get('paid_at')

  // Reativação IMEDIATA: pagamento registrado → status 'paga' no ato,
  // sem esperar o cron do dia seguinte.
  if (paidAt && before !== 'paga') {
    e.record.set('status', 'paga')
  }

  const after = e.record.getString('status')
  if (before !== after) {
    dueAuditLocal('dues.status_changed', e.record, {
      previous_status: before,
      new_status: after,
      by_email: auth ? auth.getString('email') : '',
      by_user_id: auth ? auth.get('id') : '',
      payment_registered: !!(paidAt && before !== 'paga'),
    })
  }
  e.next()
}, 'merchant_dues')

// ---------------------------------------------------------------------------
// 4) Auditoria de criação (quem criou a mensalidade)
// ---------------------------------------------------------------------------

onRecordCreateRequest((e) => {
  const info = e.requestInfo() // MÉTODO do RequestEvent (PB v0.36+)
  const auth = e.auth || (info && info.auth) || null

  const toDateStr = (v) => {
    if (!v) return ''
    try {
      if (typeof v === 'string') return v.slice(0, 10)
      return new Date(v).toISOString().slice(0, 10)
    } catch (_) {
      return ''
    }
  }

  try {
    const c = $app.findCollectionByNameOrId('audit_log')
    const log = new Record(c)
    log.set('action', 'dues.created')
    log.set('resource', 'merchant_dues')
    log.set('resource_id', e.record.get('id'))
    log.set('user_email', auth ? auth.getString('email') : '')
    log.set('user_role', auth ? auth.getString('role') : 'anon')
    log.set('details', {
      by_email: auth ? auth.getString('email') : '',
      reference_month: e.record.getString('reference_month'),
      amount: e.record.get('amount'),
      due_date: toDateStr(e.record.get('due_date')),
    })
    $app.save(log)
  } catch (err) {
    console.log('dues-cycle: falha ao gravar audit_log (create): ' + err)
  }
  e.next()
}, 'merchant_dues')
