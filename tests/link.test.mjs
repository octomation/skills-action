// link: the link of one tool on a fake source; no link for a tag the hub
// does not publish; link --hub picks the main tool of a repository.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { hubRule } from '../schema/address.mjs'
import { link, linksOfHub, mainOf } from '../scripts/link.mjs'
import { assemble } from '../scripts/record.mjs'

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
  // The card's own link, the code path the card is written with: every way
  // whole, the binary only when the tool embeds its skills.
  assert.deepEqual(out.install, [
    { id: 'claude', command: 'claude plugin marketplace add octolab/skills && claude plugin install tool@octolab' },
    { id: 'codex', command: 'codex plugin marketplace add octolab/skills && codex plugin add tool@octolab' },
    { id: 'skills', command: 'npx skills add octolab/skills --skill tool' },
  ])
  const record = assemble({ profile: 'derived', publisher: 'octomation/skills-action@v0.0.0', tool: 'tool', core: { project: {} }, skills: [{ name: 'tool' }], digest: null, rule: hubRule('octolab/skills') })
  assert.deepEqual({ url: out.url, install: out.install }, record.link)
  const embedded = await link({ tool: 'tool', tag: 'v1.2.0', embedded: 'true', binary: 'toolctl' }, { source: fakeSource(), hub: 'octolab/skills', log: () => {} })
  assert.deepEqual(embedded.install.at(-1), { id: 'binary', command: 'toolctl skill install --agent claude-code' })
})

test('link gives no link for a hub without a known site', async () => {
  const log = []
  const out = await link({ tool: 'tool', tag: 'v1.2.0' }, { source: fakeSource(), hub: 'acme/skills', log: (s) => log.push(s) })
  assert.equal(out, null)
  assert.match(log.join('\n'), /no link: no address rule for the hub acme\/skills; known: octolab\/skills/)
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

test('link with an empty tag takes the newest stable release; none, no link', async () => {
  const releases = [STABLE, { ...STABLE, tag_name: 'v1.3.0', draft: true }, { ...STABLE, tag_name: 'v1.4.0', prerelease: true }, { ...STABLE, tag_name: 'v1.1.0' }]
  const log = []
  const source = { ...fakeSource(), releases: async () => releases }
  const out = await link({ tool: 'tool', tag: '' }, { source, hub: 'octolab/skills', log: (s) => log.push(s) })
  assert.equal(out.url, 'https://skills.octolab.org/tools/tool/')
  assert.ok(log.includes('tag: v1.2.0, the newest stable release'))
  const none = await link({ tool: 'tool', tag: '' }, { source: { ...fakeSource(), releases: async () => [] }, hub: 'octolab/skills', log: () => {} })
  assert.equal(none, null)
})

test('link --hub: several tools of one repository give the link of the main one, with a note', () => {
  const root = mkdtempSync(join(tmpdir(), 'link-hub-'))
  const put = (tool, repository, tag, id = 7) => {
    mkdirSync(join(root, 'catalog', tool), { recursive: true })
    writeFileSync(join(root, 'catalog', tool, 'index.json'), JSON.stringify({ schema: 1, repository_id: id, repository, tag, project: { name: tool }, skills: [{ name: tool }], surface: null }))
  }
  // The name of the repository wins over a newer tag.
  put('helper', 'acme/Tool', 'v2.0.0')
  put('tool', 'acme/Tool', 'v1.0.0')
  // Without such a name, the newest tag; a tie by name order.
  put('beta', 'acme/suite', 'v1.10.0', 8)
  put('alpha', 'acme/suite', 'v1.9.0', 8)
  put('one', 'acme/pair', 'v1.0.0', 9)
  put('two', 'acme/pair', 'v1.0.0', 9)
  // A card of schema 2 gives no link until the hub is rewritten.
  mkdirSync(join(root, 'catalog', 'old'), { recursive: true })
  writeFileSync(join(root, 'catalog', 'old', 'index.json'), JSON.stringify({ schema: 2, repository_id: 10, repository: 'acme/old', tag: 'v1.0.0', project: { name: 'old' }, skills: [{ name: 'old' }], surface: null }))
  const { links, notes, skipped } = linksOfHub(root, 'octolab/skills')
  assert.deepEqual(Object.keys(links), ['7', '8', '9'])
  assert.deepEqual(skipped, [{ tool: 'old', reason: 'not a card of schema 1 of old: a card of schema 2, rewrite the hub first' }])
  assert.equal(links['7'].url, 'https://skills.octolab.org/tools/tool/')
  assert.equal(links['8'].url, 'https://skills.octolab.org/tools/beta/')
  assert.equal(links['9'].url, 'https://skills.octolab.org/tools/one/')
  assert.deepEqual(notes, [
    "acme/Tool: tool, helper share the repository; the link is tool's",
    "acme/suite: beta, alpha share the repository; the link is beta's",
    "acme/pair: one, two share the repository; the link is one's",
  ])
  assert.deepEqual(mainOf([{ tool: 'b', repository: 'x/y', tag: null }, { tool: 'a', repository: 'x/y', tag: null }]).tool, 'a')
})
