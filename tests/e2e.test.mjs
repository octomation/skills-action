// End to end without network: the commands run on the hub octolab/skills at
// HEAD and on snapshots of the API answers (tests/fixtures/core/snapshots);
// commits and tags go to a local log instead of a push (scripts/hub.mjs).
// tests/fixtures/e2e/ holds the hub and publisher states, built once by a
// script of the hubs' reference data and kept as data.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { report, vet } from '../schema/vet.mjs'
import { check } from '../scripts/check.mjs'
import { cueDir, ensureCue } from '../scripts/cue.mjs'
import { describe, run } from '../scripts/describe.mjs'
import { localHub } from '../scripts/hub.mjs'
import { publish } from '../scripts/publish.mjs'
import { dirSource, snapshotIndex, snapshotSource } from '../scripts/source.mjs'

const F = fileURLToPath(new URL('./fixtures', import.meta.url))
const SNAPS = process.env.CORE_FIXTURES ? join(process.env.CORE_FIXTURES, 'snapshots') : join(F, 'core', 'snapshots')
const E2E = join(F, 'e2e')
const TOOLS = ['indexit', 'maintainer', 'reminders']
// The hub the records link to: a local hub has no name of its own.
const HUB = 'octolab/skills'
const GATE = { indexit: 1230552290, maintainer: 325270885, review: 325270885, reminders: 1477481831, sync: 1477481831 }
// vet runs cue by name, as a hub does: the cue of ensureCue goes first on
// PATH (the pinned download when PATH has another version), so no other cue
// found by name runs.
const CUE_DIR = cueDir(await ensureCue())
if (CUE_DIR) process.env.PATH = `${CUE_DIR}${delimiter}${process.env.PATH}`
const quiet = () => {}
// A hub checkout without git: no hub tags to read.
const noTags = { tags: () => [], show: () => null }
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
// The examples name the version of the action that wrote them, v0.3.0; a
// record written now names the version of package.json. The comparisons
// below read both with the version of the publisher set aside.
const anyVersion = (text) => String(text).replace(/("publisher": "octomation\/skills-action@)v\d+\.\d+\.\d+"/g, '$1vX.Y.Z"')
const sameRecord = (a, b) => assert.deepEqual(JSON.parse(anyVersion(JSON.stringify(a, null, 2))), JSON.parse(anyVersion(JSON.stringify(b, null, 2))))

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
const sourceFor = (id) => {
  const dir = index.byId.get(String(id))
  if (!dir) throw new Error(`no snapshot of repository ${id}`)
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
      else if (r !== 'catalog.json') out.push(r)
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
  const res = await run({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.ok(res.ok)
  assert.deepEqual(res.skipped, [])
  assert.deepEqual(res.described, TOOLS.map((tool) => ({ tool, action: 'replaced-by-derived' })))
  assert.deepEqual(manifests(root), before)
  for (const rel of STATE_FILES('as-is')) {
    if (rel.endsWith('.txt') || !rel.startsWith('catalog')) continue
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
    assert.deepEqual([h.profile, h.sha, h.listed_at], ['derived', rec.sha, undefined])
  }
  assert.equal(res.checked.ok, true)
  assert.ok(res.warnings.some((w) => w.code === 'no-declaration'))
  const again = await run({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.equal(again.changes.size, 0, 'a second run changes nothing')
})

test('describe commits nothing; with --out it leaves the checkout as it was', async () => {
  const root = hubCopy()
  const before = readFileSync(join(root, 'catalog', 'indexit', 'index.json'))
  const out = mkdtempSync(join(tmpdir(), 'skills-out-'))
  const res = await run({ root, gate: GATE, out }, { sourceFor, git: noTags, log: quiet, write: quiet })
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
  const res = await run({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet, write: (s) => out.push(s) })
  assert.equal(res.ok, false)
  assert.match(out.join(''), /FAIL/)
})

test('describe isolates a tool it cannot describe', async () => {
  const root = hubCopy()
  const { maintainer, ...gate } = GATE
  const res = await describe({ root, gate }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [{ tool: 'maintainer', reason: 'PUB_SKILLS has no entry for maintainer' }])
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
  const res = await describe({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped.map((s) => s.tool), ['indexit'])
  assert.match(res.skipped[0].reason, /schema 3/)
  assert.ok(![...res.changes.keys()].some((p) => p.includes('/indexit/')))
})

test('describe over the stub states: a derived record is written again, a published one is kept', async () => {
  for (const state of ['as-is', 'd3-1', 'd3-3', 'd3-4', 'target']) {
    const root = hubCopy(state)
    const res = await describe({ root, gate: GATE }, { sourceFor: state === 'as-is' ? sourceFor : targetSourceFor, git: noTags, log: quiet })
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
  const res = await describe({ root, tool: 'maintainer', gate: GATE }, { sourceFor: changed, git: noTags, log: quiet })
  assert.deepEqual(res.described, [{ tool: 'maintainer', action: 'kept' }])
  assert.equal(res.changes.get('catalog/maintainer/index.json'), undefined)
})

test('describe puts the neighbours of the links files into a derived record', async () => {
  const root = hubCopy()
  const links = {
    brew: { 325270885: { repository: 'octomation/maintainer', url: 'https://brew.octolab.org/maintainer/', name: 'maintainer', service: true } },
    // matched by the name when the id differs; any case
    install: { 1: { repository: 'OCTOPOT/indexit', url: 'https://install.octolab.org/catalog/indexit/', since: 'v0.4.2' } },
  }
  const res = await describe({ root, gate: GATE, links }, { sourceFor, git: noTags, log: quiet })
  assert.deepEqual(JSON.parse(res.changes.get('catalog/maintainer/index.json')).neighbors, { brew: { url: 'https://brew.octolab.org/maintainer/', service: true } })
  assert.deepEqual(JSON.parse(res.changes.get('catalog/indexit/index.json')).neighbors, { install: { url: 'https://install.octolab.org/catalog/indexit/', since: 'v0.4.2' } })
  assert.equal(JSON.parse(res.changes.get('catalog/reminders/index.json')).neighbors, undefined)
})

for (const tool of TOOLS) {
  test(`publish ${tool} at its tag gives the published example`, async () => {
    const root = hubCopy()
    for (const d of ['plugins', 'catalog']) rmSync(join(root, d, tool), { recursive: true, force: true })
    const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
    const p = publisher(tool)
    const out = await publish({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag, callerId: String(p.id) }, { source: p.source, hub, log: quiet, wait: async () => {} })
    assert.equal(out.changed, true)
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
    // The card and history the publication wrote pass; the hand-written
    // records of the other tools are refused with their fix.
    const checked = vet({ hub: root, mode: 'transition' })
    assert.deepEqual(checked.problems.filter((p) => !/: a hand-written record of hub-kit, which no version reads any more; describe gives the tool a derived card/.test(p)), [])
    assert.equal(checked.problems.length, TOOLS.length - 1)
  })
}

test('publish refuses the same version with other content: a published release is frozen', async () => {
  const root = hubCopy()
  const hub = localHub(root, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
  const p = publisher('indexit')
  await assert.rejects(
    publish({ catalog: HUB, tool: 'indexit', ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet, wait: async () => {} }),
    /indexit 0\.4\.2 is on main with different content/,
  )
  assert.equal(hub.commits.length, 0)
})

test('publish refuses a name the gate does not admit for the repository', async () => {
  const root = hubCopy()
  rmSync(join(root, 'plugins', 'maintainer'), { recursive: true })
  const p = publisher('maintainer')
  for (const [gate, re] of [
    [null, /PUB_SKILLS: the hub has no such variable/],
    ['[1]', /PUB_SKILLS: not a JSON object/],
    [JSON.stringify({ ...GATE, review: GATE.indexit }), /review is admitted for another repository, not octomation\/maintainer/],
    [JSON.stringify({ maintainer: GATE.maintainer }), /no entry for review/],
  ]) {
    const hub = localHub(root, { variables: gate === null ? {} : { PUB_SKILLS: gate } })
    await assert.rejects(publish({ catalog: HUB, tool: 'maintainer', ...p.pj.inputs, tag: p.tag }, { source: p.source, hub, log: quiet }), re)
  }
})

test('the full migration: publish all three after describe, then vet strict', async () => {
  const root = hubCopy()
  const res = await run({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet, write: quiet })
  assert.ok(res.ok)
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
  const strict = vet({ hub: root, mode: 'strict' })
  assert.ok(strict.ok, strict.problems.join('\n'))
  const after = await describe({ root, gate: GATE }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.deepEqual(after.described.map((d) => d.action), ['kept', 'kept', 'kept'])
  assert.equal(after.changes.size, 0)
})

test('vet passes the stub states of the catalog in the transition mode, and refuses a card behind its artifact and a hand-written record, naming the fix', () => {
  const states = readdirSync(join(E2E, 'hub', 'states'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  assert.deepEqual(states.sort(), ['as-is', 'd3-1', 'd3-2', 'd3-3', 'd3-4', 'mixed', 'target'])
  const refused = {
    // an old pin published reminders 0.1.1 without touching its card
    'd3-2': [/^catalog\/reminders\/index\.json: tag v0\.1\.0, provenance\.json v0\.1\.1: the card is behind plugins\/reminders; publish reminders again: run the Hubs workflow \(cd\.hub\.yml\) of tact-app\/reminders by hand with an empty tag$/],
    // the hand-written records of hub-kit
    mixed: ['maintainer', 'reminders'].map((t) => new RegExp(`^catalog/${t}/index\\.json: a hand-written record of hub-kit, which no version reads any more; describe gives the tool a derived card \\(octolab-skills describe\\), or publish ${t} again$`)),
  }
  const strictFails = []
  for (const state of states) {
    const root = hubCopy(state)
    const t = vet({ hub: root, mode: 'transition' })
    if (refused[state]) {
      assert.equal(t.problems.length, refused[state].length, `${state}: ${t.problems.join('; ')}`)
      refused[state].forEach((re, i) => assert.match(t.problems[i], re))
      continue
    }
    assert.ok(t.ok, `${state}: ${t.problems.join('; ')}`)
    if (!vet({ hub: root, mode: 'strict' }).ok) strictFails.push(state)
  }
  // A step in between is not strict: a marketplace entry the old pin wrote
  // (d3-3).
  assert.deepEqual(strictFails.sort(), ['d3-3'])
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

const RELEASE_ONLY = ['schema', 'profile', 'publisher', 'tag', 'sha', 'published_at', 'slogan', 'links']

for (const tool of TOOLS) {
  test(`check on the working copy of ${tool} prints the preview of its record`, async () => {
    const { p, wc } = workingCopy(tool)
    const hub = localHub(wc, { variables: { PUB_SKILLS: JSON.stringify(GATE) } })
    const res = await check({ catalog: HUB, tool, ...p.pj.inputs, tag: p.tag, callerId: String(p.id) }, { source: dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics })), hub, log: quiet })
    assert.deepEqual(res.refusals, [])
    const expected = json(join(p.P, 'expected.json'))
    for (const k of RELEASE_ONLY) delete expected[k]
    assert.deepEqual(res.preview, expected)
    assert.ok(!res.warnings.some((w) => ['slogan', 'published_at', 'links.release'].includes(w.field)))
  })
}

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

test('describe reads the gate only when a tool needs it, and then fails closed', async () => {
  // Every record of schema 2 names its repository: a broken gate is not read.
  const target = await run({ root: hubCopy('target'), gate: 'not json' }, { sourceFor: targetSourceFor, git: noTags, log: quiet, write: quiet })
  assert.ok(target.ok)
  // Records of schema 1 need it: an empty or broken gate refuses before writing.
  const root = hubCopy()
  const before = readFileSync(join(root, 'catalog', 'indexit', 'index.json'))
  await assert.rejects(run({ root, gate: '' }, { sourceFor, git: noTags, log: quiet, write: quiet }), /gate: empty, but indexit, maintainer, reminders need their repository ids/)
  await assert.rejects(run({ root, gate: '{"indexit":' }, { sourceFor, git: noTags, log: quiet, write: quiet }), /gate: not JSON/)
  assert.ok(readFileSync(join(root, 'catalog', 'indexit', 'index.json')).equals(before))
})

test('describe removes the files of the old record beside it when it writes a derived one', async () => {
  const root = hubCopy()
  writeFileSync(join(root, 'catalog', 'indexit', 'og.png'), 'old preview')
  const res = await describe({ root, gate: GATE }, { sourceFor, git: noTags, log: quiet })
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

test('vet hashes the skill folders and checks the tags of the hub', () => {
  const root = hubCopy('target')
  assert.ok(vet({ hub: root, mode: 'transition' }).ok)
  writeFileSync(join(root, 'plugins', 'indexit', 'skills', 'indexit', 'SKILL.md'), '\n', { flag: 'a' })
  const tampered = vet({ hub: root, mode: 'transition' })
  assert.ok(tampered.problems.some((p) => /^plugins\/indexit\/skills\/indexit: hashes to sha256:\w+, provenance\.json records sha256:/.test(p)), tampered.problems.join('\n'))
  // A git checkout of the hub: tags of the published versions.
  const git = mkdtempSync(join(tmpdir(), 'skills-git-'))
  cpSync(hubCopy('target'), git, { recursive: true })
  const g = (...a) => spawnSync('git', ['-C', git, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { encoding: 'utf8' })
  g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'hub')
  const missing = vet({ hub: git, mode: 'transition' })
  assert.ok(missing.warnings.some((w) => /^tags: not checked/.test(w)))
  for (const [t, v] of [['indexit', '0.4.2'], ['maintainer', '0.6.2'], ['reminders', '0.1.0']]) g('tag', `${t}--v${v}`)
  g('tag', 'indexit--vx')
  const tagged = vet({ hub: git, mode: 'transition' })
  assert.deepEqual(tagged.problems, ['tag indexit--vx: not <tool>--v<version>'])
  g('tag', '-d', 'indexit--vx'); g('tag', '-d', 'reminders--v0.1.0')
  assert.deepEqual(vet({ hub: git, mode: 'strict' }).problems, ['plugins/reminders: no tag reminders--v0.1.0 for the published version'])
  const transition = vet({ hub: git, mode: 'transition' })
  assert.ok(transition.ok)
  assert.ok(transition.warnings.includes('plugins/reminders: no tag reminders--v0.1.0 for the published version'))
})

test('vet refuses a root that does not exist instead of passing an empty hub', () => {
  const res = vet({ hub: join(tmpdir(), 'no-such-hub-' + process.pid), mode: 'transition' })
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

test('vet checks the history: the schema of a version file, its name and repository, the file of the current version against the record', async () => {
  const { historyOf, formatRecord, notesOf, withInstall } = await import('../scripts/record.mjs')
  const { hubRule } = await import('../schema/address.mjs')
  const rule = hubRule(HUB)
  const fresh = () => {
    const root = hubCopy('target')
    for (const tool of TOOLS) {
      const rec = json(join(root, 'catalog', tool, 'index.json'))
      mkdirSync(join(root, 'history', tool), { recursive: true })
      writeFileSync(join(root, 'history', tool, `${rec.tag}.json`), formatRecord(historyOf(rec, { listedAt: '2026-11-22T18:42:49Z', rule })))
    }
    return root
  }
  const ok = vet({ hub: fresh(), mode: 'strict' })
  assert.ok(ok.ok, ok.problems.join('\n'))
  assert.match(ok.summary, /3 history files/)
  const broken = (edit) => {
    const root = fresh()
    const path = join(root, 'history', 'indexit', 'v0.4.2.json')
    const file = edit(json(path), root)
    if (file) writeFileSync(path, JSON.stringify(file))
    return vet({ hub: root, mode: 'transition' }).problems.join('\n')
  }
  assert.match(broken((h) => ({ ...h, schema: 2 })), /history\/indexit\/v0\.4\.2\.json: does not match #History/)
  assert.match(broken((h) => withInstall({ ...h, tag: 'v0.4.1' }, rule, 'indexit')), /holds v0\.4\.1; the file of a version is <tag>\.json/)
  // install: the commands of its own version, pinned by the schema; of
  // another hub than the card's, named by vet with the fix.
  assert.match(broken((h) => ({ ...h, install: withInstall({ ...h, tag: 'v0.4.1' }, rule, 'indexit').install })), /v0\.4\.2\.json: does not match #History:\n\s+install\.0\.command/)
  assert.match(broken((h) => ({ ...h, install: h.install.map((c) => ({ ...c, command: c.command.replaceAll('octolab/skills', 'acme/skills') })) })), /v0\.4\.2\.json: install is not what the rule of octolab\/skills gives for indexit v0\.4\.2, .*; rewrite the hub: octolab-skills rewrite --root <hub checkout>/)
  assert.match(broken((h) => { const { install, ...rest } = h; return rest }), /v0\.4\.2\.json: no install, the commands of its version, which skills-action v0\.3\.0 to v0\.3\.3 did not write; rewrite the hub: octolab-skills rewrite --root <hub checkout>/)
  assert.match(broken((h) => ({ ...h, slogan: 'Something else' })), /history\/indexit\/v0\.4\.2\.json: slogan differ from catalog\/indexit\/index\.json/)
  assert.match(broken((h) => ({ ...h, repository_id: 1 })), /repository 1, the record 1230552290/)
  // Every common field: the publisher and the notes, which follow the changelog neighbour.
  assert.match(broken((h) => ({ ...h, publisher: 'octomation/skills-action@v0.0.1' })), /v0\.4\.2\.json: publisher differ from/)
  assert.match(broken((h) => ({ ...h, notes: { url: 'https://kamil.samigullin.info/notes/indexit-v0.4.2/' } })), /v0\.4\.2\.json: notes differ from/)
  assert.match(broken((h, root) => {
    const path = join(root, 'catalog', 'indexit', 'index.json')
    writeFileSync(path, formatRecord({ ...json(path), neighbors: { changelog: { url: 'https://kamil.samigullin.info/notes/indexit-v0.4.2/', slogan: 'Telegram, exported' } } }))
    return null
  }), /v0\.4\.2\.json: notes differ from/)
  const noted = fresh()
  const recPath = join(noted, 'catalog', 'indexit', 'index.json')
  const rec = { ...json(recPath), neighbors: { changelog: { url: 'https://kamil.samigullin.info/notes/indexit-v0.4.2/', slogan: 'Telegram, exported' } } }
  writeFileSync(recPath, formatRecord(rec))
  writeFileSync(join(noted, 'history', 'indexit', 'v0.4.2.json'), formatRecord(historyOf(rec, { listedAt: '2026-11-22T18:42:49Z', notes: notesOf(rec), rule })))
  const withNotes = vet({ hub: noted, mode: 'strict' })
  assert.ok(withNotes.ok, withNotes.problems.join('\n'))
  assert.match(broken((h, root) => {
    writeFileSync(join(root, 'history', 'indexit', 'v0.4.1.json'), JSON.stringify(withInstall({ ...h, tag: 'v0.4.1', repository_id: 2 }, rule, 'indexit')))
    return null
  }), /history\/indexit\/v0\.4\.1\.json: repository 2/)
  // A history without its tool: a revoke takes it with it.
  const orphan = fresh()
  mkdirSync(join(orphan, 'history', 'gone'), { recursive: true })
  assert.match(vet({ hub: orphan, mode: 'transition' }).problems.join('\n'), /history\/gone: no plugins\/gone\//)
  // No file of the record's version: a warning, not a problem.
  const none = fresh()
  rmSync(join(none, 'history', 'indexit'), { recursive: true })
  const v = vet({ hub: none, mode: 'strict' })
  assert.ok(v.ok)
  assert.ok(v.warnings.some((w) => /version v0\.4\.2 without a history file/.test(w)))
})

test('check refuses a hub without a known site, and without one at all: publish would refuse it after the release', async () => {
  const { p, wc } = workingCopy('indexit')
  const src = dirSource(wc, snapshotSource(p.snap, { overlay: p.pj.topics }))
  const none = await check({ tool: 'indexit', ...p.pj.inputs }, { source: src, log: quiet })
  assert.ok(none.refusals.includes('catalog-repository: required; the hub, owner/name, whose site the card links to (octolab/skills)'))
  assert.equal(none.preview.link, null)
  const other = await check({ catalog: 'acme/skills', tool: 'indexit', ...p.pj.inputs }, { source: src, log: quiet })
  assert.ok(other.refusals.includes('catalog-repository acme/skills: no site of a skills catalog this action knows, and the card carries its link to it; the hubs with a site: octolab/skills'))
  const ok = await check({ catalog: HUB, tool: 'indexit', ...p.pj.inputs }, { source: src, log: quiet })
  assert.deepEqual(ok.refusals, [])
  assert.equal(ok.preview.link.url, 'https://skills.octolab.org/tools/indexit/')
})

test('describe leaves a card of schema 2 to rewrite, and needs no gate for it', async () => {
  const root = hubCopy('target')
  const path = join(root, 'catalog', 'indexit', 'index.json')
  const { digest, link, ...old } = json(path)
  writeFileSync(path, JSON.stringify({ ...old, schema: 2 }))
  const res = await describe({ root, gate: null }, { sourceFor: targetSourceFor, git: noTags, log: quiet })
  assert.deepEqual(res.skipped, [{ tool: 'indexit', reason: 'the card is of schema 2, which skills-action v0.3.0 to v0.3.3 wrote; rewrite the hub first: octolab-skills rewrite --root <hub checkout>' }])
  assert.ok(![...res.changes.keys()].some((p) => p.includes('/indexit/')))
  await assert.rejects(describe({ root, gate: GATE, repository: 'acme/skills' }, { sourceFor: targetSourceFor, git: noTags, log: quiet }), /the hub acme\/skills: no site of a skills catalog this action knows/)
})
