/**
 * Runner mínimo: cada cenário é uma função que retorna { pass, evidence }.
 * A suíte imprime PASS/FAIL por cenário com evidência (HTTP, esperado vs
 * recebido) e devolve exit code 0 (todos PASS) ou 1 (algum FAIL).
 */

const results = []

function register(id, title, fn) {
  results.push({ id, title, fn })
}

async function runAll() {
  let passCount = 0
  for (const r of results) {
    let pass = false
    let evidence = ''
    try {
      const out = await r.fn()
      pass = !!out.pass
      evidence = out.evidence || ''
    } catch (err) {
      pass = false
      evidence = 'EXCEÇÃO: ' + (err && err.message ? err.message : String(err))
    }
    if (pass) passCount++
    const mark = pass ? 'PASS' : 'FAIL'
    console.log('[' + mark + '] ' + r.id + ' — ' + r.title)
    console.log('       evidência: ' + evidence)
  }
  console.log('')
  console.log('RESUMO: ' + passCount + '/' + results.length + ' cenários PASS')
  return passCount === results.length
}

module.exports = { register, runAll }
