const { copyFileSync, mkdtempSync, readdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const source = join(__dirname, '../../pocketbase/migrations')
const destination = mkdtempSync(join(tmpdir(), 'borali-migrations-'))
for (const name of readdirSync(source).filter((file) => file.endsWith('.js'))) {
  const target = join(destination, name)
  copyFileSync(join(source, name), target)
}

console.log(destination)
