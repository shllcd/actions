#!/usr/bin/env node

import { writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { value, die, emit } from './io.mjs'
import { readManifest } from './manifest.mjs'

const artifacts = value('artifacts', 'artifacts')
const packageDir = value('package-dir', '.')
const out = value('out', 'dist/npm')
const template = value('name', '{name}-{platform}')

const ARCH = {
  x86_64: 'x64',
  aarch64: 'arm64',
  i686: 'ia32',
  armv7: 'arm',
  riscv64gc: 'riscv64',
  powerpc64le: 'ppc64',
  s390x: 's390x',
  loongarch64: 'loong64',
}

function platformOf(target) {
  const [arch, , os, abi = ''] = target.split('-')
  const cpu = ARCH[arch]
  if (!cpu) die(`unsupported target architecture: ${target}`)
  if (target.includes('apple-darwin')) return { platform: `darwin-${cpu}`, os: 'darwin', cpu }
  if (os === 'windows') return { platform: `win32-${cpu}-${abi}`, os: 'win32', cpu }
  if (os === 'linux') {
    const libc = abi.startsWith('musl') ? 'musl' : 'glibc'
    return { platform: `linux-${cpu}-${abi || 'gnu'}`, os: 'linux', cpu, libc }
  }
  if (os === 'freebsd') return { platform: `freebsd-${cpu}`, os: 'freebsd', cpu }
  if (target.includes('android')) return { platform: `android-${cpu}`, os: 'android', cpu }
  die(`unsupported target: ${target}`)
}

function describe(main, target) {
  return main.description ? `${main.description} (${target})` : `${main.name} binding for ${target}`
}

function findBindings(dir) {
  if (!existsSync(dir)) die(`${dir} not found: download the binding artifacts first`)
  const found = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) found.push(...findBindings(path))
    else if (entry.endsWith('.node')) found.push(path)
  }
  return found
}

const main = readManifest(packageDir)
const version = value('version') || main.version
if (!version) die('no version: pass version or set it in package.json')

const bindings = findBindings(artifacts)
if (bindings.length === 0) die(`no .node files under ${artifacts}`)

const variesByPlatform = template.includes('{platform}')
const [prefix, suffix = ''] = template.replaceAll('{name}', main.name).split('{platform}')

const dirs = []
const names = []
for (const path of bindings.sort()) {
  const file = basename(path)
  const match = file.match(/^([^.]+)\.([^.]+)\.node$/)
  if (!match) die(`${file} is not <name>.<target>.node`)
  const target = match[2]
  const { platform, os, cpu, libc } = platformOf(target)
  const name = variesByPlatform ? `${prefix}${platform}${suffix}` : prefix

  const pkg = {
    name,
    version,
    description: describe(main, target),
    main: file,
    files: [file],
    os: [os],
    cpu: [cpu],
    ...(libc && { libc: [libc] }),
    ...(main.license && { license: main.license }),
    ...(main.repository && { repository: main.repository }),
    ...(main.homepage && { homepage: main.homepage }),
    ...(main.author && { author: main.author }),
    ...(main.engines && { engines: main.engines }),
    ...(main.publishConfig && { publishConfig: main.publishConfig }),
  }

  const dir = join(out, platform)
  mkdirSync(dir, { recursive: true })
  copyFileSync(path, join(dir, file))
  for (const extra of ['LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE']) {
    const from = [join(packageDir, extra), extra].find(existsSync)
    if (from) {
      copyFileSync(from, join(dir, extra))
      pkg.files.push(extra)
    }
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  console.error(`${name}@${version} <- ${path}`)
  dirs.push(dir)
  names.push(name)
}

const isBindingName = (dep) =>
  dep.length > prefix.length + suffix.length && dep.startsWith(prefix) && dep.endsWith(suffix)

function unbuiltBindings() {
  const dependencies = Object.keys(main.optionalDependencies ?? {})
  const bindings = dependencies.filter(isBindingName)
  return bindings.filter((dep) => !names.includes(dep))
}

const missing = variesByPlatform ? unbuiltBindings() : []
if (missing.length > 0) die(`no binding built for ${missing.join(', ')}`)

emit({ dir: out, dirs: dirs.join('\n'), packages: names.join('\n'), version })
