import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { die } from './io.mjs'
import { isReleaseNumber } from './version.mjs'

const MAJOR = /^#{3,6}\s*(breaking|removed)\b/i
const MINOR = /^#{3,6}\s*(added|changed|deprecated)\b/i
const UNRELEASED = /^##\s*\[unreleased\]/i
const HEADING = /^##\s/

function releasedVersion(lines) {
  for (const line of lines) {
    if (!HEADING.test(line)) continue
    const label = line.slice(2).trim()
    const bracketed = label.startsWith('[')
    const tag = bracketed ? label.slice(1, label.indexOf(']')) : label.split(/\s/)[0]
    const version = tag.replace(/^v/, '')
    if (isReleaseNumber(version)) return version
  }
  return '0.0.0'
}

export function readUnreleased(path) {
  if (!existsSync(path)) die(`${path} not found`)
  const lines = readFileSync(path, 'utf8').split('\n')

  const start = lines.findIndex((line) => UNRELEASED.test(line))
  if (start === -1) die(`${path} has no "## [Unreleased]" section`)

  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (HEADING.test(lines[i])) {
      end = i
      break
    }
  }

  const section = lines.slice(start + 1, end)
  if (section.every((line) => line.trim() === '')) {
    die('## [Unreleased] has no entries: write the changes first, then release')
  }

  const released = lines.slice(end)
  return {
    lines,
    start,
    end,
    section,
    notes: section.join('\n').trim(),
    previous: releasedVersion(released),
    bump: bumpOf(section),
  }
}

function bumpOf(section) {
  let bump = 'patch'
  for (const line of section) {
    if (MAJOR.test(line)) return 'major'
    if (MINOR.test(line)) bump = 'minor'
  }
  return bump
}

export function firstSection(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => HEADING.test(line))
  if (start === -1) return ''
  return sectionBody(lines, start)
}

function sectionBody(lines, start) {
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (HEADING.test(lines[i])) {
      end = i
      break
    }
  }
  return lines.slice(start + 1, end).join('\n').trim()
}

export function writeRelease(path, read, version, date) {
  const out = [
    ...read.lines.slice(0, read.start + 1),
    '',
    `## [${version}] - ${date}`,
    '',
    ...trimBottom(trimTop(read.section)),
    '',
    ...trimTop(read.lines.slice(read.end)),
  ]
  writeFileSync(path, out.join('\n'))
  console.error(`${path} -> ${version}`)
}

function trimTop(blocks) {
  const copy = [...blocks]
  while (copy.length > 0 && copy[0].trim() === '') copy.shift()
  return copy
}

function trimBottom(blocks) {
  const copy = [...blocks]
  while (copy.length > 0 && copy[copy.length - 1].trim() === '') copy.pop()
  return copy
}
