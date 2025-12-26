// The input links by the rules every hub shares: one table of cases, the
// same in the tests of each hub action, read here by the skills catalog,
// which declares brew, install, vanity and changelog.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { neighborsOf } from '../scripts/record.mjs'

// A valid link of every channel, as each hub's link gives it.
const LINKS = {
  brew: {
    url: 'https://brew.octolab.org/tools/indexit/',
    install: [{ id: 'brew', command: 'brew install octolab/tap/indexit' }],
    name: 'indexit',
    service: true,
    service_url: 'https://indexit.example.org/',
  },
  install: {
    url: 'https://install.octolab.org/catalog/indexit/',
    install: [{ id: 'curl', command: 'curl -fsSL https://install.octolab.org/indexit | sh' }],
    since: 'v0.2.0',
    platforms: ['darwin/arm64', 'linux/amd64'],
  },
  vanity: {
    url: 'https://go.octolab.org/indexit/',
    install: [{ id: 'go-install', command: 'go install go.octolab.org/indexit@latest' }],
  },
  skills: {
    url: 'https://skills.octolab.org/tools/indexit/',
    install: [{ id: 'claude', command: 'claude plugin install indexit@octolab' }],
    skills: ['indexit', 'indexit-review'],
  },
  changelog: { url: 'https://kamil.samigullin.info/notes/indexit-v0.2.0/', slogan: 'Telegram, exported' },
}

// What the skills catalog keeps of them: its declared neighbours, each cut
// to its declared fields, in the order of the record.
const KEPT = {
  brew: { url: LINKS.brew.url, install: LINKS.brew.install, service: true, service_url: LINKS.brew.service_url },
  install: { url: LINKS.install.url, install: LINKS.install.install, since: 'v0.2.0', platforms: ['darwin/arm64', 'linux/amd64'] },
  vanity: { url: LINKS.vanity.url, install: LINKS.vanity.install },
  changelog: LINKS.changelog,
}

const read = (raw) => {
  const { neighbors, warnings } = neighborsOf(typeof raw === 'string' ? raw : JSON.stringify(raw))
  return { neighbors, fields: warnings.map((w) => w.field) }
}
const with_ = (channel, link) => ({ ...LINKS, [channel]: { ...LINKS[channel], ...link } })

test('links: a valid link of every channel; the own link and undeclared fields go silently', () => {
  const { neighbors, fields } = read(LINKS)
  assert.deepEqual(neighbors, KEPT)
  assert.deepEqual(Object.keys(neighbors.brew), ['url', 'install', 'service', 'service_url'])
  assert.deepEqual(fields, [])
})

test('links: an unknown key of a link and an unknown channel go silently', () => {
  const { neighbors, fields } = read({ ...with_('install', { mystery: 1 }), mystery: { url: 'https://x.example/' } })
  assert.deepEqual(neighbors, KEPT)
  assert.deepEqual(fields, [])
  // The own channel goes before any check, even a bad one.
  assert.deepEqual(read({ ...LINKS, skills: { url: 'http://x' } }).fields, [])
})

test('links: an install element of an unknown id is skipped silently; a bad command of a known id is dropped with a warning', () => {
  const unknown = read(with_('vanity', { install: [{ id: 'nix', command: 'nix run x' }, ...LINKS.vanity.install] }))
  assert.deepEqual(unknown.neighbors.vanity, KEPT.vanity)
  assert.deepEqual(unknown.fields, [])

  const bad = read(with_('vanity', { install: [{ id: 'go-get', command: 'go get\nx' }, { id: 'curl', command: 'x'.repeat(513) }, ...LINKS.vanity.install] }))
  assert.deepEqual(bad.neighbors.vanity, KEPT.vanity)
  assert.deepEqual(bad.fields, ['neighbors.vanity.install', 'neighbors.vanity.install'])

  // Nothing left: no install; not a list: install dropped with a warning.
  const none = read(with_('vanity', { install: [{ id: 'nix', command: 'nix run x' }] }))
  assert.deepEqual(none.neighbors.vanity, { url: LINKS.vanity.url })
  assert.deepEqual(none.fields, [])
  const notList = read(with_('vanity', { install: { id: 'brew', command: 'brew install x' } }))
  assert.deepEqual(notList.neighbors.vanity, { url: LINKS.vanity.url })
  assert.deepEqual(notList.fields, ['neighbors.vanity.install'])
})

test('links: a bad url drops the whole link with a warning', () => {
  for (const url of [undefined, 'http://brew.octolab.org/x/', 'https://brew.octolab.org/a b', `https://brew.octolab.org/${'x'.repeat(2048)}`]) {
    const { neighbors, fields } = read(with_('brew', { url }))
    assert.equal(neighbors.brew, undefined, String(url))
    assert.deepEqual(fields, ['neighbors.brew'])
  }
})

test('links: each bad fact is dropped alone with a warning', () => {
  const cases = [
    ['install', { since: '0.2.0' }, 'since'],
    ['install', { since: 'v0.2.0-rc.1' }, 'since'],
    ['install', { platforms: [] }, 'platforms'],
    ['install', { platforms: ['linux amd64'] }, 'platforms'],
    ['install', { platforms: ['linux/amd64', 'linux/amd64'] }, 'platforms'],
    ['brew', { name: 'Index It' }, 'name'],
    ['brew', { service: 'yes' }, 'service'],
    ['brew', { service_url: 'a\nb' }, 'service_url'],
    ['brew', { service_url: 'x'.repeat(513) }, 'service_url'],
    // The own channel goes before any check: the skills fact on another link.
    ['vanity', { skills: [] }, 'skills'],
    ['vanity', { skills: ['Indexit'] }, 'skills'],
    ['vanity', { skills: ['indexit', 'indexit'] }, 'skills'],
    ['changelog', { slogan: '' }, 'slogan'],
    ['changelog', { slogan: ' Telegram' }, 'slogan'],
    ['changelog', { slogan: 'Telegram, exported.' }, 'slogan'],
    ['changelog', { slogan: 'x'.repeat(49) }, 'slogan'],
    ['changelog', { slogan: 'a\nb' }, 'slogan'],
  ]
  for (const [channel, fact, name] of cases) {
    const { neighbors, fields } = read(with_(channel, fact))
    assert.deepEqual(fields, [`neighbors.${channel}.${name}`], `${channel} ${JSON.stringify(fact)}`)
    const { [name]: _, ...rest } = KEPT[channel]
    assert.deepEqual(neighbors[channel], rest, `${channel} ${JSON.stringify(fact)}`)
  }
  // A slogan that ends in an ellipsis is a slogan.
  assert.deepEqual(read(with_('changelog', { slogan: 'More to come...' })).fields, [])
})

test('links: the edges every hub action decides the same way', () => {
  const one = (channel, link) => read({ [channel]: link })
  // An unknown channel alone: no neighbours, without a word.
  assert.deepEqual(one('mystery', { url: 'https://x.example/' }), { neighbors: null, fields: [] })
  // An http url: the link is dropped, with exactly one warning.
  assert.deepEqual(one('changelog', { url: 'http://kamil.samigullin.info/notes/x/', slogan: 'a' }), { neighbors: null, fields: ['neighbors.changelog'] })
  // An element of install[] without an id: dropped, with one warning.
  assert.deepEqual(one('vanity', { url: LINKS.vanity.url, install: [{ command: 'go get x' }] }), { neighbors: { vanity: { url: LINKS.vanity.url } }, fields: ['neighbors.vanity.install'] })
  assert.deepEqual(one('vanity', { url: LINKS.vanity.url, install: [{ id: 7, command: 'go get x' }] }).fields, ['neighbors.vanity.install'])
  // since with a leading zero is no stable tag: dropped, with a warning.
  assert.deepEqual(one('install', { url: LINKS.install.url, since: 'v01.6.2' }), { neighbors: { install: { url: LINKS.install.url } }, fields: ['neighbors.install.since'] })
  // A skill name over 64 characters: dropped, with a warning; the own
  // channel goes before any check, so the fact rides on another link.
  assert.deepEqual(one('vanity', { url: LINKS.vanity.url, skills: ['a'.repeat(70)] }), { neighbors: { vanity: { url: LINKS.vanity.url } }, fields: ['neighbors.vanity.skills'] })
  assert.deepEqual(one('vanity', { url: LINKS.vanity.url, skills: ['a'.repeat(64)] }).fields, [])
})

test('links: empty, not JSON or not an object: no neighbours and one warning', () => {
  for (const raw of [undefined, '', '  ', 'nope', '[1]', 'null', '"x"']) {
    const { neighbors, warnings } = neighborsOf(raw)
    assert.equal(neighbors, null, String(raw))
    assert.deepEqual(warnings.map((w) => w.field), ['neighbors'], String(raw))
  }
})
