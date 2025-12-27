// The input links: the array of #…Ref the steps link of the release give,
// as the card keeps it in neighbors. The own link is dropped; two links to
// one showcase of one type, a link of no contract or a value that is not an
// array is refused; the form of every link is the one of #Neighbor of the
// package, checked with cue.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { vetValue } from '../schema/contract.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { NeighborsError, neighborsOf, notesOf } from '../scripts/record.mjs'

const cue = await ensureCue()
const vet = (definition, value) => vetValue(cue, definition, value)
const SHOWCASE = 'example/skills'

// The neighbours of rocket in the synthetic family of the contract: a link
// of every type but skills, and a second tap outside the family.
const ROCKET = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/showcase/example/skills/catalog/rocket/index.json', import.meta.url)), 'utf8'))
const OWN = { type: 'skills', showcase: SHOWCASE, name: 'rocket', tag: 'v1.2.0', skills: ['rocket'] }

test('every link of the synthetic family is kept in its order; the own link is dropped with a note', () => {
  const { neighbors, notes } = neighborsOf(JSON.stringify([OWN, ...ROCKET.neighbors]), { showcase: SHOWCASE, vet })
  assert.deepEqual(neighbors, ROCKET.neighbors)
  assert.deepEqual(notes, ['links[0]: the link to example/skills itself: dropped'])
  // The own showcase in any case; the type does not matter.
  const again = neighborsOf([{ ...OWN, showcase: 'EXAMPLE/Skills' }, { ...ROCKET.neighbors[0], showcase: SHOWCASE }], { showcase: SHOWCASE, vet })
  assert.deepEqual(again.neighbors, [])
  assert.equal(again.notes.length, 2)
})

test('a link to a skills showcase of another repository is a neighbour', () => {
  const other = { ...OWN, showcase: 'acme/skills' }
  assert.deepEqual(neighborsOf([other], { showcase: SHOWCASE, vet }).neighbors, [other])
})

test('two links of one type to one showcase are refused, in any case of the repository', () => {
  const brew = ROCKET.neighbors.find((n) => n.type === 'brew')
  assert.throws(() => neighborsOf([brew, { ...brew, showcase: brew.showcase.toUpperCase() }], { showcase: SHOWCASE, vet }), (err) => err instanceof NeighborsError && /links\[1\]: a second link of type brew/.test(err.message))
})

test('a link of no contract is refused with what cue says', () => {
  const brew = ROCKET.neighbors.find((n) => n.type === 'brew')
  for (const bad of [
    { ...brew, url: 'https://brew.example.org/catalog/rocket/' },
    { ...brew, install: [{ id: 'brew', command: 'brew install rocket' }] },
    { ...brew, type: 'pip' },
    { ...brew, showcase: undefined },
    { ...brew, service: 'yes' },
    { type: 'skills', showcase: 'acme/skills', name: 'Rocket', tag: 'v1.2.0', skills: ['rocket'] },
  ]) {
    assert.throws(() => neighborsOf([bad], { showcase: SHOWCASE, vet }), (err) => err instanceof NeighborsError && /^links: not the links of contract 1/.test(err.message), JSON.stringify(bad))
  }
})

test('not JSON, not an array or an element that is not an object is refused; empty is no neighbours', () => {
  for (const [raw, want] of [
    ['nope', /: links: not JSON/],
    ['{"brew":{}}', /: links: not a JSON array/],
    ['[1]', /: links\[0\]: not a JSON object/],
    ['[[]]', /: links\[0\]: not a JSON object/],
  ]) assert.throws(() => neighborsOf(raw, { showcase: SHOWCASE, vet }), want)
  for (const raw of ['', ' ', undefined, null]) assert.deepEqual(neighborsOf(raw, { showcase: SHOWCASE, vet }), { neighbors: [], notes: ['input links is empty: the card has no neighbours'] })
  assert.deepEqual(neighborsOf('[]', { showcase: SHOWCASE, vet }), { neighbors: [], notes: [] })
})

test('the release note of a version is the first link to changelog that names one', () => {
  const changelog = ROCKET.neighbors.find((n) => n.type === 'changelog')
  assert.deepEqual(notesOf(ROCKET), { url: changelog.notes, slogan: changelog.slogan })
  assert.equal(notesOf({ neighbors: [] }), null)
  assert.deepEqual(notesOf({ neighbors: [{ ...changelog, notes: null }, { ...changelog, showcase: 'acme/changelog', slogan: null }] }), { url: changelog.notes, slogan: null })
})
