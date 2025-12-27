// The copy of the package of the contract in schema/hugs/: the showcase of
// skills of the synthetic family of the contract passes it, so the copy is
// the one the action writes by. tests/fixtures/showcase/ is a copy of that
// showcase, its cards and the files of its versions.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { CONTRACT, PACKAGE, TYPE, showcaseProblem, vetFiles } from '../schema/contract.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { formatRecord, historyOf, notesOf } from '../scripts/record.mjs'

const cue = await ensureCue()
const SHOWCASE = fileURLToPath(new URL('./fixtures/showcase/example/skills/', import.meta.url))
const files = (dir) => readdirSync(join(SHOWCASE, dir), { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => join(SHOWCASE, dir, f)).sort()

test('the package is the package hugs of contract 1, every file of it', () => {
  assert.deepEqual([CONTRACT, TYPE], [1, 'skills'])
  assert.deepEqual(PACKAGE.map((p) => basename(p)), ['brew.cue', 'changelog.cue', 'core.cue', 'install.cue', 'schema.cue', 'skills.cue', 'vanity.cue'])
  for (const p of PACKAGE) assert.match(readFileSync(p, 'utf8'), /^package hugs$/m, p)
})

test('the showcase of skills of the synthetic family passes the package', () => {
  const hugs = join(SHOWCASE, 'hugs.json')
  assert.deepEqual(vetFiles(cue, '#Showcase', [hugs]), [])
  assert.equal(showcaseProblem(readFileSync(hugs), 'example/skills'), null)
  const cards = files('catalog')
  assert.equal(cards.length, 2)
  assert.deepEqual(vetFiles(cue, '#SkillsRecord', cards), [])
  const versions = files('history')
  assert.equal(versions.length, 4)
  assert.deepEqual(vetFiles(cue, '#SkillsVersion', versions), [])
})

test('the file of the current version, as the action writes it, is the one of the example byte for byte', () => {
  for (const tool of ['rocket', 'pilot']) {
    const card = JSON.parse(readFileSync(join(SHOWCASE, 'catalog', tool, 'index.json'), 'utf8'))
    const path = join(SHOWCASE, 'history', tool, `${card.tag}.json`)
    const example = JSON.parse(readFileSync(path, 'utf8'))
    const written = historyOf(card, { listedAt: example.listed_at, notes: notesOf(card), ref: example.ref })
    assert.equal(formatRecord(written), readFileSync(path, 'utf8'), tool)
  }
})
