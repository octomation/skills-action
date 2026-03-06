#!/usr/bin/env node
// vet checks a skills showcase checkout: every card and every file of a
// version against the contract of Hugs (schema/hugs/, #SkillsRecord and
// #SkillsVersion), the inventory against schema/inventory.cue, and the
// rules a schema can't see across files:
//
//   node schema/vet.mjs <showcase> [--mode transition|strict]
//
// A card agrees with its plugin: the tag, the commit, the skills and the
// digest of provenance.json, and the files of every skill hash to their
// digests; a card behind its provenance.json is refused: the tool publishes
// again. plugin.json and the entry of .claude-plugin/marketplace.json follow
// the rule of the card; every tool has a card; the file of the card's
// version agrees with the card; the tags <tool>--vX.Y.Z of the checkout name
// published versions, and the ref of a file of a version is one of them.
// A plugin name belongs to one repository, the one its line of
// ownership.yml gives (schema/ownership.mjs): the file is there and parses,
// every plugin name with records (its card, the files of its versions, its
// plugin) has a line, and every card and file of a version names the id of
// that line; a line without records reserves the name. publish claims a
// free name and refuses a held one by the same file. A skill name is unique inside its
// plugin only: the same name in two plugins is a notice, as the skills
// CLI installs only the first of two skills of one name. vet reads no
// PUB_SKILLS: the gate admits publishers, the showcase checks names. A
// bundle, plugins/<bundle>/ whose name is a key of bundles in hugs.json, is
// built by hugs bundle from the skills of the tools: it has bundle.json, no
// provenance.json, card or history, and checkBundle checks it instead. A
// record of a contract before Hugs (with link or publisher) is refused with
// its fix, a publication again, in both modes. vet knows no address and
// no command: Hugs makes them.
//
// The mode is about the inventory of the tools that have not published with
// this action yet. transition (the default) accepts under a derived card a
// plugin.json and an entry of marketplace.json that an old pin of the
// publisher wrote, off the rule, as warnings; a plugin.json that names a
// renamed repository; a plugin without its card yet; a tag of a published
// version not in the checkout yet. strict accepts the rule only. The
// identity of a plugin.json, its name and repository, is never a warning.
//
// It needs cue v0.18.0 on PATH, or its path in CUE_BIN, and nothing else: it
// runs from a copy of this folder.
// It reads files only; it neither writes nor calls an API.
import { recordedSkills } from '../schema/provenance.mjs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONTRACT, CueRunError, INVENTORY, TYPE, vetFiles } from './contract.mjs'

// Keep the contract helpers available to the dependency-free schema entry.
export { CONTRACT, CueRunError, INVENTORY, PACKAGE, TYPE, showcaseProblem, vetFiles, vetValue } from './contract.mjs'
import { fieldSpan, parseFrontmatter, renameSkill } from '../schema/frontmatter.mjs'
import { FILE as OWNERSHIP, MISSING, parse as parseOwnership, recordProblem } from '../schema/ownership.mjs'

function usage(msg) {
  if (msg) process.stderr.write(`vet: ${msg}\n`)
  process.stderr.write('usage: node schema/vet.mjs <showcase> [--mode transition|strict]\n')
  process.exit(2)
}

function parseArgs(argv) {
  let hub = null
  let mode = 'transition'
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--mode') mode = argv[++i]
    else if (a.startsWith('--mode=')) mode = a.slice(7)
    else if (a.startsWith('-')) usage(`unknown flag ${a}`)
    else if (hub === null) hub = a
    else usage('one showcase at a time')
  }
  if (!hub) usage('no showcase')
  if (mode !== 'transition' && mode !== 'strict') usage(`unknown mode ${mode}`)
  return { hub, mode }
}

// cueVet returns the error text of cue vet of a file by a definition of the
// contract, or of the inventory, or '' when the file passes.
function cueVet(definition, file, schema) {
  const bin = process.env.CUE_BIN || 'cue'
  try {
    return vetFiles(bin, definition, [file], schema).join('\n')
  } catch (err) {
    if (err instanceof CueRunError) throw new Error(`vet: cue: ${err.message}; vet needs cue v0.18 ${process.env.CUE_BIN ? 'in CUE_BIN' : 'on PATH'}`)
    throw err
  }
}
const vetContract = (definition, file) => cueVet(definition, file)
const vetInventory = (definition, file) => cueVet(definition, file, [INVENTORY])

// readJSON returns the object a file holds, or null with a problem: every
// file it reads is a JSON object, so null, a list or a scalar is one too.
let ROOT = '.'

// duplicateKey is the first key that an object of a JSON text holds twice,
// or null: JSON.parse keeps the last, and cue reads the text. text is valid
// JSON.
export function duplicateKey(text) {
  const stack = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      let j = i + 1
      while (text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      const top = stack.at(-1)
      if (top?.keys && top.expectKey) {
        const key = JSON.parse(text.slice(i, j + 1))
        if (top.keys.has(key)) return key
        top.keys.add(key)
        top.expectKey = false
      }
      i = j
    } else if (c === '{') stack.push({ keys: new Set(), expectKey: true })
    else if (c === '[') stack.push({})
    else if (c === '}' || c === ']') stack.pop()
    else if (c === ',' && stack.at(-1)?.keys) stack.at(-1).expectKey = true
  }
  return null
}

function readJSON(path, problems, { unique = false } = {}) {
  const at = relative(ROOT, path) || path
  let value
  let text
  try {
    text = readFileSync(path, 'utf8')
    value = JSON.parse(text)
  } catch (err) {
    problems.push(`${at}: ${err.message}`)
    return null
  }
  const twice = unique ? duplicateKey(text) : null
  if (twice !== null) {
    problems.push(`${at}: the key ${JSON.stringify(twice)} twice; JSON.parse and cue would read it apart`)
    return null
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    problems.push(`${at}: not a JSON object`)
    return null
  }
  return value
}

// thumbProblem says what is wrong with the picture next to a record under
// the shared core rule of the hubs for thumb.png, or returns '' when it is good: a PNG whose first chunk is
// IHDR of 2400×1260 or 1200×630, at most 2 MiB.
function thumbProblem(path) {
  if (!existsSync(path)) return 'missing'
  if (!statSync(path).isFile()) return 'not a file'
  const b = readFileSync(path)
  if (b.length > 2097152) return `${b.length} bytes, more than 2097152`
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (b.length < 24 || !b.subarray(0, 8).equals(sig) || b.toString('latin1', 12, 16) !== 'IHDR') return 'not a PNG with IHDR first'
  const w = b.readUInt32BE(16)
  const h = b.readUInt32BE(20)
  if (!((w === 2400 && h === 1260) || (w === 1200 && h === 630))) return `${w}×${h}, not 2400×1260 or 1200×630`
  return ''
}

function dirs(path) {
  if (!existsSync(path)) return []
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort()
}

// agentDescription is the description of the main SKILL.md of a tool in the
// hub: the text the rule puts in plugin.json and marketplace.json.
function agentDescription(hub, tool, primary, problems) {
  const path = join(hub, 'plugins', tool, 'skills', primary, 'SKILL.md')
  try {
    const { data } = parseFrontmatter(readFileSync(path, 'utf8'))
    if (typeof data.description !== 'string') throw new Error('no description')
    return data.description
  } catch (err) {
    problems.push(`${join('plugins', tool, 'skills', primary, 'SKILL.md')}: ${err.message}`)
    return null
  }
}

// entriesOf lists a folder by the bytes of its names: { name, dirent },
// name the name read as UTF-8, or null when its bytes are no UTF-8. Read as
// strings, two names that are no UTF-8 would decode alike (U+FFFD) and one
// file would hide the other.
const UTF8 = new TextDecoder('utf-8', { fatal: true })
export function utf8Name(bytes) {
  try {
    return UTF8.decode(bytes)
  } catch {
    return null
  }
}
function entriesOf(d) {
  return readdirSync(d, { withFileTypes: true, encoding: 'buffer' }).map((dirent) => ({ name: utf8Name(dirent.name), dirent }))
}
const lossy = (bytes) => Buffer.from(bytes).toString('utf8')

// The files of a skill folder, its path with / → its bytes. A name that is
// no UTF-8 is refused: the digest hashes paths as UTF-8.
function folderFiles(dir) {
  const files = new Map()
  const walk = (d, prefix) => {
    for (const { name, dirent: e } of entriesOf(d)) {
      if (name === null) throw new Error(`${prefix ? `${prefix}/` : ''}${lossy(e.name)}: a file name that is no UTF-8`)
      const rel = prefix ? `${prefix}/${name}` : name
      if (e.isDirectory()) walk(join(d, name), rel)
      else if (e.isFile()) {
        if (files.has(rel)) throw new Error(`${rel}: two files of one path`)
        files.set(rel, readFileSync(join(d, name)))
      }
    }
  }
  walk(dir, '')
  return files
}

// The digest of a skill folder (octolab-skill-sha256-v1, the catalog's
// AGENTS.md): for every file in byte order of its path, sha256 takes the path,
// NUL, the decimal size, NUL and the contents.
function filesDigest(files) {
  const h = createHash('sha256')
  for (const rel of [...files.keys()].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
    const bytes = files.get(rel)
    h.update(rel).update('\0').update(String(bytes.length)).update('\0').update(bytes)
  }
  return `sha256:${h.digest('hex')}`
}

const folderDigest = (dir) => filesDigest(folderFiles(dir))

// checkDigests hashes plugins/<tool>/skills/<name>/ of every skill the
// provenance lists and compares it with the recorded digest; it returns the
// number of folders checked.
function checkDigests(hub, tool, prov, problems) {
  const list = prov.skills ? Object.entries(prov.skills).map(([n, s]) => [n, s?.digest]) : [[tool, prov.digest?.value]]
  const on = new Set(dirs(join(hub, 'plugins', tool, 'skills')))
  let n = 0
  for (const [name, want] of list) {
    const dir = join(hub, 'plugins', tool, 'skills', name)
    if (!on.has(name)) {
      problems.push(`plugins/${tool}/skills/${name}: missing; provenance.json lists it`)
      continue
    }
    let got
    try {
      got = folderDigest(dir)
    } catch (err) {
      problems.push(`plugins/${tool}/skills/${name}/${err.message}`)
      continue
    }
    if (got !== want) problems.push(`plugins/${tool}/skills/${name}: hashes to ${got}, provenance.json records ${want}`)
    n++
  }
  for (const name of on) if (!list.some(([n]) => n === name)) problems.push(`plugins/${tool}/skills/${name}: not listed in provenance.json`)
  return n
}

// bundlesOf reads the bundles a hugs.json declares, as a Map of bundle name
// to { description, skills }, skills a Map of the name of a skill in the
// bundle to its source, <plugin>:<skill>, in the order of the file. It
// reads what is there and skips the rest: vet checks hugs.json against
// #Showcase.
export function bundlesOf(config) {
  const out = new Map()
  const bundles = config?.bundles
  if (!bundles || typeof bundles !== 'object' || Array.isArray(bundles)) return out
  for (const [name, bundle] of Object.entries(bundles)) {
    const skills = bundle?.skills && typeof bundle.skills === 'object' && !Array.isArray(bundle.skills) ? bundle.skills : {}
    out.set(name, { description: bundle?.description, skills: new Map(Object.entries(skills).filter(([, from]) => typeof from === 'string')) })
  }
  return out
}

// declaredBundles reads the bundles of hugs.json at the root of a showcase:
// none when the file is missing or unreadable.
export function declaredBundles(hub) {
  try {
    return bundlesOf(JSON.parse(readFileSync(join(hub, 'hugs.json'), 'utf8')))
  } catch {
    return new Map()
  }
}

// readBundles reads the bundles of hugs.json for vet: a hugs.json that
// declares bundles is checked against #Showcase of the contract first, and
// one that does not match declares none.
function readBundles(hub, problems) {
  const path = join(hub, 'hugs.json')
  if (!existsSync(path)) return new Map()
  const config = readJSON(path, problems, { unique: true })
  if (!config || !Object.hasOwn(config, 'bundles')) return new Map()
  const err = vetContract('#Showcase', path)
  if (err) {
    problems.push(`hugs.json: does not match #Showcase:\n${err.replace(/^/gm, '    ')}`)
    return new Map()
  }
  return bundlesOf(config)
}

// treeOf reads a folder with lstat at every level: { files, odd }, files a
// Map of its path with / to the bytes of every regular file, odd the paths
// of what is neither a folder nor a regular file, a symbolic link included.
function treeOf(dir) {
  const files = new Map()
  const odd = []
  const why = new Map()
  const walk = (d, prefix) => {
    for (const { name, dirent } of entriesOf(d)) {
      const rel = prefix ? `${prefix}/${name ?? lossy(dirent.name)}` : (name ?? lossy(dirent.name))
      if (name === null) {
        odd.push(rel)
        why.set(rel, 'a file name that is no UTF-8')
        continue
      }
      const st = lstatSync(join(d, name))
      if (st.isDirectory()) walk(join(d, name), rel)
      else if (st.isFile()) files.set(rel, readFileSync(join(d, name)))
      else odd.push(rel)
    }
  }
  walk(dir, '')
  return { files, odd, why: (rel) => why.get(rel) ?? 'a symbolic link or not a regular file' }
}

// under is the files of a tree below a folder of it, by their paths there.
const under = (files, prefix) => new Map([...files].filter(([rel]) => rel.startsWith(`${prefix}/`)).map(([rel, bytes]) => [rel.slice(prefix.length + 1), bytes]))

// sourceDigest is the digest of the skill <plugin>:<skill> by the
// provenance.json of its tool, both forms of the record, or null when the
// showcase does not publish it.
function sourceDigest(hub, plugin, skill) {
  let prov
  try {
    prov = JSON.parse(readFileSync(join(hub, 'plugins', plugin, 'provenance.json'), 'utf8'))
  } catch {
    return null
  }
  if (prov?.tool !== plugin) return null
  if (prov.skills === undefined && (skill !== plugin || prov.source?.path !== `skills/${plugin}`)) return null
  const digest = prov.skills !== undefined ? prov.skills?.[skill]?.digest : prov.digest?.value
  return typeof digest === 'string' && existsSync(join(hub, 'plugins', plugin, 'skills', skill)) ? digest : null
}

// nameOf is the value of name in the frontmatter of a SKILL.md, or throws.
const nameOf = (bytes) => {
  const span = fieldSpan(bytes, 'name')
  if (!span) throw new Error('no name in its frontmatter')
  return span.value
}

// The files of a bundle besides its skills, as hugs bundle writes them.
const BUNDLE_FILES = ['.claude-plugin/plugin.json', 'README.md', 'bundle.json']

// checkBundle checks plugins/<name>/, a bundle hugs.json declares, built by
// hugs bundle instead of published by a tool, against what hugs bundle
// writes: no provenance.json, card, history or tag; plugin.json, the
// marketplace entry and bundle.json as hugs.json gives them; exactly the
// files of the bundle, regular files only, every copy the folder
// bundle.json records and the index skills/<name>/SKILL.md. A copy under
// the name of its source is a byte copy (copy equals source); every copy
// names itself by its key; a copy whose source still has the digest it was
// copied from is that source, with only the value of name replaced when
// its name in the bundle differs. A source published since, or gone, is a
// warning in both modes: the showcase builds its bundles again after a
// publication, and hugs bundle --mode check is the strict one.
function checkBundle(hub, name, declared, bundles, owner, problems, warnings) {
  const { description, skills } = declared
  const base = `plugins/${name}`
  const dir = join(hub, base)
  if (existsSync(join(dir, 'provenance.json'))) problems.push(`${base}/provenance.json: ${name} is a bundle of hugs.json, and a bundle has none; name the bundle otherwise, a tool holds the name`)
  for (const rel of [`catalog/${name}`, `history/${name}`]) {
    if (existsSync(join(hub, rel))) problems.push(`${rel}: ${name} is a bundle of hugs.json; a bundle has no card and no history`)
  }
  const { files, odd, why } = treeOf(dir)
  for (const rel of odd) problems.push(`${base}/${rel}: ${why(rel)}; a bundle holds regular files only`)
  const keys = new Set(skills.keys())
  let recorded = null
  const bRel = `${base}/bundle.json`
  if (!files.has('bundle.json')) problems.push(`${bRel}: missing; hugs bundle --mode write builds the bundle ${name} of hugs.json`)
  else {
    const b = readJSON(join(hub, bRel), problems, { unique: true })
    const err = b && vetInventory('#Bundle', join(hub, bRel))
    if (err) problems.push(`${bRel}: does not match #Bundle:\n${err.replace(/^/gm, '    ')}`)
    else if (b) {
      recorded = b.skills
      if (b.bundle !== name) problems.push(`${bRel}: names the bundle ${b.bundle}, but lies under plugins/${name}`)
      for (const [key, from] of skills) {
        const rec = b.skills[key]
        if (!rec) problems.push(`${bRel}: no skill ${key}; hugs.json takes it from ${from}`)
        else if (rec.from !== from) problems.push(`${bRel}: ${key} from ${rec.from}; hugs.json takes it from ${from}`)
      }
      for (const key of Object.keys(b.skills)) {
        keys.add(key)
        if (!skills.has(key)) problems.push(`${bRel}: ${key} is not a skill of the bundle ${name} in hugs.json`)
      }
    }
  }
  if (keys.has(name)) problems.push(`${base}: names a skill ${name}, the name of the index of the bundle`)

  // Exactly the files hugs bundle writes.
  const stray = new Set()
  for (const rel of [...files.keys(), ...odd]) {
    if (BUNDLE_FILES.includes(rel) || rel === 'provenance.json' || rel === `skills/${name}/SKILL.md`) continue
    const m = /^skills\/([^/]+)\/./.exec(rel)
    if (m && m[1] !== name && keys.has(m[1])) continue
    // a folder of skills/ that is no skill of the bundle is one problem
    stray.add(m && m[1] !== name ? `skills/${m[1]}` : rel)
  }
  for (const rel of stray) problems.push(`${base}/${rel}: not a file of the bundle; a bundle holds plugin.json, README.md, bundle.json, its skills and its index only`)

  const pjRel = `${base}/.claude-plugin/plugin.json`
  if (!files.has('.claude-plugin/plugin.json')) problems.push(`${pjRel}: missing`)
  else {
    const pj = readJSON(join(hub, pjRel), problems, { unique: true })
    const err = pj && vetInventory('#BundlePlugin', join(hub, pjRel))
    if (err) problems.push(`${pjRel}: does not match #BundlePlugin, which carries no version or other field:\n${err.replace(/^/gm, '    ')}`)
    else if (pj) {
      if (pj.name !== name) problems.push(`${pjRel}: name is ${JSON.stringify(pj.name)}, not ${name}`)
      if (pj.description !== description) problems.push(`${pjRel}: the description is not the one of the bundle ${name} in hugs.json`)
      if (JSON.stringify(pj.author ?? null) !== JSON.stringify(owner ?? null)) problems.push(`${pjRel}: author is not the owner of .claude-plugin/marketplace.json`)
    }
  }

  const index = `skills/${name}/SKILL.md`
  if (!files.has(index)) problems.push(`${base}/${index}: missing; the index skill of the bundle`)
  else {
    try {
      const own = nameOf(files.get(index))
      if (own !== name) problems.push(`${base}/${index}: names the skill ${JSON.stringify(own)}; the index of a bundle is named as the bundle`)
    } catch (e) {
      problems.push(`${base}/${index}: ${e.message}`)
    }
  }
  if (!recorded) return

  for (const [key, rec] of Object.entries(recorded)) {
    if (key === name) continue
    const at = `${base}/skills/${key}`
    const copy = under(files, `skills/${key}`)
    if (!copy.size) {
      problems.push(`${at}: missing; bundle.json lists it`)
      continue
    }
    const [plugin, skill] = rec.from.split(':')
    if (key === skill && rec.copy !== rec.source) problems.push(`${bRel}: ${key} keeps the name of ${rec.from}, and its copy ${rec.copy} is not its source ${rec.source}: a copy under the name of its source is a byte copy`)
    if (!copy.has('SKILL.md')) problems.push(`${at}/SKILL.md: missing`)
    else {
      try {
        const own = nameOf(copy.get('SKILL.md'))
        if (own !== key) problems.push(`${at}/SKILL.md: names the skill ${JSON.stringify(own)}, and lies in skills/${key}`)
      } catch (e) {
        problems.push(`${at}/SKILL.md: ${e.message}`)
      }
    }
    if (odd.some((rel) => rel.startsWith(`skills/${key}/`) || rel === `skills/${key}`)) continue
    const got = filesDigest(copy)
    if (got !== rec.copy) {
      problems.push(`${at}: hashes to ${got}, bundle.json records ${rec.copy}; nobody edits a bundle: hugs bundle --mode write builds it again`)
      continue
    }
    if (bundles.has(plugin)) {
      problems.push(`${bRel}: ${key} from ${rec.from}, a skill of a bundle, not of a tool`)
      continue
    }
    const current = sourceDigest(hub, plugin, skill)
    if (current === null) {
      warnings.push(`${at}: its source ${rec.from} is not in the showcase (its tool revoked, or the skill no longer published); the bundle keeps the copy built before: drop ${key} from the bundle in hugs.json, or publish ${rec.from} again`)
      continue
    }
    if (current !== rec.source) {
      warnings.push(`${at}: its source ${rec.from} is ${current} now, bundle.json records ${rec.source}; the bundle is behind until hugs bundle --mode write builds it again`)
      continue
    }
    const source = treeOf(join(hub, 'plugins', plugin, 'skills', skill))
    if (source.odd.length) {
      problems.push(`plugins/${plugin}/skills/${skill}/${source.odd[0]}: ${source.why(source.odd[0])} in the source of ${at}`)
      continue
    }
    let want
    try {
      if (key !== skill) source.files.set('SKILL.md', renameSkill(source.files.get('SKILL.md') ?? Buffer.alloc(0), key))
      want = filesDigest(source.files)
    } catch (e) {
      problems.push(`${at}: its source ${rec.from} cannot be renamed ${key}: ${e.message}`)
      continue
    }
    if (want !== rec.copy) problems.push(`${at}: not the copy of ${rec.from}: the source hashes to ${rec.source}, as bundle.json records, and its copy${key === skill ? '' : ` named ${key}`} to ${want}, not ${rec.copy}`)
  }
}

// marketOwner is the header owner of .claude-plugin/marketplace.json, which
// hugs bundle writes as the author of a bundle; null when there is none.
function marketOwner(hub) {
  try {
    return JSON.parse(readFileSync(join(hub, '.claude-plugin', 'marketplace.json'), 'utf8'))?.owner ?? null
  } catch {
    return null
  }
}

// checkTags reads the tags of the showcase's git checkout: every
// <tool>--v<version> names a published tool and a version, the version of
// each provenance has its tag, and so has the ref of every file of a
// version. publish tags right after its commit, so in the transition mode a
// missing tag may be one on its way: a warning; strict wants it. Without git
// or without tags it says the tags were not checked.
function checkTags(hub, versions, refs, problems, warnings, mode, bundles = new Map()) {
  const missing = mode === 'strict' ? problems : warnings
  // Only the showcase's own repository: a folder inside another checkout has none.
  const top = spawnSync('git', ['-C', hub, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' })
  const own = top.status === 0 && realpathSync(top.stdout.trim()) === realpathSync(hub)
  const res = own ? spawnSync('git', ['-C', hub, 'tag', '-l', '*--v*'], { encoding: 'utf8' }) : { status: 1 }
  const tags = res.status === 0 ? res.stdout.split('\n').filter(Boolean) : []
  if (!tags.length) {
    warnings.push('tags: not checked; the checkout has no <tool>--v* tags (fetch them with fetch-depth: 0 or git fetch --tags)')
    return 0
  }
  for (const t of tags) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)--v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(t)
    if (!m) problems.push(`tag ${t}: not <tool>--v<version>`)
    else if (bundles.has(m[1])) problems.push(`tag ${t}: ${m[1]} is a bundle of hugs.json, and a bundle has no version; delete the tag`)
  }
  for (const [tool, version] of versions) {
    if (!tags.includes(`${tool}--v${version}`)) missing.push(`plugins/${tool}: no tag ${tool}--v${version} for the published version; publish sets it right after its commit`)
  }
  for (const [rel, ref] of refs) {
    if (!tags.includes(ref)) missing.push(`${rel}: ref ${ref} is not a tag of the checkout`)
  }
  return tags.length
}

// PREVIOUS is the fix of a record of a contract before Hugs.
const previous = (rel, tool, what) => `${rel}: not of contract ${CONTRACT}: it carries ${what}, as the records of skills-action v0.3.3 and earlier and the hand-written ones before them; publish ${tool} again with this version`

// The fields a file of a version shares with the card of that version.
// notes is the release note of the card's neighbours (notesOf in
// scripts/record.mjs, the same rule).
const HISTORY_FIELDS = ['schema', 'type', 'profile', 'repository_id', 'tag', 'sha', 'published_at', 'slogan', 'links', 'notes', 'written_by', 'skills', 'tool_version_range']

const isLine = (s) => typeof s === 'string' && s !== '' && !/^\s|\s$|\s{2}|[\p{Cc}\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u.test(s)

// notesOf is the release note a card gives the file of its version: the
// first link to a changelog showcase that names a note, or null.
function notesOf(rec) {
  const c = (rec.neighbors || []).find((n) => n?.type === 'changelog' && typeof n.notes === 'string')
  if (!c) return null
  return { url: c.notes, slogan: isLine(c.slogan) && [...c.slogan].length <= 48 ? c.slogan : null }
}

// checkHistory checks history/<tool>/<tag>.json: each file against
// #SkillsVersion, named by its tag, of the tool of its folder and of the
// repository of the card; the file of the card's version equal to the card
// on the fields they share; a card without the file of its version is a
// problem. Returns the number of files; refs gets [file, ref] of every ref.
function checkHistory(hub, records, plugins, problems, refs) {
  let count = 0
  const root = join(hub, 'history')
  for (const tool of dirs(root)) {
    if (!plugins.includes(tool)) problems.push(`history/${tool}: no plugins/${tool}/; a revoked tool takes its history with it`)
    const rec = records.get(tool)
    for (const name of readdirSync(join(root, tool)).sort()) {
      const rel = `history/${tool}/${name}`
      const path = join(root, tool, name)
      const file = readJSON(path, problems)
      if (!file) continue
      count++
      if (Object.hasOwn(file, 'install') || Object.hasOwn(file, 'publisher')) {
        // A publication again rewrites the file of its own tag only: every
        // older version publishes again by its tag.
        problems.push(`${previous(rel, tool, 'install or publisher')} at its tag ${name.replace(/\.json$/, '')}: run the Hubs workflow (cd.hub.yml) of the tool by hand with that tag`)
        continue
      }
      const err = vetContract('#SkillsVersion', path)
      if (err) {
        problems.push(`${rel}: does not match #SkillsVersion:\n${err.replace(/^/gm, '    ')}`)
        continue
      }
      if (name !== `${file.tag}.json`) problems.push(`${rel}: holds ${file.tag}; the file of a version is <tag>.json`)
      if (file.ref !== null && file.ref !== `${tool}--${file.tag}`) problems.push(`${rel}: ref must be ${tool}--${file.tag} or null`)
      if (file.ref !== null) refs.push([rel, file.ref])
    }
  }
  for (const [tool, rec] of records) {
    const rel = `history/${tool}/${rec.tag}.json`
    const path = join(hub, rel)
    if (!existsSync(path)) {
      problems.push(`catalog/${tool}/index.json: version ${rec.tag} without its file ${rel}; publish ${tool} again`)
      continue
    }
    let file
    try {
      file = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      continue
    }
    const want = {
      ...Object.fromEntries(HISTORY_FIELDS.map((k) => [k, rec[k]])),
      links: { release: rec.links.release },
      notes: notesOf(rec),
      skills: rec.skills.map((s) => s.name),
    }
    const differ = HISTORY_FIELDS.filter((k) => JSON.stringify(file[k] ?? null) !== JSON.stringify(want[k] ?? null))
    if (differ.length) problems.push(`${rel}: ${differ.join(', ')} differ from catalog/${tool}/index.json`)
  }
  return count
}

// checkOwnership checks ownership.yml against the records: the file is there
// and parses; every name with records has a line; every card and file of a
// version names the repository of its line. A record that cannot be read is
// the problem of its own check above. Returns the number of lines.
function checkOwnership(hub, problems, bundles = new Map()) {
  const path = join(hub, OWNERSHIP)
  // a directory or a link of that name is no file of the showcase
  if (!existsSync(path) || !lstatSync(path).isFile()) {
    problems.push(MISSING)
    return 0
  }
  const { names, error } = parseOwnership(readFileSync(path, 'utf8'))
  if (error) {
    problems.push(error)
    return 0
  }
  const held = new Set([...dirs(join(hub, 'catalog')), ...dirs(join(hub, 'history')), ...dirs(join(hub, 'plugins'))])
  const idOf = (path) => {
    try {
      const v = JSON.parse(readFileSync(path, 'utf8'))
      return Number.isSafeInteger(v?.repository_id) ? v.repository_id : null
    } catch {
      return null
    }
  }
  for (const name of [...held].sort()) {
    if (bundles.has(name)) continue
    if (!names.has(name)) {
      problems.push(recordProblem(names, name, null))
      continue
    }
    const files = [`catalog/${name}/index.json`]
    if (existsSync(join(hub, 'history', name))) for (const f of readdirSync(join(hub, 'history', name)).sort()) if (f.endsWith('.json')) files.push(`history/${name}/${f}`)
    for (const rel of files) {
      if (!existsSync(join(hub, rel))) continue
      const id = idOf(join(hub, rel))
      if (id === null) continue
      const wrong = recordProblem(names, name, id)
      if (wrong) problems.push(`${rel}: ${wrong}`)
    }
  }
  // A bundle holds its name by a line too, whatever repository it names:
  // the showcase's, which the files do not tell.
  for (const name of bundles.keys()) {
    if (!names.has(name)) problems.push(`plugins/${name}: the bundle ${name} has no line in ${OWNERSHIP}; a maintainer adds one for the showcase, so that no tool takes the name`)
  }
  return names.size
}

export function vet({ hub, mode = 'transition' }) {
  ROOT = hub
  const problems = []
  const warnings = []
  // A root that is not a directory is a refusal, not an empty showcase.
  if (!existsSync(hub) || !statSync(hub).isDirectory()) {
    return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no showcase at ${hub}, mode ${mode}` }
  }
  const counts = { published: 0, derived: 0 }
  const records = new Map()
  const versions = new Map()
  let digests = 0

  // Cards.
  for (const tool of dirs(join(hub, 'catalog'))) {
    const rel = join('catalog', tool, 'index.json')
    const path = join(hub, rel)
    if (!existsSync(path)) continue
    const rec = readJSON(path, problems)
    if (!rec) continue
    if (Object.hasOwn(rec, 'link') || Object.hasOwn(rec, 'publisher')) {
      problems.push(previous(rel, tool, 'link or publisher'))
      continue
    }
    if (rec.schema !== CONTRACT || rec.type !== TYPE) {
      problems.push(`${rel}: schema ${JSON.stringify(rec.schema ?? null)}, type ${JSON.stringify(rec.type ?? null)}; a card here is of contract ${CONTRACT}, type ${TYPE}`)
      continue
    }
    const err = vetContract('#SkillsRecord', path)
    if (err) {
      problems.push(`${rel}: does not match #SkillsRecord:\n${err.replace(/^/gm, '    ')}`)
      continue
    }
    if (rec.project.name !== tool) {
      problems.push(`${rel}: names ${rec.project.name}, but lies under catalog/${tool}`)
      continue
    }
    if (rec.thumb === 'thumb.png') {
      const bad = thumbProblem(join(hub, 'catalog', tool, 'thumb.png'))
      if (bad) problems.push(`catalog/${tool}/thumb.png: ${bad}; the card names it`)
    }
    counts[rec.profile]++
    records.set(tool, rec)
  }

  // Plugins: provenance.json and, under a card, plugin.json; a bundle of
  // hugs.json instead by checkBundle.
  const plugins = dirs(join(hub, 'plugins'))
  const bundles = readBundles(hub, problems)
  for (const name of bundles.keys()) {
    if (!plugins.includes(name)) problems.push(`plugins/${name}: missing; hugs.json declares the bundle ${name}: commit what hugs bundle --mode write builds with the declaration`)
  }
  const descriptions = new Map()
  const skillNames = new Map()
  for (const tool of plugins) {
    const base = join('plugins', tool)
    if (bundles.has(tool)) {
      checkBundle(hub, tool, bundles.get(tool), bundles, marketOwner(hub), problems, warnings)
      continue
    }
    const provPath = join(hub, base, 'provenance.json')
    const prov = existsSync(provPath) ? readJSON(provPath, problems) : null
    if (!prov) {
      if (existsSync(provPath)) continue
      problems.push(`${base}/provenance.json: missing`)
      continue
    }
    const err = vetInventory('#Provenance', provPath)
    if (err) {
      problems.push(`${base}/provenance.json: does not match #Provenance:\n${err.replace(/^/gm, '    ')}`)
      continue
    }
    let provSkills
    try {
      provSkills = recordedSkills(prov, tool).map(([name]) => name)
    } catch (err) {
      problems.push(err.message)
      continue
    }
    skillNames.set(tool, provSkills)
    descriptions.set(tool, agentDescription(hub, tool, provSkills[0], problems))
    digests += checkDigests(hub, tool, prov, problems)
    versions.set(tool, prov.version)

    const rec = records.get(tool)
    if (!rec) {
      if (mode === 'strict') problems.push(`${base}: no card catalog/${tool}/index.json; describe in the showcase writes a derived one`)
      else if (!existsSync(join(hub, 'catalog', tool, 'index.json'))) warnings.push(`${base}: no card yet; describe in the showcase writes a derived one`)
      continue
    }

    // The card and the artifact name one release, and the card carries the
    // digest of what it installs. An old pin can publish a newer version
    // without touching the card: the card is then behind the artifact, and
    // a page built from it would show one version and install another. It
    // is refused; a publication again of the tool brings it up. A stale card skips the comparison of the skills and the digest,
    // which the newer version may have changed, but not the check of
    // plugin.json below.
    const stale = []
    if (rec.tag !== prov.source.tag) stale.push(`tag ${rec.tag}, provenance.json ${prov.source.tag}`)
    if (rec.sha !== prov.source.commit) stale.push(`sha ${rec.sha}, provenance.json ${prov.source.commit}`)
    if (stale.length) problems.push(`catalog/${tool}/index.json: ${stale.join('; ')}: the card is behind ${base}; publish ${tool} again: run the Hubs workflow (cd.hub.yml) of ${rec.repository} by hand with an empty tag`)
    else if (rec.digest !== prov.digest.value) problems.push(`catalog/${tool}/index.json: digest ${rec.digest}, provenance.json ${prov.digest.value}; publish ${tool} again`)
    if (rec.repository.toLowerCase() !== prov.source.repository.toLowerCase()) {
      // provenance.json keeps the name at publication; the record the current
      // one. The same id behind both is checked by publish and describe.
      warnings.push(`catalog/${tool}/index.json: repository ${rec.repository}, provenance.json ${prov.source.repository} (renamed?)`)
    }
    const recSkills = rec.skills.map((s) => s.name)
    if (!stale.length && recSkills.join(' ') !== provSkills.join(' ')) {
      problems.push(`catalog/${tool}/index.json: skills ${recSkills.join(', ')}, provenance.json ${provSkills.join(', ')}`)
    }

    // plugin.json follows the rule under a card.
    const pjRel = join(base, '.claude-plugin', 'plugin.json')
    const pjPath = join(hub, pjRel)
    if (!existsSync(pjPath)) {
      problems.push(`${pjRel}: missing`)
      continue
    }
    const pj = readJSON(pjPath, problems)
    if (!pj) continue
    const offRule = []
    const pjErr = vetInventory('#Plugin', pjPath)
    if (pjErr) offRule.push(`does not match #Plugin:\n${pjErr.replace(/^/gm, '    ')}`)
    const owner = rec.repository.split('/')[0]
    const want = {
      version: prov.version,
      description: descriptions.get(tool),
      'author.name': owner,
      'author.url': `https://github.com/${owner}`,
      homepage: rec.project.url ?? undefined,
      license: rec.project.license ?? undefined,
    }
    const got = {
      version: pj.version,
      description: pj.description,
      'author.name': pj.author?.name,
      'author.url': pj.author?.url,
      homepage: pj.homepage,
      license: pj.license,
    }
    for (const [k, v] of Object.entries(want)) {
      if (v === null) continue
      if (got[k] !== v) offRule.push(`${k} is ${JSON.stringify(got[k])}, the rule gives ${JSON.stringify(v)}`)
    }
    // The identity of the plugin is never a warning: an old pin writes the
    // same name and repository as the rule, so a plugin.json that names
    // another tool or repository is not its work.
    const identity = []
    if (pj.name !== tool) identity.push(`name is ${JSON.stringify(pj.name)}, not ${tool}`)
    // The transition mode allows a rename: the name of provenance.json, in
    // any case. The strict rule is the repository of the card as it is.
    const repoOK =
      typeof pj.repository === 'string' &&
      (mode === 'strict'
        ? pj.repository === `https://github.com/${rec.repository}`
        : [rec.repository, prov.source.repository].some((r) => `https://github.com/${r}`.toLowerCase() === pj.repository.toLowerCase()))
    if (!repoOK) {
      const want = mode === 'strict' ? `https://github.com/${rec.repository}` : 'the one of the card or provenance.json'
      identity.push(`repository is ${JSON.stringify(pj.repository)}, not ${want}`)
    }
    for (const o of identity) problems.push(`${pjRel}: ${o}`)
    // Off the rule: a warning under a derived card in the transition mode,
    // since an old pin may still publish the tool; else an error.
    if (offRule.length && mode === 'transition' && rec.profile === 'derived') {
      for (const o of offRule) warnings.push(`${pjRel}: ${o}; the next publication of ${tool} (publish again) restores the rule`)
    } else {
      for (const o of offRule) problems.push(`${pjRel}: ${o}`)
    }
  }
  for (const tool of records.keys()) {
    if (!plugins.includes(tool)) problems.push(`catalog/${tool}/index.json: no plugins/${tool}/`)
  }

  // marketplace.json: one entry per plugin, each after the rule.
  const mRel = join('.claude-plugin', 'marketplace.json')
  const mPath = join(hub, mRel)
  let entries = 0
  if (!existsSync(mPath)) problems.push(`${mRel}: missing`)
  else {
    const m = readJSON(mPath, problems, { unique: bundles.size > 0 })
    const err = m && vetInventory('#Marketplace', mPath)
    if (err) problems.push(`${mRel}: does not match #Marketplace:\n${err.replace(/^/gm, '    ')}`)
    else if (m) {
      const seen = new Set()
      for (const p of m.plugins) {
        entries++
        if (seen.has(p.name)) problems.push(`${mRel}: ${p.name} twice`)
        seen.add(p.name)
        if (!plugins.includes(p.name)) {
          problems.push(`${mRel}: ${p.name} has no plugins/${p.name}/`)
          continue
        }
        if (bundles.has(p.name)) {
          if (p.description !== bundles.get(p.name).description) problems.push(`${mRel}: ${p.name}: the description is not the one of the bundle in hugs.json`)
          continue
        }
        const rule = descriptions.get(p.name)
        if (rule === null || rule === undefined || p.description === rule) continue
        // An entry an old pin wrote under a derived card, or for a plugin
        // without its card yet: as plugin.json.
        if (mode === 'transition' && (records.get(p.name)?.profile ?? 'derived') === 'derived') {
          warnings.push(`${mRel}: ${p.name}: the description is not the one of its main SKILL.md; the next publication of ${p.name} (publish again) restores the rule`)
          continue
        }
        problems.push(`${mRel}: ${p.name}: the description is not the one of its main SKILL.md`)
      }
      for (const tool of plugins) {
        if (!seen.has(tool)) problems.push(`${mRel}: no entry for plugins/${tool}/`)
      }
    }
  }

  // A skill name is unique inside its plugin (provenance.json keys them);
  // across plugins it may repeat: a notice, not a problem.
  const notices = []
  const byName = new Map()
  for (const [tool, names] of skillNames) for (const name of names) byName.set(name, [...(byName.get(name) || []), tool])
  for (const [name, tools] of [...byName].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (tools.length > 1) notices.push(sameSkill(name, tools))
  }

  const refs = []
  const histories = checkHistory(hub, records, plugins, problems, refs)
  const tags = checkTags(hub, versions, refs, problems, warnings, mode, bundles)
  const lines = checkOwnership(hub, problems, bundles)
  const summary =
    `${records.size} cards (${counts.published} published, ${counts.derived} derived), ` +
    `${plugins.length} plugins (${[...bundles.keys()].filter((b) => plugins.includes(b)).length} bundles), ${digests} skill folders hashed, ${histories} files of versions, ${tags} tags, ${entries} marketplace entries, ${lines} lines of ${OWNERSHIP}, mode ${mode}`
  return { ok: problems.length === 0, problems, warnings, notices, summary }
}

// sameSkill is the notice of one skill name in several plugins: each is
// published and installed as <plugin>:<name> by the marketplace, but the
// skills CLI (npx skills add) installs only the first of two skills of one
// name. A known limitation, not an error.
export const sameSkill = (name, tools) =>
  `skill ${name} is in the plugins ${tools.join(', ')}; the marketplace keeps them apart (${tools.map((t) => `${t}:${name}`).join(', ')}), but the skills CLI installs only the first of two skills of one name`

// report prints the result of vet the way the command does and returns the
// exit code.
export function report({ problems, warnings, notices = [], summary }, write = (s) => process.stdout.write(s)) {
  for (const n of notices) write(`notice: ${n}\n`)
  for (const w of warnings) write(`warning: ${w}\n`)
  for (const p of problems) write(`FAIL ${p}\n`)
  if (problems.length) {
    write(`FAIL ${problems.length} problem(s); ${summary}\n`)
    return 1
  }
  write(`OK ${summary}\n`)
  return 0
}

export function main() {
  try {
    process.exit(report(vet(parseArgs(process.argv.slice(2)))))
  } catch (err) {
    process.stderr.write(`${err.message}\n`)
    process.exit(2)
  }
}
