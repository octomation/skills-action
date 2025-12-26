// The reference cases of the record core shared by the hubs (edition 6) for
// the skills channel: the rules of each field and the expected core of every
// snapshot.

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  axes,
  coreFromSnapshot,
  decodeReadme,
  describe,
  forChannel,
  homepage,
  licenseId,
  readme,
  releaseFields,
  slogan,
  thumb,
} from '../scripts/core.mjs'

const FIXTURES = process.env.CORE_FIXTURES
  ? resolve(process.env.CORE_FIXTURES)
  : join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'core')
const RULES = join(FIXTURES, 'rules')
const SNAPSHOTS = join(FIXTURES, 'snapshots')
const CHANNEL = 'skills'

// Cases that disagree with the shared rules (edition 6), as `<group>/<case>`: the
// specification wins, the case is reported. Empty while every case agrees.
const KNOWN_MISMATCHES = new Map([
  // ['readme/some-case', 'reason, and the sentence of the shared rules it rests on'],
])

const rules = (name) => JSON.parse(readFileSync(join(RULES, name), 'utf8'))

// Diagnostics are compared as a multiset of (field, class); code and detail
// are free.
const pairs = (diagnostics) => diagnostics.map((d) => `${d.field} ${d.class}`).sort()

function check(actual, expected) {
  const { diagnostics: got = [], ...values } = actual
  const { diagnostics: want = [], ...wanted } = expected
  assert.deepStrictEqual(values, wanted)
  assert.deepStrictEqual(pairs(got), pairs(want))
}

// One test per group: every case runs, the failures are listed by name, and
// a summary line tells how many passed.
function group(name, cases, run) {
  test(`core: ${name}`, () => {
    const failures = []
    let passed = 0
    let known = 0
    for (const c of cases) {
      const id = `${name}/${c.name}`
      try {
        run(c)
        passed++
        if (KNOWN_MISMATCHES.has(id)) failures.push(`${id}: listed as a known mismatch but passes`)
      } catch (error) {
        if (KNOWN_MISMATCHES.has(id)) {
          known++
          continue
        }
        failures.push(`${id}: ${error.message}`)
      }
    }
    const note = known ? ` (${known} known mismatch${known > 1 ? 'es' : ''})` : ''
    console.log(`${name} ${passed}/${cases.length}${note}`)
    assert.equal(failures.length, 0, failures.join('\n\n'))
  })
}

group('description', rules('description.json').cases, (c) =>
  check(describe(c.input.description), c.expected),
)

group('topics', rules('topics.json').cases, (c) =>
  check(axes(c.input.topics, c.input.is_template), c.expected),
)

group('release-name', rules('release-name.json').cases, (c) =>
  check(slogan(c.input.tag, c.input.name), c.expected),
)

group('release-state', rules('release-state.json').cases, (c) =>
  check(releaseFields(c.input.repository, c.input.release), c.expected),
)

group('homepage', rules('homepage.json').cases, (c) =>
  check(homepage(c.input.homepage), c.expected),
)

group('license', rules('license.json').cases, (c) =>
  check(licenseId(c.input.license), c.expected),
)

group('channels', rules('channels.json').cases, (c) => {
  const actual = forChannel({ core: c.input.core, diagnostics: c.input.diagnostics }, c.input.channel)
  check({ ...actual.core, diagnostics: actual.diagnostics }, { ...c.expected.core, diagnostics: c.expected.diagnostics })
})

group('readme', rules('readme/expected.json').cases, (c) => {
  const bytes = c.file === null ? null : readFileSync(join(RULES, 'readme', c.file))
  check(readme(decodeReadme(bytes)), c.expected)
})

// The thumb cases of media; the icon cases are not of the skills channel.
group('thumb', rules('media/expected.json').thumb, (c) => {
  let bytes = c.file === null ? null : readFileSync(join(RULES, 'media', c.file))
  if (bytes && c.pad_to) bytes = Buffer.concat([bytes, Buffer.alloc(c.pad_to - bytes.length)])
  check(thumb(bytes), c.expected)
})

// Every snapshot: a directory with expected.json (main, head/, tags/<tag>/).
function snapshots(dir) {
  const found = []
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name)
    if (!statSync(path).isDirectory()) continue
    if (existsSync(join(path, 'expected.json'))) found.push(path)
    found.push(...snapshots(path))
  }
  return found
}

const KEYS = [
  'repository_id', 'repository', 'tag', 'sha', 'published_at', 'slogan', 'links', 'project', 'thumb',
]
const PROJECT_KEYS = [
  'title', 'about', 'description', 'emoji', 'url', 'kind', 'theme', 'family', 'status', 'archived', 'fork',
  'upstream', 'license',
]

group(
  'snapshots',
  snapshots(SNAPSHOTS).map((path) => ({ name: relative(SNAPSHOTS, path), path })),
  (c) => {
    const expected = JSON.parse(readFileSync(join(c.path, 'expected.json'), 'utf8'))
    const want = forChannel(expected, CHANNEL)
    const got = coreFromSnapshot(c.path, { channel: CHANNEL })
    assert.deepStrictEqual(Object.keys(got.core), KEYS)
    assert.deepStrictEqual(Object.keys(got.core.project), PROJECT_KEYS)
    check({ ...got.core, diagnostics: got.diagnostics }, { ...want.core, diagnostics: want.diagnostics })
  },
)
