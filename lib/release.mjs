#!/usr/bin/env node

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { die, emit, flag, value } from './io.mjs'
import { readUnreleased, writeRelease } from './changelog.mjs'
import { applyChangesets, readChangesets } from './changesets.mjs'
import { writeManifestVersion, writeVersionFiles } from './manifest.mjs'
import { changedFiles, latestTag, refreshCargoLock, snapshotWorktree } from './git.mjs'
import { checkBump, checkBumpInput, checkDate, checkVersion, nextVersion, today } from './version.mjs'

const SOURCES = ['', 'changelog', 'changesets']
const source = value('source')
if (!SOURCES.includes(source)) die(`unknown source "${source}": changelog, changesets or empty`)

if (flag('require-default-branch')) {
  const ref = process.env.REF_NAME ?? ''
  const branch = process.env.DEFAULT_BRANCH ?? ''
  if (!ref || !branch) die('--require-default-branch needs REF_NAME and DEFAULT_BRANCH')
  if (ref !== branch) die(`releases run from ${branch} only, not ${ref}`)
}

const tagPrefix = value('tag-prefix', 'v')
const date = value('date') || today()
checkDate(date)

const snapshot = flag('changed-files') ? snapshotWorktree() : null

let version
let previous = ''
let bump
let notes = ''

if (source === 'changelog') {
  const changelogPath = value('changelog', 'CHANGELOG.md')
  const read = readUnreleased(changelogPath)
  bump = value('bump', 'auto')
  if (bump === 'auto') bump = read.bump
  checkBump(bump)
  previous = read.previous
  version = nextVersion(previous, bump)
  notes = read.notes
  if (flag('write-changelog')) writeRelease(changelogPath, read, version, date)
} else if (source === 'changesets') {
  const packageDir = value('package', '.')

  applyChangesets({ manager: value('manager', 'auto') })
  const read = readChangesets(packageDir)

  version = read.version
  notes = read.notes
  bump = 'changesets'
} else {
  bump = value('bump', 'auto')
  checkBumpInput(bump)
  version = value('version')

  if (version) {
    version = version.startsWith(tagPrefix) ? version.slice(tagPrefix.length) : version
    if (bump === 'auto') bump = ''
  } else {
    if (bump === 'auto') bump = 'patch'

    previous = latestTag(tagPrefix)
    version = nextVersion(previous, bump)
  }
  notes = value('notes')
}
checkVersion(version)

const bumpManifests = flag('write-manifest') && source !== 'changesets'
if (bumpManifests) {
  const manifestDir = value('manifest-dir', '.')
  writeManifestVersion(manifestDir, version)
  refreshCargoLock(manifestDir)
}

const versionFiles = value('version-files')
if (versionFiles) writeVersionFiles(versionFiles, version)

const notesFile = value('notes-file', join(process.env.RUNNER_TEMP || tmpdir(), 'release-notes.md'))
mkdirSync(dirname(notesFile), { recursive: true })
writeFileSync(notesFile, `${notes}\n`)

const changed = snapshot === null ? null : changedFiles(snapshot)

emit({
  version,
  tag: `${tagPrefix}${version}`,
  previous,
  bump,
  date,
  notes,
  'notes-file': notesFile,
  'changed-files': changed === null ? '' : changed.join('\n'),
})
