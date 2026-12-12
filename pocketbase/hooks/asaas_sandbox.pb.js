// A única entrada do provedor é a API Sandbox. Nenhuma operação incide sobre vendas.
routerAdd('POST', '/backend/v1/asaas/borali/{action}', (e) => {
  const env = (name) => $os.getenv('BORALI_ASAAS_' + name)
  const reply = (code, state) => e.json(code, { state })
  if (env('MODE') !== 'sandbox') return reply(404, 'disabled')
  const db = e.app
  const access = require(__hooks + '/borali-access.js')
  const action = e.request.pathValue('action')
  const webhook = action === 'webhook'
  const key = env('KEY'),
    secret = env('WEBHOOK_TOKEN')
  const ready = secret.length >= 32 && secret.length <= 255 && secret !== key
  if (webhook) {
    if (!ready || !$security.equal(secret, e.request.header.get('asaas-access-token') || ''))
      return reply(401, 'unauthorized')
  } else if (
    !e.auth ||
    e.auth.collection().name !== 'users' ||
    !['admin', 'merchant'].includes(e.auth.getString('role'))
  )
    return reply(403, 'forbidden')
  const body = e.requestInfo().body || {}
  const today = access.today()
  const month = today.slice(0, 7)
  const validSub = (id) => typeof id === 'string' && /^sub_[\w-]+$/.test(id)
  const validCustomer = (id) => typeof id === 'string' && /^cus_[\w-]+$/.test(id)

  const parse = (r) => JSON.parse(r.getString('snapshot'))
  function check(condition) {
    if (!condition) throw Error('reconcile')
  }
  function api(path, method = 'GET', payload) {
    const res = $http.send({
      url: 'https://api-sandbox.asaas.com/v3/' + path,
      method,
      headers: {
        access_token: key,
        'Content-Type': 'application/json',
        'User-Agent': 'Borali-Sandbox/1.0',
      },
      body: payload ? JSON.stringify(payload) : '',
      timeout: 8,
    })
    // A exclusão pode tornar a consulta por ID indisponível. Não liberar acesso
    // com a fotografia antiga enquanto o vínculo não puder ser comprovado.
    if (method === 'GET' && res.statusCode === 404 && /^subscriptions\/sub_[\w-]+$/.test(path))
      return null
    check(res.statusCode >= 200 && res.statusCode < 300 && res.json)
    return res.json
  }
  function list(path) {
    const rows = []
    for (let page = 0; page < 10; page++) {
      const result = api(
        path + (path.includes('?') ? '&' : '?') + 'limit=100&offset=' + rows.length,
      )
      check(Array.isArray(result.data))
      rows.push(...result.data)
      if (result.hasMore === false) return rows
      check(result.hasMore === true && result.data.length > 0)
    }
    throw Error('incomplete')
  }
  let subject, eventId
  const seen = (app) =>
    app.findRecordsByFilter('asaas_events', 'event_id={:eventId}', '', 1, 0, { eventId }).length > 0
  try {
    const cycles = Object.keys(access.months)
    const prices = {}
    const rows = db.findRecordsByFilter('borali_prices', '', '', 0, 0)
    for (const row of rows) prices[row.getString('cycle')] = row.getInt('cents')
    if (['metrics', 'prices'].includes(action)) {
      if (e.auth.getString('role') !== 'admin') return reply(403, 'forbidden')
      if (action === 'prices') {
        if (!cycles.every((c) => Number.isSafeInteger(body.prices?.[c]) && body.prices[c] > 0))
          return reply(400, 'invalid_price')
        db.runInTransaction((tx) => {
          for (const row of rows) {
            const cycle = row.getString('cycle')
            prices[cycle] = body.prices[cycle]
            row.set('cents', prices[cycle])
            tx.save(row)
          }
        })
      }
      let annual = 0
      for (const link of db.findRecordsByFilter('asaas_sandbox', '', '', 0, 0)) {
        const contract = parse(link)
        if (
          contract.state === 'linked' &&
          contract.status === 'ACTIVE' &&
          access.paidUntil(contract, today) > today
        )
          annual += contract.cents * (12 / access.months[contract.cycle || 'MONTHLY'])
      }
      return e.json(200, { prices, mrr: Math.round(annual / 12), arr: annual })
    }
    const selected = body.cycle || 'MONTHLY'
    if (!webhook && !cycles.includes(selected)) return reply(400, 'invalid_cycle')
    const price = prices[selected]
    if (webhook) {
      eventId = body.id
      if (
        typeof eventId !== 'string' ||
        !eventId ||
        eventId.length > 200 ||
        typeof body.event !== 'string'
      )
        return reply(400, 'invalid_event')
      if (seen(db)) return reply(200, 'duplicate')
      const id = body.event.startsWith('PAYMENT_')
        ? body.payment?.subscription
        : body.event.startsWith('SUBSCRIPTION_')
          ? body.subscription?.id
          : null
      if (!validSub(id)) return reply(200, 'ignored')
      const record = db.findRecordsByFilter('asaas_sandbox', 'subscription_id={:id}', '', 1, 0, {
        id,
      })[0]
      if (!record) return reply(200, 'ignored')
      subject = record.getString('subject')
      check(parse(record).id === id)
    } else {
      if (!['status', 'sync', 'subscribe', 'cancel', 'reactivate', 'change'].includes(action))
        return reply(404, 'unknown')
      const admin = e.auth.getString('role') === 'admin'
      subject = admin ? body.storeId : e.auth.getString('store_id')
      if (
        !/^[a-zA-Z0-9]{15}$/.test(subject) ||
        (!admin && body.storeId && body.storeId !== subject)
      )
        return reply(403, 'forbidden')
    }
    const store = db.findRecordById('stores', subject)
    const ref = 'borali:' + subject
    let record = access.link(db, subject)
    let revision = record ? record.getInt('version_no') : 0
    let s = record ? parse(record) : { state: 'unlinked', cents: price, cycle: selected }
    s.cycle = s.cycle || 'MONTHLY'
    const view = () => {
      const entitlement = access.entitlement(db, subject)
      return e.json(200, {
        state: s.state,
        entitlement,
        allowed: access.allowed(entitlement),
        amountCents: s.cents || null,
        cycle: s.cycle,
        prices,
        paidUntil: access.paidUntil(s, today),
        periods: s.periods || [],
        invoice: s.invoice || '',
        subscriptionStatus: s.status || '',
      })
    }
    if (action === 'status' || (!record && action === 'sync')) return view()
    if (!key.startsWith('$aact_hmlg_') || !ready) return reply(503, 'configuration_pending')
    if (!Number.isSafeInteger(s.cents) || s.cents <= 0) return reply(409, 'price_pending')
    let cents = s.cents
    const due = (m) => access.due(db, subject, m)
    const current = due(month)
    function eligible(d) {
      return (
        d &&
        !d.getBool('is_exempt') &&
        d.getString('status') === 'a_pagar' &&
        !d.getString('paid_at') &&
        Math.round(d.getFloat('amount') * 100) === cents &&
        d.getString('due_date').slice(0, 10) >= today &&
        d.getString('due_date').slice(0, 7) === d.getString('reference_month')
      )
    }
    // Reserva e projeção com controle de versão. Nunca segurar SQLite durante HTTP.
    function save(tx) {
      const row = access.link(tx, subject)
      check(row ? record && row.getInt('version_no') === revision : !record)
      record = row || new Record(tx.findCollectionByNameOrId('asaas_sandbox'))
      record.set('subject', subject)
      record.set('customer_id', s.customer || '')
      record.set('subscription_id', s.id || '')
      record.set('snapshot', JSON.stringify(s))
      record.set('version_no', ++revision)
      tx.save(record)
    }
    const persist = () => db.runInTransaction((tx) => save(tx))
    if (action === 'subscribe' && body.expectedCents !== undefined && price !== body.expectedCents)
      return reply(409, 'price_pending')
    if (!s.id) {
      if (!['subscribe', 'sync'].includes(action)) return reply(409, 'unlinked')
      if (
        action === 'subscribe' &&
        ((current &&
          (!eligible(current) || current.getString('due_date').slice(0, 10) !== today)) ||
          price !== cents ||
          selected !== s.cycle)
      )
        return reply(409, 'due_pending')
      if (
        action === 'subscribe' &&
        (store.getString('status') !== 'approved' || !store.getBool('is_active'))
      )
        return reply(403, 'forbidden')
      if (!s.customer) {
        const matches = list('customers?externalReference=' + encodeURIComponent(ref))
        check(matches.length <= 1)
        if (matches.length) s.customer = matches[0].id
        else {
          if (record || action !== 'subscribe') return reply(409, 'reconcile')
          const doc = JSON.parse(env('TEST_DOCUMENTS') || '{}')[subject]
          if (typeof doc !== 'string' || !/^([0-9]{11}|[0-9]{14})$/.test(doc))
            return reply(409, 'document_pending')
          s.state = 'creating_customer'
          persist()
          s.customer = api('customers', 'POST', {
            name: 'TESTE Borali ' + subject,
            cpfCnpj: doc,
            externalReference: ref,
            notificationDisabled: true,
          }).id
        }
        check(validCustomer(s.customer))
        const customer = api('customers/' + s.customer)
        check(
          customer.id === s.customer &&
            customer.externalReference === ref &&
            customer.notificationDisabled === true &&
            !customer.deleted,
        )
        s.state = 'customer_ready'
        persist()
      }
      check(validCustomer(s.customer))
      const subscriptions = list('subscriptions?customer=' + s.customer)
      const matching = subscriptions.filter((item) => item.externalReference === ref)
      check(matching.length <= 1)
      if (matching.length) s.id = matching[0].id
      else {
        if (s.state !== 'customer_ready') return reply(409, 'reconcile')
        if (action !== 'subscribe') return view()
        if (subscriptions.length) return reply(409, 'existing_subscription')
        s.state = 'creating_subscription'
        persist()
        s.id = api('subscriptions', 'POST', {
          customer: s.customer,
          externalReference: ref,
          cycle: s.cycle,
          billingType: 'CREDIT_CARD',
          value: cents / 100,
          nextDueDate: today,
          description: 'Borali Sandbox',
        }).id
      }
    }
    check(validSub(s.id) && validCustomer(s.customer))
    const path = 'subscriptions/' + s.id
    function read() {
      const sub = api(path)
      if (!sub && record.getString('subscription_id') === s.id) {
        return { deleted: true, status: 'DELETED' }
      }
      if (s.change && sub && sub.cycle === s.change.cycle && sub.value === s.change.cents / 100) {
        s.cycle = s.change.cycle
        cents = s.cents = s.change.cents
        delete s.change
      }
      check(
        sub &&
          sub.id === s.id &&
          sub.externalReference === ref &&
          sub.customer === s.customer &&
          sub.value === cents / 100 &&
          sub.cycle === s.cycle &&
          sub.billingType === 'CREDIT_CARD',
      )
      return sub
    }
    let sub = read()
    if (record.getString('subscription_id') !== s.id) {
      s.state = 'reconcile'
      persist()
    }
    if (action === 'change') {
      const next = access.paidUntil(s, today)
      if (
        !next ||
        next <= today ||
        sub.status !== 'ACTIVE' ||
        s.state !== 'linked' ||
        selected === s.cycle ||
        !Number.isSafeInteger(price) ||
        price <= 0 ||
        body.expectedCents !== price
      )
        return reply(409, 'change_pending')
      const issued = list('payments?subscription=' + s.id)
      if (
        issued.some(
          (p) => p.dueDate >= next || !(s.periods || []).some((old) => old.id === p.id && old.paid),
        ) ||
        due(next.slice(0, 7))
      )
        return reply(409, 'issued')
      s.change = { cycle: selected, cents: price }
      persist()
      api(path, 'PUT', {
        cycle: selected,
        value: price / 100,
        nextDueDate: next,
        updatePendingPayments: false,
      })
      sub = read()
      check(sub.cycle === selected)
    }
    if (action === 'cancel' && sub.status === 'ACTIVE' && !sub.deleted) {
      // Se a resposta do PUT se perder, preservar a restrição até a releitura.
      s.state = 'reconcile'
      persist()
      api(path, 'PUT', { status: 'INACTIVE' })
      sub = read()
      check(sub.status === 'INACTIVE')
    }
    if (action === 'reactivate' && sub.status === 'INACTIVE' && !sub.deleted) {
      if (store.getString('status') !== 'approved' || !store.getBool('is_active'))
        return reply(403, 'forbidden')
      const issued = list('payments?subscription=' + s.id)
      const until = access.paidUntil(s, today)
      const next = until > today ? until : today
      if (issued.some((p) => p.dueDate >= next)) return reply(409, 'next_due_pending')
      api(path, 'PUT', { status: 'ACTIVE', nextDueDate: next })
      sub = read()
      check(sub.status === 'ACTIVE')
    }
    const active = sub.status === 'ACTIVE' && !sub.deleted
    const payments = sub.deleted ? [] : list('payments?subscription=' + s.id)
    let invoice = ''
    const months = {}
    const periods = sub.deleted
      ? s.periods || []
      : payments
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .map((p) => {
            const old = (s.periods || []).find((prev) => prev.id === p.id)
            const amount = old?.cents || cents
            const cycle = old?.cycle || s.cycle
            check(
              p.subscription === s.id &&
                p.customer === s.customer &&
                p.value === amount / 100 &&
                /^pay_[\w-]+$/.test(p.id) &&
                /^\d{4}-\d{2}-\d{2}$/.test(p.dueDate) &&
                new Date(p.dueDate).toISOString().slice(0, 10) === p.dueDate,
            )
            const m = p.dueDate.slice(0, 7)
            check(!months[m])
            months[m] = true
            const review =
              p.deleted || p.chargeback || p.refunds?.length || /REFUND|CHARGEBACK/.test(p.status)
            if (
              !invoice &&
              !review &&
              ['PENDING', 'OVERDUE'].includes(p.status) &&
              /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/.test(p.invoiceUrl || '')
            )
              invoice = p.invoiceUrl
            return {
              month: m,
              cycle,
              cents: amount,
              date: p.dueDate,
              id: p.id,
              status: review ? 'REVIEW' : p.status,
              paid: !review && ['CONFIRMED', 'RECEIVED'].includes(p.status),
            }
          })
    const disputed =
      periods.some((p) => p.status === 'REVIEW') ||
      (s.periods || []).some((old) => old.paid && !periods.some((p) => p.id === old.id && p.paid))
    s = {
      id: s.id,
      customer: s.customer,
      cents,
      cycle: s.cycle,
      change: s.change,
      status: sub.status,
      invoice,
      periods,
      state: sub.deleted ? 'inactive' : disputed ? 'review' : active ? 'linked' : 'inactive',
    }
    db.runInTransaction((tx) => {
      const changes = []
      for (const p of sub.deleted ? [] : periods) {
        let d = access.due(tx, subject, p.month)
        if (!d) {
          d = new Record(tx.findCollectionByNameOrId('merchant_dues'))
          d.set('store_id', subject)
          d.set('reference_month', p.month)
          d.set('due_date', p.date + ' 00:00:00.000Z')
          d.set('amount', p.cents / 100)
          d.set('status', 'a_pagar')
        }
        const note = 'Asaas Sandbox ' + p.id
        if (
          d.getBool('is_exempt') ||
          d.getString('status') === 'isenta' ||
          d.getString('due_date').slice(0, 10) !== p.date ||
          Math.round(d.getFloat('amount') * 100) !== p.cents ||
          ((d.getString('status') === 'paga' || d.getString('paid_at')) &&
            d.getString('payment_note') !== note)
        ) {
          s.state = 'review'
          continue
        }
        if (p.paid && d.getString('status') !== 'paga') {
          d.set('payment_method', 'outro')
          d.set('paid_at', new Date().toISOString())
          d.set('payment_note', note)
          d.set('status', 'paga')
          changes.push(d)
        } else if (!p.paid && d.isNew()) changes.push(d)
      }
      if (s.state !== 'review') for (const d of changes) tx.save(d)
      save(tx)
      if (webhook) {
        const event = new Record(tx.findCollectionByNameOrId('asaas_events'))
        event.set('event_id', eventId)
        event.set('subject', subject)
        tx.save(event)
      }
    })
    return webhook ? reply(200, 'processed') : view()
  } catch (_) {
    if (webhook && eventId && seen(db)) return reply(200, 'duplicate')
    return reply(503, 'reconcile')
  }
})
