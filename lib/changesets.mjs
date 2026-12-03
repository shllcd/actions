import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { die, emit, isMain, value } from './io.mjs'
import { detectManager } from './manager.mjs'
import { readManifest } from './manifest.mjs'
import { firstSection } from './changelog.mjs'

const VERSION_COMMANDS = {
  pnpm: ['pnpm', ['exec', 'changeset', 'version']],
  yarn: ['yarn', ['changeset', 'version']],
  npm: ['npx', ['--no-install', 'changeset', 'version']],
}

export function applyChangesets({ manager }) {
  const resolved = manager === 'auto' ? detectManager() : manager
  const command = VERSION_COMMANDS[resolved]
  if (!command) die(`unknown manager "${manager}": auto, npm, pnpm or yarn`)
  try {
    execFileSync(command[0], command[1], { stdio: 'inherit' })
  } catch {
    die('changeset version failed, see its output above')
  }
}

export function readChangesets(packageDir) {
  const version = readManifest(packageDir).version
  if (!version) die(`${join(packageDir, 'package.json')} has no version`)

  const changelog = join(packageDir, 'CHANGELOG.md')
  let notes = ''
  if (existsSync(changelog)) notes = firstSection(readFileSync(changelog, 'utf8'))
  return { version, notes }
}

if (isMain(import.meta.url)) {
  const { version, notes } = readChangesets(value('package', '.'))
  emit({ version, previous: '', bump: 'changesets', notes })
}
