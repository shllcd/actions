import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { die, isMain, value } from './io.mjs'
import { isReleaseNumber } from './version.mjs'

const GIT_STATUS = ['status', '--porcelain', '-z', '--untracked-files=all']
const PORCELAIN_PREFIX = 'XY '.length

export function latestTag(prefix) {
  let tags = ''
  try {
    tags = execFileSync('git', ['tag', '--list', `${prefix}*`, '--sort=-v:refname'], { encoding: 'utf8' })
  } catch {
    die('git tag failed: release without source needs a git checkout')
  }
  const versions = tags.split('\n').map((tag) => tag.slice(prefix.length))
  return versions.find(isReleaseNumber) ?? '0.0.0'
}

export function snapshotWorktree() {
  if (!isRepo()) return null
  try {
    return statusLines()
  } catch (error) {
    die(`git status failed: ${error.message}`)
  }
}

export function changedFiles(snapshot) {
  const before = new Set(snapshot)
  return statusLines().filter((file) => !before.has(file))
}

export function refreshCargoLock(dir = '.') {
  if (!hasCargoLock(dir)) return
  execFileSync('cargo', ['metadata', '--format-version', '1'], {
    cwd: dir,
    stdio: ['ignore', 'ignore', 'inherit'],
  })
}

function isRepo() {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function hasCargoLock(dir) {
  let current = resolve(dir)
  for (;;) {
    const manifest = join(current, 'Cargo.toml')
    const lock = join(current, 'Cargo.lock')
    if (existsSync(manifest) && existsSync(lock)) return true
    const parent = dirname(current)
    if (parent === current) return false
    current = parent
  }
}

function statusLines() {
  const entries = execFileSync('git', GIT_STATUS, { encoding: 'utf8' }).split('\0')
  const paths = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry) continue
    const status = entry.slice(0, 2)
    paths.push(entry.slice(PORCELAIN_PREFIX))
    if (status.includes('R') || status.includes('C')) i += 1
  }
  return paths.sort()
}

if (isMain(import.meta.url)) refreshCargoLock(value('lock-dir', '.'))
