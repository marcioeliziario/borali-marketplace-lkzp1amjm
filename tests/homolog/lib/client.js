/**
 * Cliente HTTP puro (fetch nativo do Node >= 18) para a suíte de homologação
 * EXTERNA do Borali. Sem dependências, sem PocketBase SDK, sem JSVM.
 */

class HttpError extends Error {
  constructor(status, data, message) {
    super(message || 'HTTP ' + status)
    this.status = status
    this.data = data
  }
}

function baseUrl() {
  const url = process.env.PB_URL
  if (!url) {
    console.error(
      'ERRO: defina PB_URL (ex.: http://127.0.0.1:8090) — NUNCA aponte para produção.',
    )
    process.exit(1)
  }
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('PB_URL deve apontar para uma origem HTTP num IP de loopback.')
  }
  return parsed.origin
}

function requireAdminEnv() {
  const email = process.env.PB_ADMIN_EMAIL
  const password = process.env.PB_ADMIN_PASSWORD
  if (!email || !password) {
    console.error(
      'ERRO: defina PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD (superusuário do PocketBase LOCAL de teste).',
    )
    process.exit(1)
  }
  return { email, password }
}

async function request(method, path, { token, adminToken, body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (adminToken) headers.Authorization = adminToken
  else if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(baseUrl() + path, {
    method,
    redirect: 'error',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data = null
  try {
    data = await res.json()
  } catch (_) {
    data = null
  }
  return { status: res.status, data, error: data && data.message ? data.message : '' }
}

/** Tenta login de superusuário nas duas APIs ( PocketBase <= 0.22 e >= 0.23 ). */
async function adminAuth() {
  const { email, password } = requireAdminEnv()
  const body = { identity: email, password }
  let res = await request('POST', '/api/collections/_superusers/auth-with-password', { body })
  if (res.status !== 200 || !res.data || !res.data.token) {
    res = await request('POST', '/api/admins/auth-with-password', { body })
  }
  if (res.status !== 200 || !res.data || !res.data.token) {
    console.error('ERRO: login de admin falhou (' + res.status + ') ' + res.error)
    process.exit(1)
  }
  return res.data.token
}

/** Login pelo fluxo HTTP OFICIAL de usuários (nunca token do JSVM). */
async function userAuth(email, password) {
  const res = await request('POST', '/api/collections/users/auth-with-password', {
    body: { identity: email, password },
  })
  if (res.status !== 200 || !res.data || !res.data.token) {
    throw new HttpError(res.status, res.data, 'login falhou para ' + email + ': ' + res.error)
  }
  return { token: res.data.token, user: res.data.record }
}

module.exports = { baseUrl, adminAuth, userAuth, request, HttpError }
