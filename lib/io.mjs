import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)

export const isMain = (moduleUrl) =>
  Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(moduleUrl)

const opt = (name, fallback = '') => {
  const i = argv.indexOf(`--${name}`)
  if (i === -1) return fallback
  const next = argv[i + 1]
  return next !== undefined && !next.startsWith('--') ? next : true
}

export const value = (name, fallback = '') => {
  const found = opt(name, fallback)
  if (found === true) die(`--${name} needs a value`)
  return found
}

export const flag = (name) => argv.includes(`--${name}`)

export const die = (message) => {
  console.error(`::error::${message}`)
  process.exit(1)
}

export function emit(outputs) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      Object.entries(outputs).map(([key, value]) => outputLine(key, String(value))).join(''),
    )
  }
  console.log(JSON.stringify(outputs, null, 2))
  process.exit(0)
}

function outputLine(key, value) {
  if (!value.includes('\n')) return `${key}=${value}\n`
  const delimiter = `ghadelimiter_${randomUUID()}`
  return `${key}<<${delimiter}\n${value}\n${delimiter}\n`
}
