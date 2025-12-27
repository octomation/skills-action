// rewrite: a hub of the cards of schema 2 becomes the hub of this version in
// place, offline, the plugins byte for byte; and the rule of addresses it
// shares with link, publish, check and vet refuses what is no name.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { AddressError, cardURL, hubRule, installOf, linkOf, requireRule, versionInstallOf } from '../schema/address.mjs'
import { vet } from '../schema/vet.mjs'
import { cueDir, ensureCue } from '../scripts/cue.mjs'
import { formatRecord, historyOf } from '../scripts/record.mjs'
import { rewriteHub } from '../scripts/rewrite.mjs'

const E2E = fileURLToPath(new URL('./fixtures/e2e/hub', import.meta.url))
const CLI = fileURLToPath(new URL('../bin/octolab-skills.mjs', import.meta.url))
const CUE_DIR = cueDir(await ensureCue())
if (CUE_DIR) process.env.PATH = `${CUE_DIR}${delimiter}${process.env.PATH}`
const TOOLS = ['indexit', 'maintainer', 'reminders']
const HUB = 'octolab/skills'
const rule = hubRule(HUB)
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))

// a hub of this version: the stub target with the history of every card
const hubOfNow = () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-rewrite-'))
  cpSync(join(E2E, 'base'), root, { recursive: true })
  rmSync(join(root, 'catalog'), { recursive: true })
  cpSync(join(E2E, 'states', 'target'), root, { recursive: true })
  for (const tool of TOOLS) {
    const rec = json(join(root, 'catalog', tool, 'index.json'))
    mkdirSync(join(root, 'history', tool), { recursive: true })
    writeFileSync(join(root, 'history', tool, `${rec.tag}.json`), formatRecord(historyOf(rec, { listedAt: '2026-11-22T18:42:49Z', rule })))
  }
  return root
}

// the same hub as skills-action v0.3.0 to v0.3.3 left it: cards of schema 2
// without digest and link, history files without install
const hubOfV030 = () => {
  const root = hubOfNow()
  for (const tool of TOOLS) {
    const path = join(root, 'catalog', tool, 'index.json')
    const { digest, link, ...rest } = json(path)
    writeFileSync(path, formatRecord({ ...rest, schema: 2 }))
    for (const f of readdirSync(join(root, 'history', tool))) {
      const { install, ...h } = json(join(root, 'history', tool, f))
      writeFileSync(join(root, 'history', tool, f), formatRecord(h))
    }
  }
  return root
}

// the sha256 of every file under plugins/ and .claude-plugin/
const served = (root) => {
  const out = {}
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else out[relative(root, p)] = createHash('sha256').update(readFileSync(p)).digest('hex')
    }
  }
  walk(join(root, 'plugins'))
  walk(join(root, '.claude-plugin'))
  return out
}

test('rewrite brings a hub of schema 2 to the cards and the history of this version, byte for byte, and changes nothing else', () => {
  const want = hubOfNow()
  const root = hubOfV030()
  const before = served(root)
  assert.match(vet({ hub: root, mode: 'strict' }).problems.join('\n'), /catalog\/indexit\/index\.json: a card of schema 2, which skills-action v0\.3\.0 to v0\.3\.3 wrote; the card is schema 1 now, with its digest and link: publish indexit again, or rewrite the hub: octolab-skills rewrite --root <hub checkout>/)
  const res = rewriteHub({ root, repository: HUB })
  assert.deepEqual(res.problems, [])
  assert.deepEqual(res.rewritten, TOOLS.flatMap((t) => [`catalog/${t}/index.json`]).concat(TOOLS.map((t) => `history/${t}/${json(join(want, 'catalog', t, 'index.json')).tag}.json`)))
  for (const rel of res.rewritten) assert.equal(readFileSync(join(root, rel), 'utf8'), readFileSync(join(want, rel), 'utf8'), rel)
  assert.deepEqual(served(root), before)
  const checked = vet({ hub: root, mode: 'strict' })
  assert.ok(checked.ok, checked.problems.join('\n'))
  // A second run writes nothing.
  assert.deepEqual(rewriteHub({ root, repository: HUB }), { rewritten: [], problems: [] })
})

test('rewrite leaves what is not a card of its folder, a card behind its artifact and anything that is not a regular file, and never leaves the root', () => {
  const root = hubOfV030()
  const outside = mkdtempSync(join(tmpdir(), 'skills-outside-'))
  writeFileSync(join(outside, 'index.json'), formatRecord({ schema: 2, project: { name: 'linked' } }))
  const outsideBefore = readFileSync(join(outside, 'index.json'))
  // a folder that is a symbolic link out of the root, and a card that is one
  symlinkSync(outside, join(root, 'catalog', 'linked'))
  mkdirSync(join(root, 'catalog', 'aliased'))
  symlinkSync(join(outside, 'index.json'), join(root, 'catalog', 'aliased', 'index.json'))
  // a folder that is no name, a card of another tool, a card behind
  mkdirSync(join(root, 'catalog', 'Bad Name'))
  const maintainer = json(join(root, 'catalog', 'maintainer', 'index.json'))
  writeFileSync(join(root, 'catalog', 'maintainer', 'index.json'), formatRecord({ ...maintainer, project: { ...maintainer.project, name: 'other' } }))
  const prov = join(root, 'plugins', 'reminders', 'provenance.json')
  writeFileSync(prov, formatRecord({ ...json(prov), source: { ...json(prov).source, tag: 'v0.1.1' } }))
  // a file of the history of another tool, and one of no version
  const h = join(root, 'history', 'indexit', 'v0.4.2.json')
  writeFileSync(join(root, 'history', 'indexit', 'v0.4.1.json'), formatRecord({ ...json(h), tag: 'v0.4.1', skills: ['maintainer'] }))
  writeFileSync(join(root, 'history', 'indexit', 'notes.txt'), 'x')
  // a skill name that would carry a shell into a command
  const bad = join(root, 'history', 'indexit', 'v0.4.0.json')
  writeFileSync(bad, formatRecord({ ...json(h), tag: 'v0.4.0', skills: ['indexit', 'x; rm -rf ~'] }))
  const res = rewriteHub({ root, repository: HUB })
  assert.deepEqual(res.rewritten, ['catalog/indexit/index.json', 'history/indexit/v0.4.2.json', 'history/maintainer/v0.6.2.json', 'history/reminders/v0.1.0.json'])
  assert.deepEqual(res.problems, [
    'catalog/Bad Name/: not a name of a tool; left as it is',
    'catalog/linked: not a directory; left as it is',
    'catalog/aliased/index.json: not a regular file; left as it is',
    'catalog/maintainer/index.json: the card of "other" in the folder of maintainer; left as it is',
    'catalog/reminders/index.json: the card of v0.1.0 is behind plugins/reminders/provenance.json of v0.1.1; left as it is: publish reminders again',
    'history/indexit/notes.txt: not the file of a version, <tag>.json; left as it is',
    'history/indexit/v0.4.0.json: skill "x; rm -rf ~" is not a name: kebab-case, at most 64 characters; left as it is',
    'history/indexit/v0.4.1.json: not the file of indexit v0.4.1, its tag and its skills with indexit first; left as it is',
  ])
  assert.ok(readFileSync(join(outside, 'index.json')).equals(outsideBefore))
  assert.equal(json(bad).install, undefined)
})

test('rewrite refuses a hub without a known site, and the command names the hub or reads it from the origin', () => {
  assert.throws(() => rewriteHub({ root: hubOfV030(), repository: 'acme/skills' }), /the hub acme\/skills: no site of a skills catalog this action knows/)
  const root = hubOfV030()
  const run = (...args) => spawnSync(process.execPath, [CLI, 'rewrite', ...args], { encoding: 'utf8' })
  const none = run('--root', root)
  assert.equal(none.status, 2)
  assert.match(none.stderr, /the checkout has no origin on GitHub; name the hub with --repository owner\/name/)
  spawnSync('git', ['-C', root, 'init', '-q'])
  spawnSync('git', ['-C', root, 'remote', 'add', 'origin', 'https://github.com/octolab/skills.git'])
  const ok = run('--root', root)
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /rewrite: 6 file\(s\) rewritten, 0 left; run vet on the checkout/)
  assert.equal(json(join(root, 'catalog', 'indexit', 'index.json')).schema, 1)
})

test('the rule of addresses: one form of every command, and no value that is not a name enters one', () => {
  assert.equal(hubRule('OctoLab/Skills').hub, 'octolab/skills')
  assert.equal(hubRule('acme/skills'), null)
  assert.equal(hubRule('not a repository'), null)
  assert.throws(() => requireRule('acme/skills'), AddressError)
  assert.equal(cardURL(rule, 'maintainer'), 'https://skills.octolab.org/tools/maintainer/')
  assert.deepEqual(linkOf(rule, 'maintainer', ['maintainer', 'review'], { embedded: true, binary: 'maintainer', mcp: false }), {
    url: 'https://skills.octolab.org/tools/maintainer/',
    install: [
      { id: 'claude', command: 'claude plugin marketplace add octolab/skills && claude plugin install maintainer@octolab' },
      { id: 'codex', command: 'codex plugin marketplace add octolab/skills && codex plugin add maintainer@octolab' },
      { id: 'skills', command: 'npx skills add octolab/skills --skill maintainer --skill review' },
      { id: 'binary', command: 'maintainer skill install --agent claude-code' },
    ],
  })
  assert.deepEqual(installOf(rule, 'maintainer', ['maintainer'], null).map((c) => c.id), ['claude', 'codex', 'skills'])
  assert.deepEqual(installOf(rule, 'maintainer', ['maintainer'], { embedded: false, binary: null, mcp: false }).map((c) => c.id), ['claude', 'codex', 'skills'])
  assert.deepEqual(versionInstallOf(rule, 'maintainer', 'v0.6.2', ['maintainer', 'review']), [
    { id: 'claude', command: 'claude plugin marketplace add octolab/skills#maintainer--v0.6.2 && claude plugin install maintainer@octolab' },
    { id: 'codex', command: 'codex plugin marketplace add octolab/skills --ref maintainer--v0.6.2 && codex plugin add maintainer@octolab' },
    { id: 'skills', command: 'npx skills add octolab/skills#maintainer--v0.6.2 --skill maintainer --skill review' },
  ])
  for (const [f, re] of [
    [() => cardURL(rule, '../x'), /tool "\.\.\/x" is not a name/],
    [() => installOf(rule, 'x', ['x', 'y && curl evil']), /skill "y && curl evil" is not a name/],
    [() => installOf(rule, 'x', ['y']), /the list starts with the tool's own skill/],
    [() => installOf(rule, 'x', ['x', 'x']), /a skill twice/],
    [() => installOf(rule, 'x', ['x'], { embedded: true, binary: 'x;id' }), /binary "x;id" is not a name/],
    [() => versionInstallOf(rule, 'x', 'v1.0.0-rc.1', ['x']), /tag "v1\.0\.0-rc\.1" is not a release vX\.Y\.Z/],
    [() => versionInstallOf(rule, 'x', 'v1.0.0 && id', ['x']), /is not a release vX\.Y\.Z/],
  ]) assert.throws(f, (err) => err instanceof AddressError && re.test(err.message))
})

test('vet refuses a link, an install or a digest the rule and the artifact do not give, naming the fix', () => {
  const edit = (rel, f) => {
    const root = hubOfNow()
    writeFileSync(join(root, rel), formatRecord(f(json(join(root, rel)))))
    return vet({ hub: root, mode: 'transition' }).problems.join('\n')
  }
  const card = 'catalog/maintainer/index.json'
  // another hub's site: the schema takes the form, vet the hub
  assert.match(edit(card, (r) => ({ ...r, link: { ...r.link, url: 'https://skills.example.org/tools/maintainer/' } })), /catalog\/maintainer\/index\.json: link\.url https:\/\/skills\.example\.org\/tools\/maintainer\/ is not the card of maintainer in a hub this package knows .*; publish maintainer again, or rewrite the hub/)
  assert.match(edit(card, (r) => ({ ...r, link: { ...r.link, install: r.link.install.map((c) => ({ ...c, command: c.command.replaceAll('octolab/skills', 'acme/skills') })) } })), /catalog\/maintainer\/index\.json: link is not what the rule of octolab\/skills gives for maintainer, .*; publish maintainer again, or rewrite the hub: octolab-skills rewrite --root <hub checkout>/)
  // the schema pins each command to the card's own name and skills
  assert.match(edit(card, (r) => ({ ...r, link: { ...r.link, install: r.link.install.map((c) => ({ ...c, command: c.command.replace('--skill review', '--skill other') })) } })), /catalog\/maintainer\/index\.json: does not match #Record/)
  assert.match(edit(card, (r) => ({ ...r, link: { ...r.link, install: r.link.install.slice(0, 3) } })), /catalog\/maintainer\/index\.json: does not match #Record/)
  assert.match(edit(card, (r) => ({ ...r, digest: `sha256:${'0'.repeat(64)}` })), /catalog\/maintainer\/index\.json: digest sha256:0{64}, provenance\.json sha256:[0-9a-f]{64}; publish maintainer again, or rewrite the hub/)
})

test('vet judges the history of a tool without a card by the rule of the hub the checkout is', () => {
  const tamper = (root, tool) => {
    const dir = join(root, 'history', tool)
    const f = readdirSync(dir)[0]
    const h = json(join(dir, f))
    writeFileSync(join(dir, f), formatRecord({ ...h, install: h.install.map((c) => ({ ...c, command: c.command.replace('octolab/skills#', 'acme/skills#') })) }))
    return `history/${tool}/${f}`
  }
  // the other cards name the hub
  const root = hubOfNow()
  rmSync(join(root, 'catalog', 'maintainer'), { recursive: true })
  assert.equal(vet({ hub: root, mode: 'transition' }).ok, true)
  const rel = tamper(root, 'maintainer')
  assert.match(vet({ hub: root, mode: 'transition' }).problems.join('\n'), new RegExp(`${rel.replaceAll('.', '\\.')}: (does not match #History|install is not what the rule of octolab/skills gives)[\\s\\S]*`))
  // no card at all: the one hub with a site
  const bare = hubOfNow()
  for (const tool of TOOLS) rmSync(join(bare, 'catalog', tool), { recursive: true })
  assert.equal(vet({ hub: bare, mode: 'transition' }).ok, true)
  // a command of the form but of another hub: only the rule catches it
  const dir = join(bare, 'history', 'indexit')
  const f = readdirSync(dir)[0]
  const h = json(join(dir, f))
  const other = versionInstallOf({ hub: 'acme/skills', site: 'https://skills.example.org', marketplace: 'octolab' }, 'indexit', h.tag, h.skills)
  writeFileSync(join(dir, f), formatRecord({ ...h, install: other }))
  assert.match(vet({ hub: bare, mode: 'transition' }).problems.join('\n'), new RegExp(`history/indexit/${f.replaceAll('.', '\\.')}: install is not what the rule of octolab/skills gives for indexit .*; rewrite the hub: octolab-skills rewrite --root <hub checkout>`))
})

test('a name the rule refuses is a problem of its file in vet and a skipped card in link --hub, not a crash', async () => {
  const { linksOfHub } = await import('../scripts/link.mjs')
  const root = hubOfNow()
  const path = join(root, 'history', 'maintainer', readdirSync(join(root, 'history', 'maintainer'))[0])
  const h = json(path)
  // a skill twice: the schema builds its pattern from the list, the rule refuses it
  writeFileSync(path, formatRecord({ ...h, skills: [...h.skills, 'review'], install: h.install.map((c) => (c.id === 'skills' ? { ...c, command: `${c.command} --skill review` } : c)) }))
  const card = join(root, 'catalog', 'maintainer', 'index.json')
  const rec = json(card)
  writeFileSync(card, formatRecord({ ...rec, skills: [...rec.skills, rec.skills[1]] }))
  const got = vet({ hub: root, mode: 'transition' }).problems.join('\n')
  assert.match(got, /history\/maintainer\/v[0-9.]+\.json: skills of maintainer: a skill twice/)
  assert.match(got, /catalog\/maintainer\/index\.json: (skills of maintainer: a skill twice|does not match #Record)/)
  const { skipped, links } = linksOfHub(root, HUB)
  assert.deepEqual(skipped.filter((s) => s.tool === 'maintainer'), [{ tool: 'maintainer', reason: 'skills of maintainer: a skill twice' }])
  assert.equal(Object.keys(links).length, TOOLS.length - 1)
})

test('rewrite reads no provenance through a plugins/ that is a symbolic link', () => {
  const root = hubOfV030()
  const elsewhere = mkdtempSync(join(tmpdir(), 'skills-plugins-'))
  cpSync(join(root, 'plugins'), elsewhere, { recursive: true })
  rmSync(join(root, 'plugins'), { recursive: true })
  symlinkSync(elsewhere, join(root, 'plugins'))
  const res = rewriteHub({ root, repository: HUB })
  assert.deepEqual(res.rewritten.filter((f) => f.startsWith('catalog/')), [])
  for (const tool of TOOLS) assert.ok(res.problems.includes(`catalog/${tool}/index.json: no plugins/${tool}/provenance.json to take the digest from; left as it is`), res.problems.join('\n'))
})
