// link: the link of one tool on a fake source; no link for a tag the hub
// does not publish.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { link } from '../scripts/link.mjs'

const SHA = 'a'.repeat(40)
const STABLE = { tag_name: 'v1.2.0', draft: false, prerelease: false, published_at: '2026-11-01T10:00:00Z' }

const fakeSource = ({ release = STABLE, tag = true } = {}) => ({
  repo: async () => ({ id: 7, full_name: 'acme/tool', private: false }),
  resolveTag: async () => (tag ? { commit: SHA, annotated: true, verified: true, reason: 'valid' } : null),
  release: async () => release,
  file: async (path) => (path === 'skills/tool/SKILL.md' ? Buffer.from('---\nname: tool\n---\n') : null),
  dir: async () => new Map(),
})

const run = async (opts) => {
  const log = []
  const out = await link({ tool: 'tool', tag: 'v1.2.0' }, { source: fakeSource(opts), hub: 'octolab/skills', log: (s) => log.push(s) })
  return { out, log }
}

test('link gives the card and the commands of a tag with a stable GitHub release', async () => {
  const { out } = await run()
  assert.equal(out.url, 'https://skills.octolab.org/tools/tool/')
  assert.deepEqual(out.skills, ['tool'])
  assert.equal(out.install[0].command, 'claude plugin install tool@octolab')
})

test('link gives no link for a tag without a release, with a draft or with a pre-release', async () => {
  for (const [release, why] of [
    [null, 'no GitHub release'],
    [{ ...STABLE, draft: true }, 'a draft release'],
    [{ ...STABLE, prerelease: true }, 'a release marked a pre-release'],
  ]) {
    const { out, log } = await run({ release })
    assert.equal(out, null)
    assert.deepEqual(log, [`no link: v1.2.0 has ${why}; the skills hub publishes releases only`])
  }
  // A tag that is not there is still an error of the inputs.
  await assert.rejects(run({ tag: false }), /has no tag v1\.2\.0/)
})
