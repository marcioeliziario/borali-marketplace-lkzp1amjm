const assert = require('node:assert/strict')
const { copyFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const source = join(__dirname, '../../pocketbase/migrations')
const destination = mkdtempSync(join(tmpdir(), 'borali-migrations-'))
const seeds = ['0004_seed_pilot_data.js', '0006_test_user_v02.js']

for (const name of readdirSync(source).filter((file) => file.endsWith('.js'))) {
  const target = join(destination, name)
  if (seeds.includes(name)) {
    writeFileSync(target, 'migrate(() => {}, () => {})\n')
  } else if (name === '0005_catalog_v02.js') {
    const original = readFileSync(join(source, name), 'utf8')
    const demoStart = original.indexOf('    // 4. Dados demonstrativos')
    const rollback = original.indexOf('  },\n  (app) =>', demoStart)
    assert.ok(demoStart >= 0 && rollback > demoStart, 'Revise a separação de schema e dados demo da 0005')
    writeFileSync(target, original.slice(0, demoStart) + original.slice(rollback))
  } else {
    copyFileSync(join(source, name), target)
  }
}

console.log(destination)
