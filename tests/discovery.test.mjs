// discovery: a saved listing of the skills CLI against what a hub publishes.

import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { discovery } from '../scripts/discovery.mjs'

const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url))
const listing = () => JSON.parse(readFileSync(join(FIX, 'discovery', 'target.listing.json'), 'utf8'))
const hub = () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-discovery-'))
  cpSync(join(FIX, 'e2e', 'hub', 'base'), root, { recursive: true })
  rmSync(join(root, 'catalog'), { recursive: true, force: true })
  cpSync(join(FIX, 'e2e', 'hub', 'states', 'target'), root, { recursive: true })
  return root
}

test('the saved listing of the skills CLI matches the hub it was made on', () => {
  const res = discovery({ hub: hub(), listing: listing() })
  assert.deepEqual(res.problems, [])
  assert.equal(res.summary, '5 skill(s) found by skills 1.9.0, 5 published, 3 marketplace entries')
  // A bare array of SkillInfo is read too.
  assert.ok(discovery({ hub: hub(), listing: listing().skills }).ok)
})

test('discovery names what the CLI misses, finds in addition, at another path or twice', () => {
  const l = listing()
  const skills = l.skills.filter((s) => s.name !== 'sync')
  skills.push({ name: 'stray', description: 'x', path: 'skills/stray' })
  skills.find((s) => s.name === 'review').path = 'plugins/review/skills/review'
  skills.find((s) => s.name === 'indexit').duplicates = ['skills/indexit']
  skills.push({ ...skills[0] })
  skills.find((s) => s.name === 'reminders').pluginName = 'other'
  const res = discovery({ hub: hub(), listing: { ...l, skills } })
  assert.deepEqual(res.problems.sort(), [
    'indexit: declared again in skills/indexit; the skills CLI installs only the first',
    'indexit: declared again in skills/indexit; the skills CLI installs only the first',
    'indexit: listed twice',
    'reminders: plugin other, published under reminders',
    'review: found at plugins/review/skills/review, published at plugins/maintainer/skills/review',
    'stray: found by the skills CLI at skills/stray, but no provenance.json of the hub lists it',
    'sync: published at plugins/reminders/skills/sync, but the skills CLI does not find it',
  ])
})

test('discovery refuses a listing of another shape, a missing hub and a plugin with no marketplace entry', () => {
  assert.match(discovery({ hub: hub(), listing: { results: [] } }).problems[0], /neither an array of skills nor \{ skills/)
  assert.match(discovery({ hub: join(tmpdir(), 'no-hub-' + process.pid), listing: listing() }).problems[0], /no such directory/)
  const root = hub()
  const m = JSON.parse(readFileSync(join(root, '.claude-plugin', 'marketplace.json'), 'utf8'))
  m.plugins = m.plugins.filter((p) => p.name !== 'reminders')
  writeFileSync(join(root, '.claude-plugin', 'marketplace.json'), JSON.stringify(m))
  assert.deepEqual(discovery({ hub: root, listing: listing() }).problems, ['reminders: no entry in .claude-plugin/marketplace.json'])
})

test('discovery refuses an empty marketplace and an entry with another source', () => {
  for (const [change, want] of [
    [(m) => { m.plugins = [] }, ['indexit: no entry in .claude-plugin/marketplace.json', 'maintainer: no entry in .claude-plugin/marketplace.json', 'reminders: no entry in .claude-plugin/marketplace.json']],
    [(m) => { m.plugins.find((p) => p.name === 'maintainer').source = './plugins/indexit' }, ['maintainer: .claude-plugin/marketplace.json points at "./plugins/indexit", not ./plugins/maintainer']],
  ]) {
    const root = hub()
    const path = join(root, '.claude-plugin', 'marketplace.json')
    const m = JSON.parse(readFileSync(path, 'utf8'))
    change(m)
    writeFileSync(path, JSON.stringify(m))
    assert.deepEqual(discovery({ hub: root, listing: listing() }).problems, want)
  }
})

test('discovery refuses a listing of a remote source and shows the warnings of the CLI', () => {
  const remote = { ...listing(), source: { input: 'octolab/skills', type: 'github', url: 'https://github.com/octolab/skills.git' } }
  assert.match(discovery({ hub: hub(), listing: remote }).problems[0], /a github source \(https:\/\/github\.com\/octolab\/skills\.git\), not of the hub checkout/)
  const warned = discovery({ hub: hub(), listing: { ...listing(), warnings: [{ code: 'SKILL_INVALID', message: 'skills/x/SKILL.md: no name' }] } })
  assert.ok(warned.ok)
  assert.deepEqual(warned.warnings, ['skills CLI: SKILL_INVALID: skills/x/SKILL.md: no name'])
})

test('discovery warns on a local listing of another checkout', () => {
  const root = hub()
  const other = { ...listing(), source: { input: '/elsewhere', type: 'local', url: '/elsewhere' } }
  const res = discovery({ hub: root, listing: other })
  assert.ok(res.ok)
  assert.match(res.warnings.join('\n'), /the listing is of \/elsewhere, not of /)
  assert.deepEqual(discovery({ hub: root, listing: { ...listing(), source: { input: root, type: 'local', url: root } } }).warnings, [])
})
