// The reference cases of core.md §3 (stage-4 fixtures): what describe does
// with the record of an entity (rules/describe.json) and the preview of
// check before a release (rules/check-preview.json). The decision and the
// rewrite in place are those of scripts/describe.mjs, the core that of
// scripts/core.mjs, the preview that of scripts/check.mjs.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { check } from '../scripts/check.mjs'
import { CHANNEL_MEDIA, buildCore, coreFromSnapshot } from '../scripts/core.mjs'
import { decide } from '../scripts/describe.mjs'
import { releaseOf } from '../scripts/publish.mjs'
import { dirSource, snapshotSource } from '../scripts/source.mjs'

const FIXTURES = process.env.CORE_FIXTURES || fileURLToPath(new URL('./fixtures/core', import.meta.url))
const RULES = join(FIXTURES, 'rules')
const SNAPS = join(FIXTURES, 'snapshots')
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))

// Cases this package does not reproduce, with the reason: the rule is of
// another channel's older schema (core.md §3, case 1, "fields in the same
// sense"), which only that channel's package knows.
const OTHER_CHANNEL = {}

// The core of a snapshot as this package builds it. The media are compared by
// the channel of the case; icon is not built here (no channel of this package
// carries it), so it is left out of the comparison.
const coreOf = (snapshot) => coreFromSnapshot(join(SNAPS, snapshot), { channel: 'skills' }).core
const withoutIcon = ({ icon, ...rest }) => rest

const describeCases = json(join(RULES, 'describe.json')).cases
const counted = { compared: 0, other: 0 }

for (const c of describeCases) {
  test(`describe: ${c.name}`, { skip: OTHER_CHANNEL[c.name] }, () => {
    const pkg = c.input.package
    assert.equal(c.expected.length, c.input.entities.length)
    c.input.entities.forEach((entity, i) => {
      const want = c.expected[i]
      let action = decide(entity.previous, { schema: pkg.schema, accepts: pkg.accepts })
      // No tag of the artifact's version in the repository: a refusal by
      // entity, after case 2 and a kept published record (Д1).
      if (action !== 'skipped' && action !== 'kept' && entity.snapshot === null) action = 'untouched'
      assert.equal(action, want.action, `${c.name}/${entity.name}`)
      if (action === 'untouched' || action === 'skipped' || action === 'kept') {
        assert.deepEqual(want.record, entity.previous)
        return
      }
      const dir = join(SNAPS, entity.snapshot)
      // A derived record: its core, with the media of the channel.
      const { schema, profile, publisher, icon, ...core } = want.record
      assert.equal(profile, 'derived')
      assert.deepEqual({ ...withoutIcon(coreOf(entity.snapshot)), project: { name: entity.name, ...coreOf(entity.snapshot).project } }, withoutIcon({ ...core, ...(core.thumb === undefined ? { thumb: coreOf(entity.snapshot).thumb } : {}) }), `${c.name}/${entity.name}`)
    })
    counted.compared++
  })
}

test('describe.json: every case is compared or named with its reason', () => {
  const names = describeCases.map((c) => c.name)
  for (const n of Object.keys(OTHER_CHANNEL)) assert.ok(names.includes(n), n)
  assert.equal(describeCases.length, 11)
})

const previewCases = json(join(RULES, 'check-preview.json')).cases

for (const c of previewCases) {
  const { channel, name, snapshot } = c.input
  test(`check preview: ${c.name}`, async () => {
    const dir = join(SNAPS, snapshot)
    // The working copy is the snapshot's files; the API answers about the repository.
    const files = { 'README.md': 'README.md', 'docs/public/thumb.png': 'thumb.png', 'docs/public/icon.svg': 'icon.svg' }
    const wc = {
      async file(path) {
        try {
          return readFileSync(join(dir, files[path]))
        } catch {
          return null
        }
      },
      async dir() {
        return new Map()
      },
    }
    const api = snapshotSource(join(SNAPS, snapshot.split('/')[0]))
    const repo = json(join(dir, 'repo.json'))
    const res = await check({ tool: name }, { source: { ...dirSource('/nowhere', api), repo: async () => repo, file: wc.file, dir: wc.dir }, log: () => {} })
    const preview = { repository_id: res.preview.repository_id, repository: res.preview.repository, project: res.preview.project, thumb: res.preview.thumb }
    const want = { ...c.expected.preview }
    delete want.icon
    if (!('thumb' in want)) delete preview.thumb
    assert.deepEqual(preview, want)
    assert.ok(!('links' in res.preview) && !('tag' in res.preview) && !('profile' in res.preview))
    // The media pairs only of the channel's media; icon is not built here.
    const media = (f) => f !== 'icon' && (f !== 'thumb' || CHANNEL_MEDIA[channel].includes('thumb'))
    const pairs = (list) => list.filter((d) => media(d.field) && !d.field.startsWith('skills')).map((d) => `${d.field} ${d.class}`).sort()
    const got = [...res.warnings, ...res.refusals.filter((r) => / error of form /.test(r)).map((r) => ({ field: r.split(':')[0], class: 'form-error' }))]
    assert.deepEqual(pairs(got), pairs(c.expected.diagnostics))
  })
}
