import { die } from './io.mjs'

const BUMPS = ['major', 'minor', 'patch']
const RELEASE_NUMBER = String.raw`\d+\.\d+\.\d+`
const VERSION = new RegExp(`^${RELEASE_NUMBER}(-[0-9A-Za-z.-]+)?$`)
const NUMBER = new RegExp(`^${RELEASE_NUMBER}$`)
const DATE = /^\d{4}-\d{2}-\d{2}$/

export const isReleaseNumber = (text) => NUMBER.test(text)

export function nextVersion(previous, bump) {
  const [major, minor, patch] = previous.split('.').map(Number)
  if (bump === 'major') {
    if (major === 0) return `0.${minor + 1}.0`
    return `${major + 1}.0.0`
  }
  if (bump === 'minor' || previous === '0.0.0') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

export function checkBump(bump) {
  if (!BUMPS.includes(bump)) die(`unknown bump "${bump}"`)
}

export function checkBumpInput(bump) {
  if (bump !== 'auto') checkBump(bump)
}

export function checkVersion(version) {
  if (!VERSION.test(version)) die(`"${version}" is not a semver version`)
}

export function checkDate(date) {
  if (!DATE.test(date)) die(`"${date}" is not a yyyy-mm-dd date`)
}

export function today() {
  return new Date().toISOString().slice(0, 10)
}
