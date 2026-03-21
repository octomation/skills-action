// Bundles: plugins a showcase of skills builds with hugs bundle from the
// skills its tools published, declared in its hugs.json. vet checks them as
// bundles, not as tools, and discovery expects their copies.
// tests/fixtures/bundles/state is the bundle crew over the hub state target
// of tests/fixtures/e2e; see its README.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { fieldSpan, renameSkill } from '../schema/frontmatter.mjs'
import { duplicateKey, utf8Name, vet } from '../scripts/vet.mjs'
import { cueDir, ensureCue } from '@octolab/hugs/cue'
import { discovery } from '../scripts/discovery.mjs'
import { digestDir } from '../scripts/lib.mjs'
import { formatRecord, historyOf, notesOf } from '../scripts/record.mjs'
import { applyHub } from '../skills/skills-action/scripts/revoke.mjs'

const F = fileURLToPath(new URL('./fixtures', import.meta.url))
const TOOLS = ['indexit', 'maintainer', 'reminders']
const cue = await ensureCue()
const CUE_DIR = cueDir(cue)
if (CUE_DIR) process.env.PATH = `${CUE_DIR}${delimiter}${process.env.PATH}`
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const put = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')

// The showcase with the bundle crew: the base, the cards of target with the
// files of their versions, and the bundle over them.
function showcase({ odd = false, forms = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'skills-bundles-'))
  cpSync(join(F, 'e2e', 'hub', 'base'), root, { recursive: true })
  rmSync(join(root, 'catalog'), { recursive: true, force: true })
  cpSync(join(F, 'e2e', 'hub', 'states', 'target'), root, { recursive: true })
  for (const tool of TOOLS) {
    const rec = json(join(root, 'catalog', tool, 'index.json'))
    mkdirSync(join(root, 'history', tool), { recursive: true })
    writeFileSync(join(root, 'history', tool, `${rec.tag}.json`), formatRecord(historyOf(rec, { listedAt: '2026-11-22T18:42:49Z', notes: notesOf(rec), ref: `${tool}--${rec.tag}` })))
  }
  cpSync(join(F, 'bundles', 'state'), root, { recursive: true })
  if (odd) {
    rmSync(join(root, 'plugins', 'crew'), { recursive: true })
    cpSync(join(F, 'bundles', 'odd'), root, { recursive: true })
  }
  if (forms) cpSync(join(F, 'bundles', 'forms'), root, { recursive: true })
  return root
}

// Work on copies of the historical fixtures. A strict showcase has both manifests.
function nativeShowcase(opts) {
  const root = showcase(opts)
  for (const tool of [...TOOLS, 'crew']) {
    const dir = join(root, 'plugins', tool)
    cpSync(join(dir, '.claude-plugin'), join(dir, '.antigravity-plugin'), { recursive: true })
  }
  return root
}

const crew = (root, ...rel) => join(root, 'plugins', 'crew', ...rel)
const problems = (root, mode = 'transition') => vet({ hub: root, mode }).problems

test('vet: a showcase with a bundle passes in both modes', () => {
  for (const mode of ['transition', 'strict']) {
    const res = vet({ hub: nativeShowcase(), mode })
    assert.deepEqual(res.problems, [], mode)
    assert.deepEqual(res.warnings.filter((w) => !w.startsWith('tags: not checked')), [], mode)
    // a copy is no second skill of its name
    assert.deepEqual(res.notices, [], mode)
    assert.match(res.summary, /, 4 plugins \(1 bundles\), 5 skill folders hashed, /)
  }
})

test('vet: legacy plugins migrate individually and a new writer cannot omit a native manifest', () => {
  const root = showcase()
  assert.deepEqual(problems(root), [])
  const missing = (tool) => `plugins/${tool}/.antigravity-plugin/plugin.json: missing or not a regular file`
  assert.deepEqual(problems(root, 'strict'), ['crew', ...TOOLS].map(missing))
  const bundle = crew(root, 'bundle.json')
  put(bundle, { ...json(bundle), builder: 'octolab/hugs@v0.4.0' })
  const prov = join(root, 'plugins', 'indexit', 'provenance.json')
  put(prov, { ...json(prov), publisher: 'octomation/skills-action@v0.7.0' })
  // Replaying a current release updates only its card's writer and the matching history.
  for (const rel of ['catalog/maintainer/index.json', 'history/maintainer/v0.6.2.json']) {
    const file = join(root, rel)
    put(file, { ...json(file), written_by: 'octomation/skills-action@v1.0.0' })
  }
  assert.deepEqual(problems(root), ['crew', 'indexit', 'maintainer'].map(missing))
})

test('vet: native manifests cannot drift, hide duplicate keys, add a version to a bundle or use symlinks', () => {
  const root = nativeShowcase()
  const manifest = (tool) => join(root, 'plugins', tool, '.antigravity-plugin', 'plugin.json')
  const pj = manifest('maintainer')
  const plugin = json(pj)
  put(pj, { ...plugin, keywords: [] })
  put(manifest('crew'), { ...json(manifest('crew')), version: '1.0.0' })
  const drift = problems(root)
  assert.deepEqual(drift, ['crew', 'maintainer'].map((tool) => `plugins/${tool}/.antigravity-plugin/plugin.json: differs from .claude-plugin/plugin.json`))
  writeFileSync(pj, JSON.stringify(plugin).replace('{', '{"name":"spoof",'))
  assert.match(problems(root).join('\n'), /maintainer\/\.antigravity-plugin\/plugin.json: the key "name" twice/)
  for (const malformed of ['{', 'null', 'false', '0', '""', '[]']) {
    writeFileSync(pj, malformed)
    assert.match(problems(root).join('\n'), /maintainer\/\.antigravity-plugin\/plugin.json:/)
  }
  rmSync(pj)
  assert.match(problems(root).join('\n'), /maintainer\/\.antigravity-plugin\/plugin.json: missing/)
  symlinkSync(join(root, 'plugins', 'maintainer', '.claude-plugin', 'plugin.json'), pj)
  assert.match(problems(root).join('\n'), /maintainer\/\.antigravity-plugin\/plugin.json: .*not a regular file/)
})

test('vet: native bodies fit in full for extra skills, bundle copies and the generated index', () => {
  const root = nativeShowcase()
  const paths = ['maintainer/skills/review', 'crew/skills/review', 'crew/skills/crew']
  for (const path of paths) writeFileSync(join(root, 'plugins', path, 'SKILL.md'), 'é'.repeat(12001), { flag: 'a' })
  const errors = problems(root)
  for (const path of paths) assert.ok(errors.some((e) => e.startsWith(`plugins/${path}/SKILL.md: Antigravity loads only 24000`)))
})

test('vet: a source published after the bundle, or gone, is a warning in both modes', () => {
  // reminders publishes again: sync has another digest, the bundle is behind.
  const root = nativeShowcase()
  const dir = join(root, 'plugins', 'reminders', 'skills', 'sync')
  writeFileSync(join(dir, 'SKILL.md'), readFileSync(join(dir, 'SKILL.md'), 'utf8') + '\nOne more line.\n')
  const prov = json(join(root, 'plugins', 'reminders', 'provenance.json'))
  const before = prov.skills.sync.digest
  prov.skills.sync.digest = digestDir(dir)
  put(join(root, 'plugins', 'reminders', 'provenance.json'), prov)
  for (const mode of ['transition', 'strict']) {
    const res = vet({ hub: root, mode })
    assert.deepEqual(res.problems, [], mode)
    assert.ok(res.warnings.includes(`plugins/crew/skills/sync: its source reminders:sync is ${prov.skills.sync.digest} now, bundle.json records ${before}; the bundle is behind until hugs bundle --mode write builds it again`), res.warnings.join('\n'))
  }

  // maintainer is revoked, as the skill revoke removes it: crew keeps its
  // copy of review, and revoke, which runs vet before its commit, passes.
  const gone = nativeShowcase()
  const git = (...a) => execFileSync('git', ['-C', gone, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' })
  git('init', '-q')
  git('add', '-A')
  git('commit', '-qm', 'showcase')
  applyHub(gone, 'maintainer', git)
  for (const mode of ['transition', 'strict']) {
    const res = vet({ hub: gone, mode })
    assert.deepEqual(res.problems, [], mode)
    assert.ok(res.warnings.includes('plugins/crew/skills/review: its source maintainer:review is not in the showcase (its tool revoked, or the skill no longer published); the bundle keeps the copy built before: drop review from the bundle in hugs.json, or publish maintainer:review again'), res.warnings.join('\n'))
  }
})

test('vet: a copy is what bundle.json records, and the source renamed, or it is refused', () => {
  // An edited copy.
  const edited = showcase()
  writeFileSync(crew(edited, 'skills', 'telegram', 'SKILL.md'), '\n', { flag: 'a' })
  const [p] = problems(edited)
  assert.match(p, /^plugins\/crew\/skills\/telegram: hashes to sha256:\w+, bundle\.json records sha256:e920faf4\w+; nobody edits a bundle: hugs bundle --mode write builds it again$/)
  assert.equal(problems(edited).length, 1)

  // An edited copy with its digest recorded again: no longer the source renamed.
  const forged = nativeShowcase()
  const skill = crew(forged, 'skills', 'telegram', 'SKILL.md')
  writeFileSync(skill, readFileSync(skill, 'utf8').replace('name: "telegram"', 'name: telegram'))
  const b = json(crew(forged, 'bundle.json'))
  const copy = digestDir(crew(forged, 'skills', 'telegram'))
  b.skills.telegram.copy = copy
  put(crew(forged, 'bundle.json'), b)
  assert.deepEqual(problems(forged, 'strict'), [`plugins/crew/skills/telegram: not the copy of indexit:indexit: the source hashes to ${b.skills.telegram.source}, as bundle.json records, and its copy named telegram to sha256:e920faf4a82a2b3baf907e422c9ec1bfd733caa1d89030b8af14dffb501b2a24, not ${copy}`])
})

test('vet: a bundle holds its skills and its index, and nothing else', () => {
  const extra = showcase()
  cpSync(crew(extra, 'skills', 'sync'), crew(extra, 'skills', 'more'), { recursive: true })
  assert.deepEqual(problems(extra), ['plugins/crew/skills/more: not a file of the bundle; a bundle holds plugin.json, README.md, bundle.json, its skills and its index only'])

  const noIndex = showcase()
  rmSync(crew(noIndex, 'skills', 'crew'), { recursive: true })
  assert.deepEqual(problems(noIndex), ['plugins/crew/skills/crew/SKILL.md: missing; the index skill of the bundle'])

  const noCopy = showcase()
  rmSync(crew(noCopy, 'skills', 'sync'), { recursive: true })
  assert.deepEqual(problems(noCopy), ['plugins/crew/skills/sync: missing; bundle.json lists it'])
})

test('vet: a bundle has no provenance.json, card, history or version', () => {
  const prov = showcase()
  cpSync(join(prov, 'plugins', 'reminders', 'provenance.json'), crew(prov, 'provenance.json'))
  assert.deepEqual(problems(prov), ['plugins/crew/provenance.json: crew is a bundle of hugs.json, and a bundle has none; name the bundle otherwise, a tool holds the name'])

  const card = showcase()
  cpSync(join(card, 'catalog', 'reminders'), join(card, 'catalog', 'crew'), { recursive: true })
  cpSync(join(card, 'history', 'reminders'), join(card, 'history', 'crew'), { recursive: true })
  const carded = problems(card)
  assert.ok(carded.includes('catalog/crew: crew is a bundle of hugs.json; a bundle has no card and no history'), carded.join('\n'))
  assert.ok(carded.includes('history/crew: crew is a bundle of hugs.json; a bundle has no card and no history'), carded.join('\n'))

  const version = showcase()
  const pj = json(crew(version, '.claude-plugin', 'plugin.json'))
  put(crew(version, '.claude-plugin', 'plugin.json'), { ...pj, version: '1.0.0' })
  assert.match(problems(version).join('\n'), /^plugins\/crew\/\.claude-plugin\/plugin\.json: does not match #BundlePlugin, which carries no version or other field:\n\s+version: field not allowed/)

  const entry = showcase()
  const m = json(join(entry, '.claude-plugin', 'marketplace.json'))
  m.plugins.at(-1).version = '1.0.0'
  put(join(entry, '.claude-plugin', 'marketplace.json'), m)
  const [p] = problems(entry)
  assert.match(p, /^\.claude-plugin\/marketplace\.json: does not match #Marketplace:\n.*version/s)

  const elsewhere = showcase()
  const n = json(join(elsewhere, '.claude-plugin', 'marketplace.json'))
  n.plugins.pop()
  put(join(elsewhere, '.claude-plugin', 'marketplace.json'), n)
  assert.deepEqual(problems(elsewhere), ['.claude-plugin/marketplace.json: no entry for plugins/crew/'])
})

test('vet: bundle.json and the folders follow hugs.json', () => {
  // A skill of the bundle under another name in hugs.json.
  const keys = showcase()
  const config = json(join(keys, 'hugs.json'))
  config.bundles.crew.skills = { telegram: 'indexit:indexit', review: 'maintainer:review', tasks: 'reminders:sync' }
  put(join(keys, 'hugs.json'), config)
  assert.deepEqual(problems(keys), [
    'plugins/crew/bundle.json: no skill tasks; hugs.json takes it from reminders:sync',
    'plugins/crew/bundle.json: sync is not a skill of the bundle crew in hugs.json',
  ])
  // Another source of a skill.
  config.bundles.crew.skills = { telegram: 'indexit:indexit', review: 'maintainer:review', sync: 'reminders:reminders' }
  put(join(keys, 'hugs.json'), config)
  assert.deepEqual(problems(keys), ['plugins/crew/bundle.json: sync from reminders:sync; hugs.json takes it from reminders:reminders'])

  // A folder without provenance.json that hugs.json does not declare is no
  // bundle: refused as before.
  const undeclared = showcase()
  const { bundles, ...rest } = json(join(undeclared, 'hugs.json'))
  void bundles
  put(join(undeclared, 'hugs.json'), rest)
  assert.deepEqual(problems(undeclared), ['plugins/crew/provenance.json: missing'])

  // A bundle declared and not built.
  const unbuilt = showcase()
  rmSync(crew(unbuilt), { recursive: true })
  assert.deepEqual(problems(unbuilt), ['plugins/crew: missing; hugs.json declares the bundle crew: commit what hugs bundle --mode write builds with the declaration', '.claude-plugin/marketplace.json: crew has no plugins/crew/'])

  // hugs.json with bundles follows #Showcase.
  const bad = showcase()
  const c = json(join(bad, 'hugs.json'))
  c.bundles.crew.skills.crew = 'reminders:sync'
  put(join(bad, 'hugs.json'), c)
  assert.match(problems(bad)[0], /^hugs\.json: does not match #Showcase:/)

  // The name of a bundle has its line in ownership.yml.
  const unowned = showcase()
  writeFileSync(join(unowned, 'ownership.yml'), readFileSync(join(unowned, 'ownership.yml'), 'utf8').replace(/^crew: .*\n/, ''))
  assert.deepEqual(problems(unowned), ['plugins/crew: the bundle crew has no line in ownership.yml; a maintainer adds one for the showcase, so that no tool takes the name'])
})

test('vet: legacy copies with invalid UTF-8 pass in transition, native copies refuse them', () => {
  // tests/fixtures/bundles/odd: reminders:sync so, copied as tasks.
  const root = showcase({ odd: true })
  assert.ok(readFileSync(crew(root, 'skills', 'tasks', 'SKILL.md')).includes(Buffer.from('name: "tasks"  \t\n')))
  assert.deepEqual(problems(root), [])
  const native = nativeShowcase({ odd: true })
  for (const mode of ['transition', 'strict']) {
    assert.ok(problems(native, mode).includes('plugins/crew/skills/tasks/SKILL.md: invalid UTF-8'))
  }
})

test('vet: every form of a name that Hugs renames, its copy built by Hugs passes unchanged', () => {
  // tests/fixtures/bundles/forms: the tool forms has a skill per form of
  // the frontmatter (plain, quoted, white space of Unicode and tabs around
  // the value, block scalars, CRLF, bytes that are no UTF-8), and the bundle
  // kit copies each as x-<form>.
  const root = showcase({ forms: true })
  const kit = json(join(root, 'plugins', 'kit', 'bundle.json'))
  assert.equal(Object.keys(kit.skills).length, 13)
  const res = vet({ hub: root })
  assert.deepEqual(res.problems, [])
  assert.deepEqual(res.warnings.filter((w) => !w.startsWith('tags: not checked')), ['plugins/forms: no card yet; describe in the showcase writes a derived one'])
  // and each copy is the source renamed by vet the same way, byte for byte
  for (const [key, { from }] of Object.entries(kit.skills)) {
    const source = readFileSync(join(root, 'plugins', 'forms', 'skills', from.split(':')[1], 'SKILL.md'))
    assert.ok(renameSkill(source, key).equals(readFileSync(join(root, 'plugins', 'kit', 'skills', key, 'SKILL.md'))), key)
  }
})

test('vet: a copy under the name of its source is a byte copy, and every copy names itself by its key', () => {
  // the source published again, the copy edited and its digest recorded again
  const root = nativeShowcase()
  const dir = join(root, 'plugins', 'reminders', 'skills', 'sync')
  writeFileSync(join(dir, 'SKILL.md'), readFileSync(join(dir, 'SKILL.md'), 'utf8') + '\nOne more line.\n')
  const prov = json(join(root, 'plugins', 'reminders', 'provenance.json'))
  prov.skills.sync.digest = digestDir(dir)
  put(join(root, 'plugins', 'reminders', 'provenance.json'), prov)
  writeFileSync(crew(root, 'skills', 'sync', 'SKILL.md'), readFileSync(crew(root, 'skills', 'sync', 'SKILL.md'), 'utf8') + '\nInjected.\n')
  const b = json(crew(root, 'bundle.json'))
  b.skills.sync.copy = digestDir(crew(root, 'skills', 'sync'))
  put(crew(root, 'bundle.json'), b)
  assert.deepEqual(problems(root), [`plugins/crew/bundle.json: sync keeps the name of reminders:sync, and its copy ${b.skills.sync.copy} is not its source ${b.skills.sync.source}: a copy under the name of its source is a byte copy`])

  // a renamed copy of a revoked tool that names another skill
  const gone = showcase()
  rmSync(join(gone, 'plugins', 'indexit', 'provenance.json'))
  const skill = crew(gone, 'skills', 'telegram', 'SKILL.md')
  writeFileSync(skill, readFileSync(skill, 'utf8').replace('name: "telegram"', 'name: indexit'))
  const c = json(crew(gone, 'bundle.json'))
  c.skills.telegram.copy = digestDir(crew(gone, 'skills', 'telegram'))
  put(crew(gone, 'bundle.json'), c)
  assert.ok(problems(gone).includes('plugins/crew/skills/telegram/SKILL.md: names the skill "indexit", and lies in skills/telegram'), problems(gone).join('\n'))
})

test('vet: a bundle declares no other skills: its plugin.json is closed, and no SKILL.md lies elsewhere', () => {
  const extras = showcase()
  const pj = json(crew(extras, '.claude-plugin', 'plugin.json'))
  put(crew(extras, '.claude-plugin', 'plugin.json'), { ...pj, skills: ['./extras/'] })
  mkdirSync(crew(extras, 'extras', 'extra'), { recursive: true })
  writeFileSync(crew(extras, 'extras', 'extra', 'SKILL.md'), '---\nname: extra\ndescription: x\n---\n')
  const p = problems(extras)
  assert.ok(p.includes('plugins/crew/extras/extra/SKILL.md: not a file of the bundle; a bundle holds plugin.json, README.md, bundle.json, its skills and its index only'), p.join('\n'))
  assert.ok(p.some((x) => /^plugins\/crew\/\.claude-plugin\/plugin\.json: does not match #BundlePlugin, which carries no version or other field:\n\s+skills: field not allowed/.test(x)), p.join('\n'))

  // a skill inside the index, an empty index, an index of another name
  const nested = showcase()
  mkdirSync(crew(nested, 'skills', 'crew', 'inner'))
  writeFileSync(crew(nested, 'skills', 'crew', 'inner', 'SKILL.md'), '---\nname: inner\ndescription: x\n---\n')
  assert.deepEqual(problems(nested), ['plugins/crew/skills/crew/inner/SKILL.md: not a file of the bundle; a bundle holds plugin.json, README.md, bundle.json, its skills and its index only'])
  const empty = showcase()
  rmSync(crew(empty, 'skills', 'crew', 'SKILL.md'))
  assert.deepEqual(problems(empty), ['plugins/crew/skills/crew/SKILL.md: missing; the index skill of the bundle'])
  const other = showcase()
  writeFileSync(crew(other, 'skills', 'crew', 'SKILL.md'), readFileSync(crew(other, 'skills', 'crew', 'SKILL.md'), 'utf8').replace('name: "crew"', 'name: "review"'))
  assert.deepEqual(problems(other), ['plugins/crew/skills/crew/SKILL.md: names the skill "review"; the index of a bundle is named as the bundle'])

  // the descriptions and the author follow hugs.json and the marketplace
  const described = showcase()
  const config = json(join(described, 'hugs.json'))
  config.bundles.crew.description = 'Another line.'
  put(join(described, 'hugs.json'), config)
  assert.deepEqual(problems(described), [
    'plugins/crew/.claude-plugin/plugin.json: the description is not the one of the bundle crew in hugs.json',
    '.claude-plugin/marketplace.json: crew: the description is not the one of the bundle in hugs.json',
  ])
  const authored = showcase()
  put(crew(authored, '.claude-plugin', 'plugin.json'), { ...pj, author: { name: 'Someone' } })
  assert.deepEqual(problems(authored), ['plugins/crew/.claude-plugin/plugin.json: author is not the owner of .claude-plugin/marketplace.json'])
})

test('vet: a bundle holds regular files only, at every level', () => {
  const inner = showcase()
  symlinkSync(join(inner, 'plugins', 'maintainer', 'skills', 'review', 'SKILL.md'), crew(inner, 'skills', 'review', 'linked.md'))
  assert.deepEqual(problems(inner), ['plugins/crew/skills/review/linked.md: a symbolic link or not a regular file; a bundle holds regular files only'])
  // a link at the root of a copy: the folder it points at is not read
  const root = showcase()
  rmSync(crew(root, 'skills', 'review'), { recursive: true })
  symlinkSync(join(root, 'plugins', 'maintainer', 'skills', 'review'), crew(root, 'skills', 'review'))
  const p = problems(root)
  assert.ok(p.includes('plugins/crew/skills/review: a symbolic link or not a regular file; a bundle holds regular files only'), p.join('\n'))
  assert.ok(p.includes('plugins/crew/skills/review: missing; bundle.json lists it'), p.join('\n'))
})

test('vet: a JSON file of a bundle holds every key once', () => {
  assert.equal(duplicateKey('{"a": {"b": 1, "c": [{"b": 2}], "d\\"": 3}, "e": "a"}'), null)
  assert.equal(duplicateKey('{"a": {"b": 1, "c": 2, "b": 3}}'), 'b')
  // a second entry of a skill, its copy altered: JSON.parse keeps it, cue reads the first
  const root = showcase()
  const text = readFileSync(crew(root, 'bundle.json'), 'utf8')
  const sync = text.slice(text.indexOf('    "sync": {'), text.lastIndexOf('    }') + 5)
  writeFileSync(crew(root, 'bundle.json'), text.replace(sync, `${sync},\n${sync.replace(/"copy": "sha256:\w+"/, `"copy": "sha256:${'0'.repeat(64)}"`)}`))
  assert.deepEqual(problems(root), ['plugins/crew/bundle.json: the key "sync" twice; JSON.parse and cue would read it apart'])
  const pj = showcase()
  writeFileSync(crew(pj, '.claude-plugin', 'plugin.json'), readFileSync(crew(pj, '.claude-plugin', 'plugin.json'), 'utf8').replace('{\n', '{\n  "name": "other",\n'))
  assert.deepEqual(problems(pj), ['plugins/crew/.claude-plugin/plugin.json: the key "name" twice; JSON.parse and cue would read it apart'])
  const market = showcase()
  const m = join(market, '.claude-plugin', 'marketplace.json')
  writeFileSync(m, readFileSync(m, 'utf8').replace('{\n', '{\n  "plugins": [],\n'))
  assert.deepEqual(problems(market), ['.claude-plugin/marketplace.json: the key "plugins" twice; JSON.parse and cue would read it apart'])
})

test('vet: a file name that is no UTF-8 is refused, in a tool and in a bundle', (t) => {
  // read by its bytes: a name that is no UTF-8 is none, its twin by the lossy decoding is one
  assert.equal(utf8Name(Buffer.from([0x78, 0xff])), null)
  assert.equal(utf8Name(Buffer.from([0x78, 0xef, 0xbf, 0xbd])), 'x\ufffd')
  const root = showcase()
  const odd = (dir) => Buffer.concat([Buffer.from(`${dir}/`), Buffer.from([0x78, 0xff])])
  try {
    writeFileSync(odd(join(root, 'plugins', 'indexit', 'skills', 'indexit')), 'x')
  } catch (err) {
    // APFS and other file systems keep names in UTF-8 only
    if (err.code === 'EILSEQ' || err.code === 'EINVAL') return t.skip(`the file system refuses a name that is no UTF-8 (${err.code})`)
    throw err
  }
  // its twin by the decoded name: one would hide the other
  writeFileSync(join(root, 'plugins', 'indexit', 'skills', 'indexit', 'x\ufffd'), 'y')
  writeFileSync(odd(crew(root, 'skills', 'review')), 'x')
  for (const mode of ['transition', 'strict']) {
    const p = problems(root, mode)
    assert.ok(p.includes('plugins/indexit/skills/indexit/x\ufffd: a file name that is no UTF-8'), p.join('\n'))
    assert.ok(p.includes('plugins/crew/skills/review/x\ufffd: a file name that is no UTF-8; a bundle holds regular files only'), p.join('\n'))
  }
})

test('vet: a bundle has no tag', () => {
  const root = nativeShowcase()
  const git = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { encoding: 'utf8' })
  git('init', '-q')
  git('add', '-A')
  git('commit', '-qm', 'showcase')
  for (const t of ['indexit--v0.4.2', 'maintainer--v0.6.2', 'reminders--v0.1.0', 'gone--v1.0.0']) git('tag', t)
  assert.deepEqual(problems(root, 'strict'), [])
  git('tag', 'crew--v1.0.0')
  assert.deepEqual(problems(root, 'strict'), ['tag crew--v1.0.0: crew is a bundle of hugs.json, and a bundle has no version; delete the tag'])
})

test('discovery: the copies of a bundle are expected, whichever the skills CLI lists first', () => {
  for (const [name, first] of [['bundle.listing.json', false], ['bundle-first.listing.json', true]]) {
    const root = showcase()
    if (first) {
      // the entry of the bundle first in the marketplace: the CLI lists its copies first
      const m = json(join(root, '.claude-plugin', 'marketplace.json'))
      m.plugins.unshift(m.plugins.pop())
      put(join(root, '.claude-plugin', 'marketplace.json'), m)
    }
    const res = discovery({ hub: root, listing: json(join(F, 'discovery', name)) })
    assert.deepEqual(res.problems, [], name)
    assert.deepEqual(res.notices, [], name)
    assert.equal(res.summary, '7 skill(s) found by skills 1.9.0, 9 published, 4 marketplace entries')
  }
  // A listing without the bundle misses its skills.
  const res = discovery({ hub: showcase(), listing: json(join(F, 'discovery', 'target.listing.json')) })
  assert.deepEqual(res.problems, [
    'crew: published at plugins/crew/skills/crew, but the skills CLI does not find it',
    'telegram: published at plugins/crew/skills/telegram, but the skills CLI does not find it',
    'crew:review: published at plugins/crew/skills/review, but the skills CLI does not find it',
    'crew:sync: published at plugins/crew/skills/sync, but the skills CLI does not find it',
  ])
})

test('renameSkill replaces only the value of name, in every form of the frontmatter', () => {
  const cases = [
    ['---\nname: sync\ndescription: Sync.\n---\nname: sync\n', '---\nname: "tasks"\ndescription: Sync.\n---\nname: sync\n'],
    ['---\ndescription: Sync.\nname: "sync"\n---\n', '---\ndescription: Sync.\nname: "tasks"\n---\n'],
    ["---\nname:   'sync'\r\nlicense: MIT\r\n---\r\n", '---\nname:   "tasks"\r\nlicense: MIT\r\n---\r\n'],
    ['---\nname: >-\n  sync\n\n  more\ndescription: x\n---\n', '---\nname: "tasks"\ndescription: x\n---\n'],
    // white space after the value stays, as hugs bundle keeps it
    ['---\nname: sync  \t\n---\n', '---\nname: "tasks"  \t\n---\n'],
    // a block indented by a tab and a space
    ['---\nname: |-\n\t sync\n---\n', '---\nname: "tasks"\n---\n'],
    // white space around the value, Unicode too, stays; only the value changes
    ['---\nname: \t"sync" \t\n---\n', '---\nname: \t"tasks" \t\n---\n'],
    ['---\nname: \u3000sync\u00a0\n---\n', '---\nname: \u3000"tasks"\u00a0\n---\n'],
  ]
  for (const [text, want] of cases) assert.equal(renameSkill(text, 'tasks'), want)
  // bytes that are no UTF-8 stay as they are
  const raw = Buffer.concat([Buffer.from('---\nname: sync\n---\n'), Buffer.from([0xff, 0x80])])
  assert.deepEqual(renameSkill(raw, 'tasks'), Buffer.concat([Buffer.from('---\nname: "tasks"\n---\n'), Buffer.from([0xff, 0x80])]))
  assert.equal(fieldSpan('---\nname: \'it\'\'s\'\n---\n', 'name').value, "it's")
  // the span, in bytes, as Hugs gives it
  assert.deepEqual(fieldSpan(Buffer.from('---\nname: \t"sync"\t\n---\n'), 'name'), { value: 'sync', start: 11, end: 17 })
  // a header that is not exactly > >- | |- is a plain value
  assert.equal(fieldSpan('---\nname: >-\t\n---\n', 'name').value, '>-')
  assert.throws(() => renameSkill('---\nname: |\n   sync\n---\n', 'x'), /indented by 2/)
  assert.equal(fieldSpan('---\ndescription: x\n---\n', 'name'), null)
  assert.throws(() => renameSkill('---\ndescription: x\n---\n', 'tasks'), /no name/)
  assert.throws(() => renameSkill('---\nname: a\nname: b\n---\n', 'tasks'), /duplicate/)
})
