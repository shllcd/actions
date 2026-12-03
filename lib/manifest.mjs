import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { die } from './io.mjs'

export function readManifest(dir = '.') {
  const path = join(dir, 'package.json')
  if (!existsSync(path)) die(`${path} not found`)
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function writeManifestVersion(dir, version) {
  writePackageVersion(dir, version)
  writeCargoVersion(dir, version)
}

function writePackageVersion(dir, version) {
  const path = join(dir, 'package.json')
  if (!existsSync(path)) return
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  const previous = manifest.version
  manifest.version = version

  for (const name of Object.keys(manifest.optionalDependencies ?? {})) {
    if (manifest.optionalDependencies[name] === previous) manifest.optionalDependencies[name] = version
  }
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n')
  console.error(`package.json -> ${version}`)
}

const DEPENDENCY_TABLES = ['dependencies', 'dev-dependencies', 'build-dependencies']
const SECTION_HEADER = /^\s*\[{1,2}\s*([^[\]]+?)\s*\]{1,2}\s*$/
const VERSION_KEY = /^\s*version\s*=\s*"/
const HAS_VERSION = /version\s*=\s*"/
const PATH_KEY = /path\s*=\s*"/

function writeCargoVersion(dir, version) {
  const path = join(dir, 'Cargo.toml')
  if (!existsSync(path)) return
  const cargo = readFileSync(path, 'utf8').split('\n')
  const versioned = new Set()

  let section = ''
  for (const line of cargo) {
    const header = line.match(SECTION_HEADER)
    if (header) section = header[1].trim()
    else if (isDependencySubTable(section) && VERSION_KEY.test(line)) versioned.add(section)
  }

  section = ''
  const patched = cargo.map((line) => {
    const header = line.match(SECTION_HEADER)
    if (header) {
      section = header[1].trim()
      return line
    }
    if (isDependencySubTable(section)) {
      if (VERSION_KEY.test(line)) return bumpVersion(line, version)
      if (PATH_KEY.test(line) && !versioned.has(section)) {
        versioned.add(section)
        return `${line}\n${indentOf(line)}version = "${version}"`
      }
      return line
    }
    if (section === 'package' || section === 'workspace.package') {
      return VERSION_KEY.test(line) ? bumpVersion(line, version) : line
    }
    if (isInlineDependencyTable(section) && PATH_KEY.test(line)) {
      return HAS_VERSION.test(line) ? bumpVersion(line, version) : addInlineVersion(line, version)
    }
    return line
  })

  if (patched.join('\n') !== cargo.join('\n')) {
    writeFileSync(path, patched.join('\n'))
    console.error(`Cargo.toml -> ${version}`)
  }
}

function bumpVersion(line, version) {
  return line.replace(/version\s*=\s*"[^"]*"/, `version = "${version}"`)
}

function addInlineVersion(line, version) {
  return line.replace(/(path\s*=\s*"[^"]*")/, `$1, version = "${version}"`)
}

function indentOf(line) {
  return line.match(/^\s*/)[0]
}

function isInlineDependencyTable(section) {
  return DEPENDENCY_TABLES.some((table) => section === table || section.endsWith(`.${table}`))
}

function isDependencySubTable(section) {
  const parent = section.slice(0, section.lastIndexOf('.'))
  return Boolean(parent) && isInlineDependencyTable(parent)
}

export function writeVersionFiles(spec, version) {
  for (const raw of spec.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const colon = line.indexOf(':')
    if (colon <= 0) die(`version-files: "${line}" is not path:regex`)
    const path = line.slice(0, colon).trim()
    let pattern
    try {
      pattern = new RegExp(line.slice(colon + 1), 'gmd')
    } catch (error) {
      die(`version-files: bad regex for ${path}: ${error.message}`)
    }
    if (!existsSync(path)) die(`version-files: ${path} not found`)
    const text = readFileSync(path, 'utf8')
    const matches = [...text.matchAll(pattern)]
    if (matches.some((match) => !match.indices?.[1])) {
      die(`version-files: the regex for ${path} needs a capture group around the version`)
    }
    let patched = text
    for (const match of matches.reverse()) {
      const [from, to] = match.indices[1]
      patched = patched.slice(0, from) + version + patched.slice(to)
    }
    const count = matches.length
    if (count === 0) die(`version-files: /${pattern.source}/ matched nothing in ${path}`)
    if (patched !== text) writeFileSync(path, patched)
    console.error(`${path} -> ${version} (${count} match${count === 1 ? '' : 'es'})`)
  }
}
