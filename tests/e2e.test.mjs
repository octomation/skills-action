// End to end without network: the commands run on a showcase of skills and
// on snapshots of the API answers (tests/fixtures/core/snapshots); commits
// and tags go to a local log instead of a push (scripts/hub.mjs).
// tests/fixtures/e2e/ holds the showcase and publisher states, kept as data:
// hub/base is the showcase with its hand-written records, as-is the derived
// cards describe gives it, target the cards the publishers give it.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { vetValue } from '../scripts/contract.mjs'
import { report, vet } from '../scripts/vet.mjs'
import { check } from '../scripts/check.mjs'
import { cueDir, ensureCue } from '@octolab/hugs/cue'
import { describe, parseArgs, run } from '../scripts/describe.mjs'
import { localHub } from '../scripts/hub.mjs'
import { publish } from '../scripts/publish.mjs'
import { formatRecord, historyOf, notesOf } from '../scripts/record.mjs'
import { dirSource, snapshotIndex, snapshotSource } from '../scripts/source.mjs'

const F = fileURLToPath(new URL('./fixtures', import.meta.url))
const SNAPS = process.env.CORE_FIXTURES ? join(process.env.CORE_FIXTURES, 'snapshots') : join(F, 'core', 'snapshots')
const E2E = join(F, 'e2e')
const TOOLS = ['indexit', 'maintainer', 'reminders']
// The name of the showcase: a local one has no name of its own.
const HUB = 'octolab/skills'
// The gate admits publishers: repository id → owner/repo, no names.
const GATE = { 1230552290: 'octopot/indexit', 325270885: 'octomation/maintainer', 1477481831: 'tact-app/reminders' }
// vet runs cue by name, as a hub does: the cue of ensureCue goes first on
// PATH (the pinned download when PATH has another version), so no other cue
// found by name runs.
const cue = await ensureCue()
const CUE_DIR = cueDir(cue)
if (CUE_DIR) process.env.PATH = `${CUE_DIR}${delimiter}${process.env.PATH}`
const quiet = () => {}
// A hub checkout without git: no hub tags to read.
const noTags = { tags: () => [], show: () => null }
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
// The examples name the version of the action that wrote them; a record
// written now names the version of package.json. The comparisons below read
// both with the version of the writer set aside.
const anyVersion = (text) => String(text).replace(/("written_by": "octomation\/skills-action@)v\d+\.\d+\.\d+"/g, '$1vX.Y.Z"')
const sameRecord = (a, b) => assert.deepEqual(JSON.parse(anyVersion(JSON.stringify(a, null, 2))), JSON.parse(anyVersion(JSON.stringify(b, null, 2))))

// withHistory writes the file of the current version of every card, as
// publish writes it with the card: the states hold the cards only.
const withHistory = (root) => {
  for (const tool of TOOLS) {
    const rec = json(join(root, 'catalog', tool, 'index.json'))
    mkdirSync(join(root, 'history', tool), { recursive: true })
    const ref = rec.profile === 'published' ? `${tool}--${rec.tag}` : null
    writeFileSync(join(root, 'history', tool, `${rec.tag}.json`), formatRecord(historyOf(rec, { listedAt: '2026-11-22T18:42:49Z', notes: notesOf(rec), ref })))
  }
  return root
}

// What vet says of plugin.json and marketplace.json as the showcase had them
// before the action: off the rule of the action, which publish writes.
const OLD_MANIFEST = /^(plugins\/\w+\/\.claude-plugin\/plugin\.json: (description|author\.name|author\.url) is |\.claude-plugin\/marketplace\.json: \w+: the description is not the one of its main SKILL\.md(;|$))/

const hubCopy = (state = null) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-e2e-'))
  cpSync(join(E2E, 'hub', 'base'), root, { recursive: true })
  if (state) {
    rmSync(join(root, 'catalog'), { recursive: true, force: true })
    cpSync(join(E2E, 'hub', 'states', state), root, { recursive: true })
  }
  return root
}

const index = snapshotIndex(SNAPS)
// A repository by its id, or by its owner/name (describe reads a tool
// without a card by the name of its provenance.json).
const sourceFor = (ref) => {
  const dir = String(ref).includes('/') ? index.byName.get(String(ref).toLowerCase()) : index.byId.get(String(ref))
  if (!dir) throw new Error(`no snapshot of repository ${ref}`)
  return snapshotSource(dir)
}

// The repositories in the target state: topics declared, thumb.png at the tag.
const targetSourceFor = (id) => {
  const tool = TOOLS.find((t) => String(publisher(t).id) === String(id))
  return tool ? publisher(tool).source : sourceFor(id)
}

const publisher = (tool) => {
  const P = join(E2E, 'publisher', tool)
  const pj = json(join(P, 'publisher.json'))
  const snap = join(SNAPS, pj.snapshot)
  return {
    P,
    pj,
    snap,
    tag: json(join(snap, 'release.json')).tag_name,
    id: json(join(snap, 'repo.json')).id,
    source: snapshotSource(snap, { skills: join(P, 'skills'), overlay: pj.topics, thumb: join(P, 'thumb.png') }),
  }
}

// The files describe writes, as the catalog's stub of the state as-is has them.
const STATE_FILES = (state) => {
  const out = []
  const walk = (dir, rel = '') => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(dir, r)
      else out.push(r)
    }
  }
  walk(join(E2E, 'hub', 'states', state))
  return out.sort()
}

test('describe over the hub as it is gives the records of the catalog stub as-is, and their history', async () => {
  const root = hubCopy()
  // The manifests stay as the old pin left them: the next publication brings
  // them to the rule, describe does not.
  const manifests = (dir) => [join('.claude-plugin', 'marketplace.json'), ...TOOLS.map((t) => join('plugins', t, '.claude-plugin', 'plugin.json'))].map((rel) => readFileSync(join(dir, rel), 'utf8'))
  const before = manifests(root)
  const res = await run({ root }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.deepEqual(res.skipped, [])
  assert.deepEqual(res.described, TOOLS.map((tool) => ({ tool, action: 'replaced-by-derived' })))
  assert.deepEqual(manifests(root), before)
  // ownership.yml gets the line of every tool it describes.
  for (const rel of STATE_FILES('as-is')) {
    if (rel.endsWith('.txt') || !(rel.startsWith('catalog') || rel === 'ownership.yml')) continue
    const [got, want] = [readFileSync(join(root, rel)), readFileSync(join(E2E, 'hub', 'states', 'as-is', rel))]
    if (rel.endsWith('.json')) assert.equal(anyVersion(got), anyVersion(want), `${rel}: bytes`)
    else assert.ok(got.equals(want), `${rel}: bytes`)
  }
  // The hand-written pictures of the old records go; a derived record
  // without docs/public/thumb.png in the repository has none.
  for (const tool of TOOLS) assert.deepEqual(readdirSync(join(root, 'catalog', tool)), ['index.json'])
  // Without hub tags the history is the current version: from the record.
  for (const tool of TOOLS) {
    const rec = json(join(root, 'catalog', tool, 'index.json'))
    const h = json(join(root, 'history', tool, `${rec.tag}.json`))
    assert.deepEqual([h.profile, h.sha, h.listed_at, h.ref], ['derived', rec.sha, null, null])
    assert.deepEqual(vetValue(cue, '#SkillsVersion', h), [])
    assert.deepEqual(vetValue(cue, '#SkillsRecord', rec), [])
  }
  // The check of the showcase after it, in the transition mode: the cards
  // and the files of their versions pass; the manifests the old pin wrote
  // under the derived cards are warnings, until each tool publishes again.
  assert.ok(res.ok, res.checked.problems.join('\n'))
  assert.equal(res.checked.warnings.filter((w) => OLD_MANIFEST.test(w)).length, 3 * TOOLS.length + TOOLS.length)
  assert.ok(res.checked.warnings.every((w) => !OLD_MANIFEST.test(w) || /; the next publication of \w+ \(publish again\) restores the rule$/.test(w)))
  // strict accepts the rule only: the same lines are problems.
  const strict = vet({ hub: root, mode: 'strict' })
  assert.deepEqual(strict.problems.filter((p) => !OLD_MANIFEST.test(p)), [])
  assert.equal(strict.problems.length, 3 * TOOLS.length + TOOLS.length)
  assert.match(strict.summary, /, mode strict$/)
  assert.ok(res.warnings.some((w) => w.code === 'no-declaration'))
  const again = await run({ root }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.equal(again.changes.size, 0, 'a second run changes nothing')
})

test('describe commits nothing; with --out it leaves the checkout as it was', async () => {
  const root = hubCopy()
  const before = readFileSync(join(root, 'catalog', 'indexit', 'index.json'))
  const out = mkdtempSync(join(tmpdir(), 'skills-out-'))
  const res = await run({ root, out }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.ok(res.ok)
  assert.ok(readFileSync(join(root, 'catalog', 'indexit', 'index.json')).equals(before))
  assert.ok(!existsSync(join(root, 'history')))
  assert.ok(existsSync(join(out, 'catalog', 'indexit', 'index.json')))
  assert.ok(existsSync(join(out, 'history', 'indexit', 'v0.4.2.json')))
  assert.equal(localHub(root).commits.length, 0)
})

test('describe reports a failed check of the working copy', async () => {
  const root = hubCopy()
  // A stray plugin without provenance breaks vet; describe does not touch it.
  mkdirSync(join(root, 'plugins', 'stray', '.claude-plugin'), { recursive: true })
  writeFileSync(join(root, 'plugins', 'stray', '.claude-plugin', 'plugin.json'), '{"name":"stray"}\n')
  const out = []
  const res = await run({ root }, { sourceFor, git: noTags, log: quiet, write: (s) => out.push(s) })
  assert.equal(res.ok, false)
  assert.match(out.join(''), /FAIL/)
})

test('describe isolates a tool it cannot describe', async () => {
  const root = hubCopy()
  // The repository of maintainer cannot be read.
  const partial = (ref) => (/maintainer|^325270885$/i.test(String(ref)) ? assert.fail(`no repository ${ref}`) : sourceFor(ref))
  const res = await describe({ root }, { sourceFor: partial, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [{ tool: 'maintainer', reason: 'error: no repository octomation/maintainer' }])
  assert.deepEqual(res.described.map((d) => d.tool), ['indexit', 'reminders'])
  assert.ok(![...res.changes.keys()].some((p) => p.includes('/maintainer/')))
  // The marketplace keeps maintainer's entry as it was.
  const market = JSON.parse(res.changes.get('.claude-plugin/marketplace.json') ?? readFileSync(join(root, '.claude-plugin/marketplace.json')))
  assert.deepEqual(market.plugins.map((p) => p.name), TOOLS)
})

test('describe skips a record of a newer schema', async () => {
  const root = hubCopy('as-is')
  const path = join(root, 'catalog', 'indexit', 'index.json')
  writeFileSync(path, JSON.stringify({ ...json(path), schema: 3 }))
  const res = await describe({ root }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped.map((s) => s.tool), ['indexit'])
  assert.match(res.skipped[0].reason, /schema 3/)
  assert.ok(![...res.changes.keys()].some((p) => p.includes('/indexit/')))
})

test('describe over the stub states: a derived record is written again, a published one is kept', async () => {
  for (const state of ['as-is', 'target']) {
    const root = hubCopy(state)
    const res = await describe({ root }, { sourceFor: state === 'as-is' ? sourceFor : targetSourceFor, git: noTags, log: quiet })
    assert.deepEqual(res.skipped, [], state)
    for (const { tool, action } of res.described) {
      const rec = json(join(root, 'catalog', tool, 'index.json'))
      assert.equal(action, rec.profile === 'published' ? 'kept' : 'replaced-by-derived', `${state}/${tool}`)
      if (action === 'kept') assert.ok(![...res.changes.keys()].some((p) => p.startsWith(`catalog/${tool}/`) || p.startsWith(`plugins/${tool}/`)), `${state}/${tool}`)
    }
    // In as-is nothing changed in the repositories since the records were
    // written: describe writes them again as they are.
    if (state === 'as-is') for (const [p, bytes] of res.changes) if (p.startsWith('catalog/')) {
      if (p.endsWith('.json')) assert.equal(anyVersion(bytes), anyVersion(readFileSync(join(root, p))), `${state}: ${p}`)
      else assert.ok(Buffer.from(bytes).equals(readFileSync(join(root, p))), `${state}: ${p}`)
    }
  }
})

test('describe keeps a published record even when the repository changed: a publication again updates it', async () => {
  const root = hubCopy('target')
  const changed = (id) => {
    const s = sourceFor(id)
    if (String(id) !== '325270885') return s
    return { ...s, repo: async () => ({ ...(await s.repo()), description: '🧰 Something new.', topics: ['kind--cli', 'theme--dev-workflow', 'go'] }) }
  }
  const res = await describe({ root, tool: 'maintainer' }, { sourceFor: changed, git: noTags, log: quiet })
  assert.deepEqual(res.described, [{ tool: 'maintainer', action: 'kept' }])
  assert.equal(res.changes.get('catalog/maintainer/index.json'), undefined)
})

test('describe puts the neighbours of the links files into a derived record', async () => {
  const root = hubCopy()
  const brew = { type: 'brew', showcase: 'octolab/homebrew-tap', name: 'maintainer', tag: 'v0.6.2', package: 'formula', service: true }
  const install = { type: 'install', showcase: 'octolab/install', name: 'indexit', tag: 'v0.4.2', since: 'v0.4.2', platforms: ['darwin/arm64', 'linux/amd64'] }
  // The link of a skills showcase to itself is dropped.
  const own = { type: 'skills', showcase: HUB, name: 'indexit', tag: 'v0.4.2', skills: ['indexit'] }
  const links = [
    { 325270885: { repository: 'octomation/maintainer', ...brew } },
    // matched by the name when the id differs; any case
    { 1: { repository: 'OCTOPOT/indexit', ...install }, 2: { repository: 'octopot/indexit', ...own } },
  ]
  const res = await describe({ root, links, repository: HUB }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(JSON.parse(res.changes.get('catalog/maintainer/index.json')).neighbors, [brew])
  assert.deepEqual(JSON.parse(res.changes.get('catalog/indexit/index.json')).neighbors, [install])
  assert.deepEqual(JSON.parse(res.changes.get('catalog/reminders/index.json')).neighbors, [])
  // A link of no contract: a warning, and the card has no neighbours.
  const bad = await describe({ root: hubCopy(), links: [{ 325270885: { repository: 'octomation/maintainer', ...brew, url: 'https://brew.octolab.org/maintainer/' } }], repository: HUB }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(JSON.parse(bad.changes.get('catalog/maintainer/index.json')).neighbors, [])
  assert.ok(bad.warnings.some((w) => w.tool === 'maintainer' && w.code === 'neighbors' && /not the links of contract 1/.test(w.detail)))
})

for (const tool of TOOLS) {
  test(`publish ${tool} at its tag gives the published example`, async () => {
    const root = hubCopy()
    for (const d of ['plugins', 'catalog']) rmSync(join(root, d, tool), { recursive: true, force: true })
    // Nothing of the tool is left in the showcase, its entry of the marketplace neither: a first publication.
    const mpath = join(root, '.claude-plugin', 'marketplace.json')
    const m = json(mpath)
    writeFileSync(mpath, JSON.stringify({ ...m, plugins: m.plugins.filter((e) => e.name !== tool) }, null, 2) + '\n')
    // ownership.yml holds the other tools: the first publication claims the name.
    const lines = readFileSync(join(E2E, 'hub', 'states', 'target', 'ownership.yml'), 'utf8')
    writeFileSync(join(root, 'ownership.yml'), lines.split('\n').filter((l) => !l.startsWith(`${tool}: `)).join('\n'))
    const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
    const p = publisher(tool)
    const said = []
    const out = await publish({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag, callerId: String(p.id) }, { source: p.source, hub, log: (l) => said.push(l), wait: async () => {} })
    assert.equal(out.changed, true)
    assert.equal(readFileSync(join(root, 'ownership.yml'), 'utf8'), lines)
    assert.ok(hub.commits[0].paths.includes('ownership.yml'))
    assert.ok(said.includes(`::notice::ownership.yml: ${tool} is claimed for ${(await p.source.repo()).full_name} (repository ${p.id}) by this publication`), said.join('\n'))
    assert.equal(out['catalog-tag'], `${tool}--${p.tag}`)
    assert.equal(anyVersion(readFileSync(join(root, 'catalog', tool, 'index.json'))), anyVersion(readFileSync(join(p.P, 'expected.json'))))
    assert.ok(readFileSync(join(root, 'catalog', tool, 'thumb.png')).equals(readFileSync(join(p.P, 'thumb.png'))))
    sameRecord(JSON.parse(out.record), json(join(p.P, 'expected.json')))
    assert.equal(hub.tags()[`${tool}--${p.tag}`], out['catalog-commit'])
    assert.equal(hub.commits.length, 1)
    assert.match(hub.commits[0].message, new RegExp(`^chore\\(${tool}\\): publish ${p.tag}\\n`))
    assert.match(hub.commits[0].message, /\nPublished-by: octomation\/skills-action@v/)
    // The other tools and the header of marketplace.json stay as they were.
    const market = json(join(root, '.claude-plugin', 'marketplace.json'))
    const base = json(join(E2E, 'hub', 'base', '.claude-plugin', 'marketplace.json'))
    assert.deepEqual({ ...market, plugins: undefined }, { ...base, plugins: undefined })
    for (const e of base.plugins.filter((e) => e.name !== tool)) assert.deepEqual(market.plugins.find((m) => m.name === e.name), e)
    // A second run is a no-op.
    const again = await publish({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet, wait: async () => {} })
    assert.equal(again.changed, false)
    assert.equal(hub.commits.length, 1)
    // The card and the file of its version pass the package; the
    // hand-written records of the other tools are refused with their fix.
    assert.deepEqual(vetValue(cue, '#SkillsRecord', json(join(root, 'catalog', tool, 'index.json'))), [])
    const version = json(join(root, 'history', tool, `${p.tag}.json`))
    assert.equal(version.ref, `${tool}--${p.tag}`)
    assert.deepEqual(vetValue(cue, '#SkillsVersion', version), [])
    const checked = vet({ hub: root })
    const others = TOOLS.filter((t) => t !== tool)
    assert.deepEqual(checked.problems.filter((p) => !OLD_MANIFEST.test(p) && !/: not of contract 1: it carries link or publisher, .*; publish \w+ again with this version$/.test(p)), [])
    assert.deepEqual(checked.problems.filter((p) => p.includes(`/${tool}/`) || p.includes(` ${tool}:`)), [])
    assert.equal(checked.problems.filter((p) => !OLD_MANIFEST.test(p)).length, others.length)
  })
}

test('publish refuses the same version with other content: a published release is frozen', async () => {
  const root = hubCopy('as-is')
  const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  const p = publisher('indexit')
  await assert.rejects(
    publish({ catalog: HUB, tool: 'indexit', ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet, wait: async () => {} }),
    /indexit 0\.4\.2 is on main with different content/,
  )
  assert.equal(hub.commits.length, 0)
})

test('publish refuses a repository the gate does not admit, and an old form of the gate', async () => {
  const root = hubCopy()
  rmSync(join(root, 'plugins', 'maintainer'), { recursive: true })
  const p = publisher('maintainer')
  for (const [gate, re] of [
    [null, /^Error: PUB_SKILLS: the hub has no such variable; then rerun the failed job$/],
    ['[1]', /^Error: PUB_SKILLS: not a JSON object$/],
    // The form of v0.3.4 and earlier: names to ids.
    [JSON.stringify({ maintainer: 325270885, review: 325270885 }), /^Error: PUB_SKILLS: a key is not a repository id; the gate is \{"<repository id>": "owner\/repo"\}$/],
    [JSON.stringify({ 1230552290: 'octopot/indexit' }), /^Error: PUB_SKILLS: octomation\/maintainer \(325270885\) is not admitted to publish; then rerun the failed job$/],
  ]) {
    const hub = localHub(root, { variables: gate === null ? {} : { PUB_SKILLS: gate } })
    await assert.rejects(publish({ catalog: HUB, tool: 'maintainer', ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet }), re)
    assert.equal(hub.commits.length, 0)
  }
})

test('publish refuses a plugin name ownership.yml gives to another repository; no gate is involved', async () => {
  const root = withHistory(hubCopy('target'))
  // indexit's repository, admitted, publishes its skills as the plugin maintainer.
  const p = publisher('indexit')
  const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  const source = { ...p.source, dir: async (path, ref) => p.source.dir(path.replace('skills/maintainer', 'skills/indexit'), ref) }
  await assert.rejects(
    publish({ catalog: HUB, tool: 'maintainer', tag: p.tag }, { source, hub, log: quiet }),
    /^Error: maintainer is held by octomation\/maintainer \(repository 325270885\) in ownership\.yml; choose another name, or a maintainer moves the line$/,
  )
  assert.equal(hub.commits.length, 0)
})

test('the full migration: publish all three after describe, then vet', async () => {
  const root = hubCopy()
  const res = await run({ root }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.deepEqual(res.skipped, [])
  const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  for (const tool of TOOLS) {
    const p = publisher(tool)
    for (const d of ['plugins', 'catalog']) rmSync(join(root, d, tool), { recursive: true, force: true })
    await publish({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet, wait: async () => {} })
  }
  // The files of the records are those of the catalog's stub target, byte for
  // byte; provenance.json is not compared: the stub's SKILL.md files are a
  // model whose bytes, and so digests, the contract does not fix.
  for (const rel of STATE_FILES('target')) {
    if (rel.endsWith('.txt') || rel.endsWith('provenance.json') || rel.includes('/skills/')) continue
    const [got, want] = [readFileSync(join(root, rel)), readFileSync(join(E2E, 'hub', 'states', 'target', rel))]
    if (rel.endsWith('.json')) assert.equal(anyVersion(got), anyVersion(want), `${rel}: bytes`)
    else assert.ok(got.equals(want), `${rel}: bytes`)
  }
  const checked = vet({ hub: root })
  assert.ok(checked.ok, checked.problems.join('\n'))
  const after = await describe({ root }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.deepEqual(after.described.map((d) => d.action), ['kept', 'kept', 'kept'])
  assert.equal(after.changes.size, 0)
  // Let CI run the proposed site reader and the deployed validator on
  // exactly the publication that passed the byte comparisons above.
  const output = process.env.SKILLS_REPLAY_DIR
  if (output) {
    mkdirSync(output)
    cpSync(root, output, { recursive: true })
  }
})

test('vet refuses the states of the showcase before describe and publish, naming the fix', async () => {
  // The hand-written records of the showcase as it was.
  const base = vet({ hub: hubCopy() })
  assert.deepEqual(base.problems.filter((p) => !OLD_MANIFEST.test(p)), [
    ...TOOLS.map((t) => `catalog/${t}/index.json: not of contract 1: it carries link or publisher, as the records of skills-action v0.3.3 and earlier and the hand-written ones before them; publish ${t} again with this version`),
    'ownership.yml is missing; every showcase holds its names in it',
  ])
  // The cards of as-is and target without the files of their versions.
  for (const state of ['as-is', 'target']) {
    const t = vet({ hub: hubCopy(state) })
    assert.deepEqual(t.problems.filter((p) => !/^catalog\/\w+\/index\.json: version v[\d.]+ without its file history\/\w+\/v[\d.]+\.json; publish \w+ again$/.test(p)), [], state)
    assert.equal(t.problems.length, TOOLS.length, state)
  }
  // A card behind its artifact: the publication of another version that
  // did not reach the card.
  const root = withHistory(hubCopy('target'))
  const prov = join(root, 'plugins', 'reminders', 'provenance.json')
  writeFileSync(prov, JSON.stringify({ ...json(prov), version: '0.1.1', source: { ...json(prov).source, tag: 'v0.1.1' } }, null, 2) + '\n')
  assert.deepEqual(vet({ hub: root }).problems, ['catalog/reminders/index.json: tag v0.1.0, provenance.json v0.1.1: the card is behind plugins/reminders; publish reminders again: run the Hubs workflow (cd.hub.yml) of tact-app/reminders by hand with an empty tag', 'plugins/reminders/.claude-plugin/plugin.json: version is "0.1.0", the rule gives "0.1.1"'])
})

test('vet: a plugin name belongs to the repository of its line in ownership.yml', async () => {
  const ok = vet({ hub: withHistory(hubCopy('target')) })
  assert.ok(ok.ok, ok.problems.join('\n'))
  assert.match(ok.summary, /, 3 lines of ownership\.yml, /)
  // A file of a version of another repository than the line.
  const root = withHistory(hubCopy('target'))
  const file = join(root, 'history', 'indexit', 'v0.4.2.json')
  writeFileSync(file, JSON.stringify({ ...json(file), repository_id: 325270885 }, null, 2) + '\n')
  assert.ok(vet({ hub: root }).problems.includes('history/indexit/v0.4.2.json: repository 325270885 does not hold indexit; ownership.yml gives it to octopot/indexit (1230552290)'))
  // A card of another repository than the line, and its file with it.
  const card = withHistory(hubCopy('target'))
  for (const rel of ['catalog/reminders/index.json', 'history/reminders/v0.1.0.json']) writeFileSync(join(card, rel), JSON.stringify({ ...json(join(card, rel)), repository_id: 1230552290 }, null, 2) + '\n')
  assert.deepEqual(vet({ hub: card }).problems, [
    'catalog/reminders/index.json: repository 1230552290 does not hold reminders; ownership.yml gives it to tact-app/reminders (1477481831)',
    'history/reminders/v0.1.0.json: repository 1230552290 does not hold reminders; ownership.yml gives it to tact-app/reminders (1477481831)',
  ])
  // A name with records and no line; the label decides nothing.
  const bare = withHistory(hubCopy('target'))
  writeFileSync(join(bare, 'ownership.yml'), 'indexit: {"1230552290": "someone/else"}\nmaintainer: {"325270885": "octomation/maintainer"}\n')
  assert.deepEqual(vet({ hub: bare }).problems, ['reminders has records but no line in ownership.yml'])
  // A line without records reserves a name: no message.
  const reserved = withHistory(hubCopy('target'))
  writeFileSync(join(reserved, 'ownership.yml'), readFileSync(join(reserved, 'ownership.yml'), 'utf8') + 'zeta: {"7": "acme/zeta"}\n')
  assert.deepEqual(vet({ hub: reserved }).problems, [])
  // The file is there and parses.
  const missing = withHistory(hubCopy('target'))
  rmSync(join(missing, 'ownership.yml'))
  assert.deepEqual(vet({ hub: missing }).problems, ['ownership.yml is missing; every showcase holds its names in it'])
  // a directory of that name is no file
  mkdirSync(join(missing, 'ownership.yml'))
  assert.deepEqual(vet({ hub: missing }).problems, ['ownership.yml is missing; every showcase holds its names in it'])
  rmSync(join(missing, 'ownership.yml'), { recursive: true })
  writeFileSync(join(missing, 'ownership.yml'), 'reminders: {"1477481831": "tact-app/reminders"}\nindexit: {"1230552290": "octopot/indexit"}\n')
  assert.deepEqual(vet({ hub: missing }).problems, ['ownership.yml:2: indexit is out of order; lines are sorted by name'])
})

test('vet: one skill name in two plugins passes, with a notice of the skills CLI', async () => {
  const root = hubCopy('target')
  // reminders publishes a skill review too, as maintainer does.
  cpSync(join(root, 'plugins', 'maintainer', 'skills', 'review'), join(root, 'plugins', 'reminders', 'skills', 'review'), { recursive: true })
  const prov = join(root, 'plugins', 'reminders', 'provenance.json')
  const p = json(prov)
  p.skills.review = { path: 'skills/review', digest: json(join(root, 'plugins', 'maintainer', 'provenance.json')).skills.review.digest }
  writeFileSync(prov, JSON.stringify(p, null, 2) + '\n')
  const card = join(root, 'catalog', 'reminders', 'index.json')
  const rec = json(card)
  rec.skills.push(json(join(root, 'catalog', 'maintainer', 'index.json')).skills.find((k) => k.name === 'review'))
  writeFileSync(card, formatRecord(rec))
  withHistory(root)
  const res = vet({ hub: root })
  assert.deepEqual(res.problems, [])
  assert.deepEqual(res.notices, ['skill review is in the plugins maintainer, reminders; the marketplace keeps them apart (maintainer:review, reminders:review), but the skills CLI installs only the first of two skills of one name'])
  const out = []
  assert.equal(report(res, (l) => out.push(l)), 0)
  assert.match(out.join(''), /^notice: skill review is in the plugins maintainer, reminders;/m)
  // Under the action it only informs, a known limitation: a ::notice::,
  // out of Needs attention, on a green step.
  const tmp = mkdtempSync(join(tmpdir(), 'skills-action-run-'))
  const files = { GITHUB_OUTPUT: join(tmp, 'output'), GITHUB_STEP_SUMMARY: join(tmp, 'summary') }
  for (const f of Object.values(files)) writeFileSync(f, '')
  const env = { PATH: [CUE_DIR, process.env.PATH].filter(Boolean).join(delimiter), ...files, RUNNER_TEMP: tmp, INPUT_COMMAND: 'vet', INPUT_PATH: root }
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../dist/scripts/action.mjs', import.meta.url))], { env, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^::notice::skill review is in the plugins maintainer, reminders; the marketplace keeps them apart \(maintainer:review, reminders:review\), but/m)
  assert.doesNotMatch(r.stdout, /^::warning[^:]*::skill review/m)
  assert.doesNotMatch(r.stdout, /^notice: /m)
  const summary = readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8')
  assert.doesNotMatch(summary, /skill review is in the plugins/)
  assert.match(summary, /^### Needs attention\n\n- \*\*skills-action\*\*: tags: not checked;/)
  // the checkout of the test has no tags: a warning too, its Markdown escaped
  assert.ok(summary.endsWith('\n- **skills-action**: tags: not checked; the checkout has no \\<tool\\>--v\\* tags (fetch them with fetch-depth: 0 or git fetch --tags)\n\n'), summary)
  assert.equal(readFileSync(files.GITHUB_OUTPUT, 'utf8'), 'decision=pass\nchanged=false\n')
  assert.deepEqual(readdirSync(tmp).sort(), ['output', 'summary'], 'the file of the warnings is gone')
})

const workingCopy = (tool) => {
  const p = publisher(tool)
  const wc = mkdtempSync(join(tmpdir(), 'skills-wc-'))
  cpSync(join(p.snap, 'README.md'), join(wc, 'README.md'))
  mkdirSync(join(wc, 'docs', 'public'), { recursive: true })
  cpSync(join(p.P, 'thumb.png'), join(wc, 'docs', 'public', 'thumb.png'))
  cpSync(join(p.P, 'skills'), join(wc, 'skills'), { recursive: true })
  return { p, wc }
}

const RELEASE_ONLY = ['schema', 'type', 'profile', 'written_by', 'neighbors', 'tag', 'sha', 'published_at', 'slogan', 'links']

for (const tool of TOOLS) {
  test(`check on the working copy of ${tool} prints the preview of its record`, async () => {
    const { p, wc } = workingCopy(tool)
    // The working copy stands for the showcase: its hugs.json and its gate.
    writeFileSync(join(wc, 'hugs.json'), readFileSync(join(E2E, 'hub', 'base', 'hugs.json')))
    const hub = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
    const res = await check({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag, callerId: String(p.id) }, { source: dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics })), hub, log: quiet })
    assert.deepEqual(res.refusals, [])
    const expected = json(join(p.P, 'expected.json'))
    for (const k of RELEASE_ONLY) delete expected[k]
    assert.deepEqual(res.preview, expected)
    assert.ok(!res.warnings.some((w) => ['slogan', 'published_at', 'links.release'].includes(w.field)))
  })
}

test('check asks the showcase whether publish would be admitted: the gate by id, the plugin name by ownership.yml', async () => {
  const { p, wc } = workingCopy('indexit')
  writeFileSync(join(wc, 'hugs.json'), readFileSync(join(E2E, 'hub', 'base', 'hugs.json')))
  const source = dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics }))
  const inputs = { catalog: HUB, tool: 'indexit', ...p.pj.inputs, tag: p.tag, callerId: String(p.id) }
  const other = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify({ 325270885: 'octomation/maintainer' }) } })
  assert.deepEqual((await check(inputs, { source, hub: other, log: quiet })).refusals, ['PUB_SKILLS: octopot/indexit (1230552290) is not admitted to publish'])
  const old = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify({ indexit: 1230552290 }) } })
  assert.deepEqual((await check(inputs, { source, hub: old, log: quiet })).refusals, ['PUB_SKILLS: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}'])
  // Admitted, by its id; a value of another name is a warning of the gate only.
  const notes = []
  const renamed = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify({ 1230552290: 'octopot/indexit-old' }) } })
  assert.deepEqual((await check(inputs, { source, hub: renamed, log: (l) => notes.push(l) })).refusals, [])
  assert.ok(notes.some((n) => /^::warning title=PUB_SKILLS::PUB_SKILLS: the value of the key of octopot\/indexit is not its owner\/repo/.test(n)), notes.join('\n'))
  // Where the plugin name stands in ownership.yml: no file, or one that cannot
  // be read, is a titled warning, never a silent pass.
  const hub = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  const said = async (h, ownership) => {
    const lines = []
    const res = await check(inputs, { source, hub: h, ownership, log: (l) => lines.push(l) })
    return { refusals: res.refusals, lines: lines.filter((l) => /ownership\.yml|: yours$|: free, /.test(l)) }
  }
  assert.deepEqual(await said(hub), { refusals: [], lines: ['::warning title=ownership.yml::octolab/skills: ownership.yml is missing; every showcase holds its names in it'] })
  const broken = { ...hub, read: async (path) => (path === 'ownership.yml' ? Promise.reject(new Error('GET: 500')) : hub.read(path)) }
  assert.deepEqual(await said(broken), { refusals: [], lines: ['::warning title=ownership.yml::not checked: ownership.yml of octolab/skills is not readable'] })
  writeFileSync(join(wc, 'ownership.yml'), 'indexit: {"1230552290": "octopot/indexit"}\n')
  assert.deepEqual(await said(hub), { refusals: [], lines: ['ownership.yml: indexit: yours'] })
  writeFileSync(join(wc, 'ownership.yml'), 'maintainer: {"325270885": "octomation/maintainer"}\n')
  assert.deepEqual(await said(hub), { refusals: [], lines: ['ownership.yml: indexit: free, claimed by the first publication; a maintainer can reserve it now'] })
  writeFileSync(join(wc, 'ownership.yml'), 'indexit: {"325270885": "octomation/maintainer"}\n')
  assert.deepEqual(await said(hub), { refusals: ['indexit: held by octomation/maintainer (repository 325270885)'], lines: [] })
  writeFileSync(join(wc, 'ownership.yml'), 'indexit: {"325270885": "octomation/maintainer"}')
  assert.deepEqual((await said(hub)).refusals, ['ownership.yml:1: expected <name>: {"<repository id>": "owner/repo"}'])
  // Without a token: the reader of the public file, given to check.
  assert.deepEqual(await said(null, async () => ({ text: 'indexit: {"1230552290": "octopot/indexit"}\n' })), { refusals: [], lines: ['ownership.yml: indexit: yours'] })
  assert.deepEqual(await said(null, async () => ({ unreadable: 'not checked: ownership.yml of octolab/skills is not readable' })), { refusals: [], lines: ['::warning title=ownership.yml::not checked: ownership.yml of octolab/skills is not readable'] })
  assert.deepEqual(await said(null, async () => ({ missing: 'octolab/skills: ownership.yml is missing; every showcase holds its names in it' })), { refusals: [], lines: ['::warning title=ownership.yml::octolab/skills: ownership.yml is missing; every showcase holds its names in it'] })
})

test('check refuses an error of form and prints the occupancy of topics first', async () => {
  const { p, wc } = workingCopy('reminders')
  const own = (await p.source.repo()).topics
  const topics = [...own, 'kind--cli', ...Array.from({ length: 19 - own.length }, (_, i) => `t${i}`)]
  const res = await check({ catalog: HUB, tool: 'reminders', ...p.pj.inputs }, { source: dirSource(wc, snapshotSource(p.snap, { overlay: topics })), log: quiet })
  assert.equal(res.ok, false)
  assert.ok(res.refusals.some((r) => r.startsWith('project.kind: error of form')))
  assert.equal(res.occupancy.used, 20)
  const out = []
  const { print } = await import('../scripts/check.mjs')
  print(res, (s) => out.push(s))
  const text = out.join('')
  assert.ok(text.indexOf('topics: 20 of 20') < text.indexOf('refused: project.kind'))
})

test('check refuses what publish would write as null, and a version off the tag', async () => {
  const { p, wc } = workingCopy('indexit')
  const skill = join(wc, 'skills', 'indexit', 'SKILL.md')
  writeFileSync(skill, readFileSync(skill, 'utf8').replace(/  summary: .*\n/, '  summary: "two  spaces"\n'))
  const res = await check(
    { tool: 'indexit', ...p.pj.inputs, platforms: 'beos', guide: 'http://x', tag: 'v0.5.0' },
    { source: dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics })), log: quiet },
  )
  const text = res.refusals.join('\n')
  assert.match(text, /platforms: input platforms must name/)
  assert.match(text, /guide: input guide must be an https URL/)
  assert.match(text, /skills\[0\]\.summary/)
  assert.match(text, /metadata\.version 0\.4\.2 does not match v0\.5\.0/)
  assert.equal(res.preview.platforms, null)
})

// report is exercised by describe; keep the import used for the CLI shape.
void report

test('describe reads no gate: the repository of a tool without a card is the one of its history, else the name of provenance.json', async () => {
  // The hand-written records are no cards: the names of provenance.json, with a warning naming the id found.
  const res = await describe({ root: hubCopy() }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [])
  const byName = res.warnings.filter((w) => w.code === 'by-name')
  assert.deepEqual(byName.map((w) => w.tool), TOOLS)
  assert.match(byName.find((w) => w.tool === 'maintainer').detail, /^no card or file of a version gives the repository of maintainer: 325270885, read by the name octomation\/maintainer of provenance\.json; make sure it is the publisher's/)
  // A file of a version gives the id: provenance.json may name the repository before a rename.
  const root = hubCopy()
  mkdirSync(join(root, 'history', 'indexit'), { recursive: true })
  writeFileSync(join(root, 'history', 'indexit', 'v0.4.1.json'), JSON.stringify({ repository_id: 1230552290 }))
  const prov = join(root, 'plugins', 'indexit', 'provenance.json')
  writeFileSync(prov, JSON.stringify({ ...json(prov), source: { ...json(prov).source, repository: 'octopot/indexit-old' } }, null, 2) + '\n')
  const byHistory = await describe({ root, tool: 'indexit' }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(byHistory.described, [{ tool: 'indexit', action: 'replaced-by-derived' }])
  assert.ok(!byHistory.warnings.some((w) => w.code === 'by-name'))
  assert.ok(byHistory.warnings.some((w) => w.code === 'renamed' && /provenance\.json names octopot\/indexit-old, the repository 1230552290 is octopot\/indexit/.test(w.detail)))
  // Files of versions of two repositories: without ownership.yml nothing is
  // seeded, a maintainer decides; with a file, the tool is skipped.
  writeFileSync(join(root, 'history', 'indexit', 'v0.4.0.json'), JSON.stringify({ repository_id: 325270885 }))
  await assert.rejects(describe({ root, tool: 'indexit' }, { sourceFor, git: noTags, log: quiet }), /^Error: describe: ownership\.yml is missing, and the records of indexit name the repositories 325270885, 1230552290: a maintainer writes the line of indexit$/)
  writeFileSync(join(root, 'ownership.yml'), '')
  const two = await describe({ root, tool: 'indexit' }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(two.skipped, [{ tool: 'indexit', reason: 'the files of the versions of indexit name 2 repositories; a plugin name belongs to one repository: fix history/indexit/ first' }])
  // The option of the gate is gone.
  assert.throws(() => parseArgs([root, '--gate', 'gate.json']), /describe: unknown option --gate/)
})

test('describe takes the repository of a tool from its line of ownership.yml, and gives a tool without one its line', async () => {
  // A line names the repository: no read by the name of provenance.json.
  const root = hubCopy()
  writeFileSync(join(root, 'ownership.yml'), 'indexit: {"1230552290": "octopot/indexit"}\n')
  const res = await describe({ root }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [])
  assert.deepEqual(res.warnings.filter((w) => w.code === 'by-name').map((w) => w.tool), ['maintainer', 'reminders'])
  assert.equal(res.changes.get('ownership.yml').toString(), readFileSync(join(E2E, 'hub', 'states', 'as-is', 'ownership.yml'), 'utf8'))
  // A kept card of another repository than its line skips the tool.
  const kept = hubCopy('target')
  writeFileSync(join(kept, 'ownership.yml'), 'indexit: {"7": "acme/indexit"}\nmaintainer: {"325270885": "octomation/maintainer"}\nreminders: {"1477481831": "tact-app/reminders"}\n')
  const other = await describe({ root: kept }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.deepEqual(other.skipped, [{ tool: 'indexit', reason: 'catalog/indexit/index.json: repository 1230552290 does not hold indexit; ownership.yml gives it to acme/indexit (7)' }])
  assert.ok(!other.changes.has('ownership.yml'))
  // A missing file is seeded from the records first: the lines of the cards.
  const seeded = hubCopy('target')
  const lines = readFileSync(join(seeded, 'ownership.yml'), 'utf8')
  rmSync(join(seeded, 'ownership.yml'))
  const { seedOwnership } = await import('../scripts/describe.mjs')
  const { localHub: hubOf } = await import('../scripts/hub.mjs')
  const { serialize } = await import('../scripts/ownership.mjs')
  assert.equal(serialize(await seedOwnership(hubOf(seeded))), lines)
  const fresh = await describe({ root: seeded }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.equal(fresh.changes.get('ownership.yml').toString(), lines)
  // A file that does not parse stops describe.
  writeFileSync(join(kept, 'ownership.yml'), 'indexit: {"7": "acme/indexit"}')
  await assert.rejects(describe({ root: kept }, { sourceFor: targetSourceFor, git: noTags, log: quiet }), /^Error: describe: ownership\.yml:1: expected <name>: \{"<repository id>": "owner\/repo"\}$/)
})

test('describe removes the files of the old record beside it when it writes a derived one', async () => {
  const root = hubCopy()
  writeFileSync(join(root, 'catalog', 'indexit', 'og.png'), 'old preview')
  const res = await describe({ root }, { sourceFor, git: noTags, log: quiet })
  assert.equal(res.changes.get('catalog/indexit/icon.svg'), null)
  assert.equal(res.changes.get('catalog/indexit/og.png'), null)
  assert.equal(res.changes.get('catalog/maintainer/icon.svg'), null)
})

test('describe fills the history of every version the hub had, by its tags, with the facts of the publisher', async () => {
  const root = hubCopy('as-is')
  const g = (...a) => spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { encoding: 'utf8' })
  // An older version of indexit in the hub: its provenance.json at a tag.
  const prov = json(join(root, 'plugins', 'indexit', 'provenance.json'))
  const old = { ...prov, version: '0.4.1', source: { ...prov.source, tag: 'v0.4.1', commit: 'a'.repeat(40) } }
  g('init', '-q')
  writeFileSync(join(root, 'plugins', 'indexit', 'provenance.json'), JSON.stringify(old))
  g('add', '-A'); g('commit', '-qm', 'old'); g('tag', 'indexit--v0.4.1')
  writeFileSync(join(root, 'plugins', 'indexit', 'provenance.json'), JSON.stringify(prov, null, 2) + '\n')
  g('add', '-A'); g('commit', '-qm', 'new'); g('tag', 'indexit--v0.4.2')
  const known = (id) => {
    const s = sourceFor(id)
    if (String(id) !== '1230552290') return s
    return {
      ...s,
      resolveTag: async (tag) => (tag === 'v0.4.1' ? { commit: 'a'.repeat(40), annotated: true, verified: true } : s.resolveTag(tag)),
      release: async (tag) => (tag === 'v0.4.1' ? null : s.release(tag)),
    }
  }
  const res = await describe({ root, tool: 'indexit' }, { sourceFor: known, log: quiet })
  const h1 = JSON.parse(res.changes.get('history/indexit/v0.4.1.json'))
  assert.equal(h1.profile, 'derived')
  assert.equal(h1.sha, 'a'.repeat(40))
  assert.deepEqual([h1.published_at, h1.slogan, h1.links.release], [null, null, null])
  assert.match(h1.listed_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
  assert.ok(res.changes.has('history/indexit/v0.4.2.json'))
  // The tag of the publisher at another commit: no file, a warning.
  const moved = (id) => {
    const k = known(id)
    return { ...k, resolveTag: async (tag) => (tag === 'v0.4.1' ? { commit: 'b'.repeat(40), annotated: true, verified: true } : k.resolveTag(tag)) }
  }
  const other = await describe({ root, tool: 'indexit' }, { sourceFor: moved, log: quiet })
  assert.ok(!other.changes.has('history/indexit/v0.4.1.json'))
  assert.ok(other.warnings.some((w) => w.code === 'history'))
})

test('vet hashes the skill folders and checks the tags of the showcase', () => {
  const root = withHistory(hubCopy('target'))
  assert.ok(vet({ hub: root }).ok)
  writeFileSync(join(root, 'plugins', 'indexit', 'skills', 'indexit', 'SKILL.md'), '\n', { flag: 'a' })
  const tampered = vet({ hub: root })
  assert.ok(tampered.problems.some((p) => /^plugins\/indexit\/skills\/indexit: hashes to sha256:\w+, provenance\.json records sha256:/.test(p)), tampered.problems.join('\n'))
  // A git checkout of the showcase: tags of the published versions.
  const git = mkdtempSync(join(tmpdir(), 'skills-git-'))
  cpSync(withHistory(hubCopy('target')), git, { recursive: true })
  const g = (...a) => spawnSync('git', ['-C', git, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { encoding: 'utf8' })
  g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'hub')
  const missing = vet({ hub: git })
  assert.ok(missing.ok)
  assert.ok(missing.warnings.some((w) => /^tags: not checked/.test(w)))
  for (const [t, v] of [['indexit', '0.4.2'], ['maintainer', '0.6.2'], ['reminders', '0.1.0']]) g('tag', `${t}--v${v}`)
  g('tag', 'indexit--vx')
  const tagged = vet({ hub: git })
  assert.deepEqual(tagged.problems, ['tag indexit--vx: not <tool>--v<version>'])
  // A tag publish has not set yet: it sets it right after its commit.
  g('tag', '-d', 'indexit--vx'); g('tag', '-d', 'reminders--v0.1.0')
  const behind = vet({ hub: git })
  assert.ok(behind.ok)
  assert.ok(behind.warnings.includes('plugins/reminders: no tag reminders--v0.1.0 for the published version; publish sets it right after its commit'))
  assert.ok(behind.warnings.includes('history/reminders/v0.1.0.json: ref reminders--v0.1.0 is not a tag of the checkout'))
  // strict wants them.
  assert.deepEqual(vet({ hub: git, mode: 'strict' }).problems, ['plugins/reminders: no tag reminders--v0.1.0 for the published version; publish sets it right after its commit', 'history/reminders/v0.1.0.json: ref reminders--v0.1.0 is not a tag of the checkout'])
})

test('vet: the identity of plugin.json is a problem in both modes; a renamed repository and a plugin without a card only in strict', () => {
  const root = withHistory(hubCopy('as-is'))
  const pjPath = join(root, 'plugins', 'indexit', '.claude-plugin', 'plugin.json')
  const pj = json(pjPath)
  for (const mode of ['transition', 'strict']) {
    writeFileSync(pjPath, JSON.stringify({ ...pj, name: 'other' }))
    assert.ok(vet({ hub: root, mode }).problems.includes('plugins/indexit/.claude-plugin/plugin.json: name is "other", not indexit'), mode)
  }
  // The repository of provenance.json, in any case: a rename, in transition only.
  const prov = json(join(root, 'plugins', 'indexit', 'provenance.json'))
  writeFileSync(pjPath, JSON.stringify({ ...pj, repository: `https://github.com/${prov.source.repository.toUpperCase()}` }))
  assert.ok(!vet({ hub: root }).problems.some((p) => p.includes('plugin.json: repository')))
  assert.ok(vet({ hub: root, mode: 'strict' }).problems.some((p) => p.startsWith('plugins/indexit/.claude-plugin/plugin.json: repository is ')))
  // A card published by this version: its inventory follows the rule in both modes.
  const pub = withHistory(hubCopy('target'))
  const mPath = join(pub, '.claude-plugin', 'marketplace.json')
  const m = json(mPath)
  writeFileSync(mPath, JSON.stringify({ ...m, plugins: m.plugins.map((p) => (p.name === 'indexit' ? { ...p, description: 'By hand.' } : p)) }))
  assert.ok(vet({ hub: pub }).problems.includes('.claude-plugin/marketplace.json: indexit: the description is not the one of its main SKILL.md'))
  // A plugin without its card yet.
  const bare = withHistory(hubCopy('target'))
  rmSync(join(bare, 'catalog', 'maintainer'), { recursive: true })
  rmSync(join(bare, 'history', 'maintainer'), { recursive: true })
  const t = vet({ hub: bare })
  assert.ok(t.ok, t.problems.join('\n'))
  assert.ok(t.warnings.includes('plugins/maintainer: no card yet; describe in the showcase writes a derived one'))
  assert.ok(vet({ hub: bare, mode: 'strict' }).problems.includes('plugins/maintainer: no card catalog/maintainer/index.json; describe in the showcase writes a derived one'))
  // Its marketplace entry as an old pin wrote it: a warning too, until it publishes.
  const bm = join(bare, '.claude-plugin', 'marketplace.json')
  writeFileSync(bm, JSON.stringify({ ...json(bm), plugins: json(bm).plugins.map((p) => (p.name === 'maintainer' ? { ...p, description: 'By hand.' } : p)) }))
  assert.ok(vet({ hub: bare }).ok)
  assert.ok(vet({ hub: bare, mode: 'strict' }).problems.includes('.claude-plugin/marketplace.json: maintainer: the description is not the one of its main SKILL.md'))
})

test('vet refuses a root that does not exist instead of passing an empty hub', () => {
  const res = vet({ hub: join(tmpdir(), 'no-such-hub-' + process.pid) })
  assert.equal(res.ok, false)
  assert.match(res.problems[0], /no such directory$/)
})

test('check refuses a prerelease metadata.version with no tag given', async () => {
  const { p, wc } = workingCopy('indexit')
  const skill = join(wc, 'skills', 'indexit', 'SKILL.md')
  writeFileSync(skill, readFileSync(skill, 'utf8').replace(/version: "0\.4\.2"/, 'version: "0.4.3-rc.1"').replace(/tool-version-range: ".*"/, 'tool-version-range: "=0.4.3-rc.1"'))
  const res = await check({ catalog: HUB, tool: 'indexit', ...p.pj.inputs }, { source: dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics })), log: quiet })
  assert.match(res.refusals.join('\n'), /metadata\.version 0\.4\.3-rc\.1: prereleases are not published to the hub/)
})

test('check refuses skills of differing versions and warns on platforms off the tool', async () => {
  const { p, wc } = workingCopy('maintainer')
  const review = join(wc, 'skills', 'review', 'SKILL.md')
  const main = join(wc, 'skills', 'maintainer', 'SKILL.md')
  writeFileSync(review, readFileSync(review, 'utf8').replace('version: "0.6.2"', 'version: "0.6.3"').replace('">=0.6.2 <0.7.0"', '">=0.6.3 <0.7.0"').replace('  version: "0.6.3"', '  platforms: "macos linux windows"\n  version: "0.6.3"'))
  const src = dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics }))
  const res = await check({ catalog: HUB, tool: 'maintainer', ...p.pj.inputs, platforms: 'macos' }, { source: src, log: quiet })
  assert.match(res.refusals.join('\n'), /metadata\.version differs between the skills \(maintainer 0\.6\.2, review 0\.6\.3\)/)
  const w = res.warnings.map((x) => `${x.field} ${x.code}`)
  assert.ok(w.includes('skills[0].platforms platforms-main'), w.join('\n'))
  assert.ok(w.includes('skills[1].platforms platforms-extra'), w.join('\n'))
  // No range at all is named as missing.
  writeFileSync(main, readFileSync(main, 'utf8').replace(/  tool-version-range: .*\n/, ''))
  const again = await check({ catalog: HUB, tool: 'maintainer', ...p.pj.inputs }, { source: src, log: quiet })
  assert.match(again.refusals.join('\n'), /metadata\.tool-version-range: required/)
})

test('vet checks the history: the contract of a version file, its name and repository, the file of the current version against the card', () => {
  const ok = vet({ hub: withHistory(hubCopy('target')) })
  assert.ok(ok.ok, ok.problems.join('\n'))
  assert.match(ok.summary, /3 files of versions/)
  const broken = (edit) => {
    const root = withHistory(hubCopy('target'))
    const path = join(root, 'history', 'indexit', 'v0.4.2.json')
    const file = edit(json(path), root)
    if (file) writeFileSync(path, JSON.stringify(file))
    return vet({ hub: root }).problems.join('\n')
  }
  assert.match(broken((h) => ({ ...h, schema: 2 })), /history\/indexit\/v0\.4\.2\.json: does not match #SkillsVersion/)
  assert.match(broken((h) => ({ ...h, ref: 'indexit--v0.4.1' })), /history\/indexit\/v0\.4\.2\.json: does not match #SkillsVersion/)
  assert.match(broken((h) => ({ ...h, tag: 'v0.4.1', ref: 'indexit--v0.4.1' })), /holds v0\.4\.1; the file of a version is <tag>\.json/)
  // A version file of the contract before: the commands of install.
  assert.match(broken((h) => ({ ...h, install: [] })), /history\/indexit\/v0\.4\.2\.json: not of contract 1: it carries install or publisher, .*; publish indexit again with this version at its tag v0\.4\.2: run the Hubs workflow \(cd\.hub\.yml\) of the tool by hand with that tag/)
  assert.match(broken((h) => ({ ...h, slogan: 'Something else' })), /history\/indexit\/v0\.4\.2\.json: slogan differ from catalog\/indexit\/index\.json/)
  assert.match(broken((h) => ({ ...h, repository_id: 1 })), /history\/indexit\/v0\.4\.2\.json: repository 1 does not hold indexit; ownership\.yml gives it to octopot\/indexit \(1230552290\)/)
  // Every common field: the writer and the notes, which follow the link to changelog.
  assert.match(broken((h) => ({ ...h, written_by: 'octomation/skills-action@v0.0.1' })), /v0\.4\.2\.json: written_by differ from/)
  assert.match(broken((h) => ({ ...h, notes: { url: 'https://indexit.octolab.org/changelog/v0.4.2/', slogan: null } })), /v0\.4\.2\.json: notes differ from/)
  const changelog = { type: 'changelog', showcase: 'octolab/changelog', name: 'indexit', tag: 'v0.4.2', notes: 'https://indexit.octolab.org/changelog/v0.4.2/', slogan: 'Telegram, exported' }
  const noted = (root) => {
    const path = join(root, 'catalog', 'indexit', 'index.json')
    writeFileSync(path, formatRecord({ ...json(path), neighbors: [changelog] }))
    return root
  }
  assert.match(broken((h, root) => { noted(root); return null }), /v0\.4\.2\.json: notes differ from/)
  const withNotes = vet({ hub: withHistory(noted(hubCopy('target'))) })
  assert.ok(withNotes.ok, withNotes.problems.join('\n'))
  assert.match(broken((h, root) => {
    writeFileSync(join(root, 'history', 'indexit', 'v0.4.1.json'), JSON.stringify({ ...h, tag: 'v0.4.1', ref: 'indexit--v0.4.1', repository_id: 2 }))
    return null
  }), /history\/indexit\/v0\.4\.1\.json: repository 2 does not hold indexit/)
  // A history without its tool: a revoke takes it with it.
  const orphan = withHistory(hubCopy('target'))
  mkdirSync(join(orphan, 'history', 'gone'), { recursive: true })
  assert.match(vet({ hub: orphan }).problems.join('\n'), /history\/gone: no plugins\/gone\//)
  // No file of the card's version: a problem, publish writes it with the card.
  const none = withHistory(hubCopy('target'))
  rmSync(join(none, 'history', 'indexit'), { recursive: true })
  assert.deepEqual(vet({ hub: none }).problems, ['catalog/indexit/index.json: version v0.4.2 without its file history/indexit/v0.4.2.json; publish indexit again'])
})

test('check needs no showcase: it previews the facts of the card, no address and no command; with one it reads its hugs.json', async () => {
  const { p, wc } = workingCopy('indexit')
  const src = dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics }))
  const none = await check({ tool: 'indexit', ...p.pj.inputs }, { source: src, log: quiet })
  assert.deepEqual(none.refusals, [])
  assert.equal(Object.hasOwn(none.preview, 'link'), false)
  const named = await check({ catalog: 'acme/skills', tool: 'indexit', ...p.pj.inputs }, { source: src, log: quiet })
  assert.deepEqual(named.refusals, [])
  assert.deepEqual(named.preview, none.preview)
  // With a token for the showcase, its hugs.json and its gate, as publish reads them.
  const hub = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  const bare = await check({ catalog: HUB, tool: 'indexit', ...p.pj.inputs }, { source: src, hub, log: quiet })
  assert.deepEqual(bare.refusals.map((r) => r.replace(/^.* has no hugs\.json/, '<showcase> has no hugs.json')), ['<showcase> has no hugs.json at its root, so it takes no records of contract 1; its owner adds the file, or the publisher names another showcase'])
  writeFileSync(join(wc, 'hugs.json'), JSON.stringify({ schema: 1, type: 'brew', site: 'https://brew.example.org' }))
  assert.match((await check({ catalog: HUB, tool: 'indexit', ...p.pj.inputs }, { source: src, hub, log: quiet })).refusals.join('\n'), /a showcase of type "brew"/)
})

test('describe leaves a published card of the contract before to its publisher, and needs no gate for it', async () => {
  const root = hubCopy('target')
  const path = join(root, 'catalog', 'indexit', 'index.json')
  const { written_by, type, neighbors, ...card } = json(path)
  writeFileSync(path, JSON.stringify({ ...card, publisher: written_by, link: { url: 'https://example.org/indexit/', install: [] } }))
  const res = await describe({ root }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [{ tool: 'indexit', reason: 'a published card of a contract before 1 (with link or publisher); publish indexit again with this version' }])
  assert.ok(![...res.changes.keys()].some((p) => p.includes('/indexit/')))
})
