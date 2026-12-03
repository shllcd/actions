import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { isMain } from './io.mjs'

const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
]

export function detectManager(dir = process.cwd()) {
  let current = resolve(dir)
  for (;;) {
    for (const [lockfile, manager] of LOCKFILES) {
      if (existsSync(join(current, lockfile))) return manager
    }
    const parent = dirname(current)
    if (parent === current) return 'npm'
    current = parent
  }
}

if (isMain(import.meta.url)) console.log(detectManager())
