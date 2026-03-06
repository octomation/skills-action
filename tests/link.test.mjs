// link: the link of one tool on a fake source, #SkillsRef of the contract;
// no link for a tag the showcase does not publish; link --hub picks the
// main tool of a repository.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { vetValue } from '../scripts/contract.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { link, linksOfHub, mainOf } from '../scripts/link.mjs'

const SHA = 'a'.repeat(40)
const STABLE = { tag_name: 'v1.2.0', draft: false, prerelease: false, published_at: '2026-11-01T10:00:00Z' }
const HUB = 'example/skills'
const cue = await ensureCue()

const fakeSource = ({ release = STABLE, tag = true } = {}) => ({
  repo: async () => ({ id: 7, full_name: 'acme/tool', private: false }),
  resolveTag: async () => (tag ? { commit: SHA, annotated: true, verified: true, reason: 'valid' } : null),
  release: async () => release,
  file: async (path) => (['skills/tool/SKILL.md', 'skills/tool-review/SKILL.md'].includes(path) ? Buffer.from(`---\nname: ${path.split('/')[1]}\nmetadata:\n  tool: tool\n---\n`) : null),
  dir: async () => new Map(),
})

const run = async (opts, inputs = {}) => {
  const log = []
  const out = await link({ tool: 'tool', tag: 'v1.2.0', ...inputs }, { source: fakeSource(opts), hub: HUB, log: (s) => log.push(s) })
  return { out, log }
}

test('link gives #SkillsRef of a tag with a stable GitHub release: facts, no address, no command', async () => {
  const { out } = await run()
  assert.deepEqual(out, { type: 'skills', showcase: HUB, name: 'tool', tag: 'v1.2.0', skills: ['tool'] })
  assert.deepEqual(vetValue(cue, '#SkillsRef', out), [])
  // It is a neighbour of any card of the contract too.
  assert.deepEqual(vetValue(cue, '#Neighbor', out), [])
  const extra = await run({}, { skills: 'tool tool-review', embedded: 'true', binary: 'toolctl' })
  assert.deepEqual(extra.out, { type: 'skills', showcase: HUB, name: 'tool', tag: 'v1.2.0', skills: ['tool', 'tool-review'] })
  assert.deepEqual(vetValue(cue, '#SkillsRef', extra.out), [])
})

test('link separates the plugin from its primary and rejects inconsistent skill metadata', async () => {
  const { out } = await run({}, { skills: 'tool-review tool' })
  assert.equal(out.name, 'tool')
  assert.deepEqual(out.skills, ['tool-review', 'tool'])
  assert.deepEqual(vetValue(cue, '#SkillsRef', out), [])
  await assert.rejects(run({}, { extraSkills: 'tool-review' }), /extra-skills was removed/)
  for (const [name, tool] of [['tool', 'tool'], ['tool-review', 'other']]) {
    const source = { ...fakeSource(), file: async () => Buffer.from(`---\nname: ${name}\nmetadata:\n  tool: ${tool}\n---\n`) }
    await assert.rejects(link({ tool: 'tool', tag: 'v1.2.0', skills: 'tool-review' }, { source, hub: HUB }), /must have name tool-review and metadata.tool tool/)
  }
})

test('link names the showcase it is given; a value that is not owner/name is an error', async () => {
  const other = await link({ tool: 'tool', tag: 'v1.2.0' }, { source: fakeSource(), hub: 'acme/skills', log: () => {} })
  assert.equal(other.showcase, 'acme/skills')
  for (const hub of [undefined, '', 'skills', 'https://github.com/acme/skills']) {
    await assert.rejects(link({ tool: 'tool', tag: 'v1.2.0' }, { source: fakeSource(), hub, log: () => {} }), /link: catalog-repository .* is not owner\/name/)
  }
})

test('link gives no link for a tag without a release, with a draft or with a pre-release', async () => {
  for (const [release, why] of [
    [null, 'no GitHub release'],
    [{ ...STABLE, draft: true }, 'a draft release'],
    [{ ...STABLE, prerelease: true }, 'a release marked a pre-release'],
  ]) {
    const { out, log } = await run({ release })
    assert.equal(out, null)
    assert.deepEqual(log, [`no link: v1.2.0 has ${why}; the skills showcase publishes releases only`])
  }
  // A tag that is not there is still an error of the inputs.
  await assert.rejects(run({ tag: false }), /has no tag v1\.2\.0/)
})

test('link with an empty tag takes the newest stable release; none, no link', async () => {
  const releases = [STABLE, { ...STABLE, tag_name: 'v1.3.0', draft: true }, { ...STABLE, tag_name: 'v1.4.0', prerelease: true }, { ...STABLE, tag_name: 'v1.1.0' }]
  const log = []
  const source = { ...fakeSource(), releases: async () => releases }
  const out = await link({ tool: 'tool', tag: '' }, { source, hub: HUB, log: (s) => log.push(s) })
  assert.equal(out.tag, 'v1.2.0')
  assert.ok(log.includes('tag: v1.2.0, the newest stable release'))
  const none = await link({ tool: 'tool', tag: '' }, { source: { ...fakeSource(), releases: async () => [] }, hub: HUB, log: () => {} })
  assert.equal(none, null)
})

test('link --hub: several tools of one repository give the link of the main one, with a note', () => {
  const root = mkdtempSync(join(tmpdir(), 'link-hub-'))
  const card = (tool, repository, tag, id) => ({ schema: 1, type: 'skills', profile: 'published', repository_id: id, repository, tag, project: { name: tool }, skills: [{ name: tool }] })
  const put = (tool, repository, tag, id = 7, value = card(tool, repository, tag, id)) => {
    mkdirSync(join(root, 'catalog', tool), { recursive: true })
    writeFileSync(join(root, 'catalog', tool, 'index.json'), JSON.stringify(value))
  }
  // The name of the repository wins over a newer tag.
  put('helper', 'acme/Tool', 'v2.0.0')
  put('tool', 'acme/Tool', 'v1.0.0')
  // Without such a name, the newest tag; a tie by name order.
  put('beta', 'acme/suite', 'v1.10.0', 8)
  put('alpha', 'acme/suite', 'v1.9.0', 8)
  put('one', 'acme/pair', 'v1.0.0', 9)
  put('two', 'acme/pair', 'v1.0.0', 9)
  // A card of a contract before Hugs gives no link.
  put('old', 'acme/old', 'v1.0.0', 10, { ...card('old', 'acme/old', 'v1.0.0', 10), type: undefined, publisher: 'octomation/skills-action@v0.3.3' })
  const { links, notes, skipped } = linksOfHub(root, HUB)
  assert.deepEqual(Object.keys(links), ['7', '8', '9'])
  assert.deepEqual(skipped, [{ tool: 'old', reason: 'not a card of contract 1 of old' }])
  assert.deepEqual(links['7'], { repository: 'acme/Tool', type: 'skills', showcase: HUB, name: 'tool', tag: 'v1.0.0', skills: ['tool'] })
  assert.equal(links['8'].name, 'beta')
  assert.equal(links['9'].name, 'one')
  const { repository, ...ref } = links['7']
  assert.deepEqual(vetValue(cue, '#SkillsRef', ref), [])
  assert.deepEqual(notes, [
    "acme/Tool: tool, helper share the repository; the link is tool's",
    "acme/suite: beta, alpha share the repository; the link is beta's",
    "acme/pair: one, two share the repository; the link is one's",
  ])
  assert.deepEqual(mainOf([{ tool: 'b', repository: 'x/y', tag: null }, { tool: 'a', repository: 'x/y', tag: null }]).tool, 'a')
  assert.throws(() => linksOfHub(root, undefined), /link --hub: \(none\) is not owner\/name/)
})
