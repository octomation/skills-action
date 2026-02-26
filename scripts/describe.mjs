#!/usr/bin/env node
// describe: the first fill of a skills hub (docs/content/describe.md). It runs once, at a terminal, in a checkout of the hub; it
// writes files and commits nothing: the result is an ordinary change of the
// hub, reviewed and committed by its owner. There is no schedule and no run
// from a workflow.
//
// For every plugins/<tool>/ with provenance.json:
//   - a published card of a contract before Hugs (with link or publisher):
//     skipped; a publication again of the tool by this version writes it;
//   - a record of a newer schema than this package knows: skipped (case 2);
//   - a card of contract 1, profile published: kept as it is. A
//     publication writes it, and only a publication changes it; a published
//     card behind the artifact is a refusal of vet, cleared by the next
//     publication;
//   - anything else (no record, a record of another form, a derived card):
//     a derived card wholly, on the tag of provenance.json (case 3), with
//     neighbors from the links files of the other showcases (--links
//     <file>, what `link --hub` of their actions gives). plugin.json and
//     marketplace.json are not written: the next publication brings them to
//     the rule.
// And the history: a file history/<tool>/<tag>.json for every version the
// showcase already had, by its tags <tool>--vX.Y.Z and the current
// provenance.json, with the facts of the publisher's tags; a fact that is
// not known is null. A history file that exists stays as it is.
//
//   octolab-skills describe <showcase checkout> [--tool <tool>]
//       [--links <file>]... [--out <dir>] [--offline <snapshots>]
//       [--repository owner/name]
//
// --repository: the showcase, owner/name, whose own link the neighbours
// leave out; the origin of the checkout by default. --out: write the files
// there, in the layout of the showcase, and leave the checkout as it is.
// The repository of a tool is the one its line of ownership.yml gives;
// without a line, the repository_id of its card; without a card, the one
// the files of its versions name; without either, the repository
// provenance.json names, read by its name from GitHub, with a warning that
// names the id it found. A tool described without a line gets one, so the
// fill passes vet; a line that gives another repository than a kept card
// skips the tool. describe reads no PUB_SKILLS: the
// gate admits publishers and holds no names. GitHub is read with GET only, with
// GITHUB_TOKEN (or `gh auth token`). The cards and the files of versions
// are checked with the contract (cue) before anything is written.

import { additions } from './project.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { CONTRACT, TYPE, vetValue } from '../schema/contract.mjs'
import { report, vet } from '../schema/vet.mjs'
import { buildCore } from './core.mjs'
import { ensureCue } from './cue.mjs'
import { client } from './github.mjs'
import { localHub } from './hub.mjs'
import { PLUGINS, PUBLISHER, compareVersions, isMain, parseFrontmatter, provenanceSkills } from './lib.mjs'
import { FILE as OWNERSHIP, parse as parseOwnership, recordProblem, serialize as serializeOwnership } from './ownership.mjs'
import { releaseOf } from './publish.mjs'
import { NeighborsError, assemble, formatRecord, historyOf, historyPath, neighborsOf, notesOf, skillMeta } from './record.mjs'
import { githubSource, readTree, snapshotIndex, snapshotSource } from './source.mjs'

class Skip extends Error {}

const skip = (reason) => {
  throw new Skip(reason)
}

const readJSON = (bytes) => (bytes ? JSON.parse(bytes.toString('utf8')) : null)

// ofContract tells whether a record is a card of the contract of this
// package: of its number and type, without the fields of the forms before
// it (link, publisher).
export const ofContract = (record) => record?.schema === CONTRACT && record.type === TYPE && !Object.hasOwn(record, 'link') && !Object.hasOwn(record, 'publisher')

// decide is what describe does with a previous record: previous (a
// published card of a contract before this one: a publication again writes
// it), skipped (case 2), kept (a published record: describe does not touch
// it), written or replaced-by-derived (case 3). accepts are the schemas of
// the contract the package reads; ofContract judges a published record.
export function decide(previous, { schema = CONTRACT, accepts = [CONTRACT], ofContract: isCard = () => true } = {}) {
  if (previous && previous.profile === 'published' && !isCard(previous)) return 'previous'
  if (previous && typeof previous.schema === 'number' && previous.schema > schema) return 'skipped'
  if (previous && accepts.includes(previous.schema) && previous.profile === 'published') return 'kept'
  return previous ? 'replaced-by-derived' : 'written'
}

// linksFor finds the links of a repository in the links files of the other
// showcases, { "<repository_id>": { repository, ...#…Ref } } each: by
// repository_id, else by repository without ASCII case. The field
// repository says whose the link is; the link itself goes without it.
export function linksFor(files, id, repository) {
  const out = []
  for (const file of files || []) {
    let link = id != null ? file[String(id)] : undefined
    if (!link && repository) link = Object.values(file).find((l) => typeof l?.repository === 'string' && l.repository.toLowerCase() === repository.toLowerCase())
    if (link && typeof link === 'object' && !Array.isArray(link)) {
      const { repository: _, ...ref } = link
      out.push(ref)
    }
  }
  return out
}

// git reads the hub checkout: its tags of a tool and files at a tag.
export function hubGit(root) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  return {
    // [{ tag: 'vX.Y.Z', ref: '<tool>--vX.Y.Z', date }]
    tags(tool) {
      let out = ''
      try {
        out = git('for-each-ref', '--format=%(refname:short) %(creatordate:iso-strict)', `refs/tags/${tool}--v*`)
      } catch {
        return []
      }
      return out
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [ref, date] = l.split(' ')
          return { ref, tag: ref.slice(tool.length + 2), date: new Date(date).toISOString().replace(/\.\d{3}Z$/, 'Z') }
        })
        .filter((t) => /^v\d+\.\d+\.\d+$/.test(t.tag))
    },
    show(ref, path) {
      try {
        return Buffer.from(git('show', `${ref}:${path}`))
      } catch {
        return null
      }
    },
  }
}

// rangeOf reads metadata.tool-version-range of a SKILL.md, or null.
const rangeOf = (bytes) => {
  if (!bytes) return null
  try {
    const r = parseFrontmatter(bytes.toString('utf8')).data?.metadata?.['tool-version-range']
    return typeof r === 'string' && r ? r : null
  } catch {
    return null
  }
}

// historyOfVersion is the derived history file of one version the hub had:
// the source and the skills from provenance.json at the hub tag, the range
// from the main SKILL.md there, the release facts from the publisher's tag.
async function historyOfVersion({ tool, version, record, source, git, publisher, warnings }) {
  const prov = readJSON(git.show(version.ref, `${PLUGINS}/${tool}/provenance.json`))
  if (!prov?.source?.commit || prov.source.tag !== version.tag) {
    warnings.push({ field: `history.${version.tag}`, class: 'warning', code: 'history', detail: `${version.ref} holds no provenance.json of ${version.tag}; no history file` })
    return null
  }
  const resolved = await source.resolveTag(version.tag)
  if (!resolved || resolved.commit !== prov.source.commit) {
    warnings.push({ field: `history.${version.tag}`, class: 'warning', code: 'history', detail: `the tag ${version.tag} of ${record.repository} is not the commit ${prov.source.commit} of provenance.json; no history file` })
    return null
  }
  const rel = await source.release(version.tag)
  const facts = releaseOnly(record.repository, version.tag, rel)
  const names = [...provenanceSkills(prov).keys()]
  const skills = [tool, ...names.filter((n) => n !== tool)]
  const range = rangeOf(git.show(version.ref, `${PLUGINS}/${tool}/skills/${tool}/SKILL.md`))
  const file = historyOf(
    {
      repository_id: record.repository_id,
      tag: version.tag,
      sha: resolved.commit,
      published_at: facts.published_at,
      slogan: facts.slogan,
      links: { release: facts.release },
      profile: 'derived',
      written_by: publisher,
      skills: skills.map((name) => ({ name })),
      tool_version_range: range,
    },
    { listedAt: version.date, ref: version.ref },
  )
  return file
}

// releaseOnly gives the release fields of the core for a tag through the
// core of the channel, so the slogan and the link follow the same rules.
function releaseOnly(repository, tag, rel) {
  const { core } = buildCore(
    { repo: { id: 1, full_name: repository, topics: [] }, release: releaseOf(tag, '0'.repeat(40), rel && !rel.draft && !rel.prerelease ? rel : null, true), readme: null, thumb: null },
    { channel: 'skills' },
  )
  return { published_at: core.published_at, slogan: core.slogan, release: core.links.release }
}

// describeTool returns { files: Map path → bytes|null, warnings, action } for
// one tool, or throws Skip.
const OWN = { ofContract }

async function describeTool(tool, { hub, sourceFor, links, git, publisher, log, showcase, vet, names }) {
  const prov = readJSON(await hub.read(`${PLUGINS}/${tool}/provenance.json`))
  if (!prov) skip('no provenance.json')
  if (prov.schema !== 1 || !prov.source?.tag || !prov.source?.commit) skip('provenance.json is not of schema 1')
  const rec = readJSON(await hub.read(`catalog/${tool}/index.json`))
  const action = decide(rec, OWN)
  if (action === 'previous') skip(`a published card of a contract before ${CONTRACT} (with link or publisher); publish ${tool} again with this version`)
  if (action === 'skipped') skip(`the record is of schema ${rec.schema}, newer than this package knows`)

  const warnings = []
  const files = new Map()
  let record = rec
  const line = names.get(tool)
  let owner = null
  if (action === 'kept') {
    const wrong = line ? recordProblem(names, tool, rec.repository_id) : null
    if (wrong) skip(`catalog/${tool}/index.json: ${wrong}`)
    if (!line) owner = { id: rec.repository_id, label: rec.repository }
    if (rec.tag !== prov.source.tag) warnings.push({ field: 'tag', class: 'warning', code: 'behind', detail: `the published record is of ${rec.tag}, the artifact of ${prov.source.tag}; the next publication brings it up` })
  } else {
    // Case 3: a derived record on the tag of the artifact.
    // The repository: the id of its line, else of the card, else of the
    // files of the versions, else the name of provenance.json.
    let id = line ? line.id : ofContract(rec) && Number.isSafeInteger(rec.repository_id) ? rec.repository_id : await historyId(hub, tool)
    const source = sourceFor(id ?? prov.source.repository)
    const repo = await source.repo()
    if (id === null) {
      id = repo.id
      warnings.push({ field: 'repository_id', class: 'warning', code: 'by-name', detail: `no card or file of a version gives the repository of ${tool}: ${id}, read by the name ${prov.source.repository} of provenance.json; make sure it is the publisher's (a name can move to another repository, an id does not)` })
    } else if (repo.full_name.toLowerCase() !== prov.source.repository.toLowerCase()) {
      warnings.push({ field: 'repository', class: 'warning', code: 'renamed', detail: `provenance.json names ${prov.source.repository}, the repository ${id} is ${repo.full_name}` })
    }
    if (!line) owner = { id, label: repo.full_name }
    const tag = prov.source.tag
    const resolved = await source.resolveTag(tag)
    if (!resolved) skip(`${repo.full_name}: tag ${tag} of provenance.json not found`)
    if (resolved.commit !== prov.source.commit) skip(`${repo.full_name}: tag ${tag} points at ${resolved.commit}, provenance.json at ${prov.source.commit}`)
    const rel = await source.release(tag)
    const readme = await source.file('README.md', resolved.commit)
    const thumbBytes = await source.file('docs/public/thumb.png', resolved.commit)
    const { core, diagnostics } = buildCore(
      { repo, release: releaseOf(tag, resolved.commit, rel && !rel.draft ? rel : null, resolved.annotated), readme, thumb: thumbBytes },
      { channel: 'skills' },
    )
    Object.assign(core.project, additions(core.project, repo.topics, await source.guide(resolved.commit)))
    warnings.push(...diagnostics)
    const names = [...provenanceSkills(prov).keys()]
    const ordered = [tool, ...names.filter((n) => n !== tool)]
    const skills = []
    let range = null
    for (const [i, name] of ordered.entries()) {
      const meta = skillMeta(readTree(join(hub.root, PLUGINS, tool, 'skills', name)), i)
      warnings.push(...meta.warnings)
      skills.push({ name, summary: meta.summary, platforms: meta.platforms })
      if (i === 0) range = meta.range
    }
    // The neighbours as the other showcases have them at the fill.
    let neighbors = []
    const found = linksFor(links, repo.id, repo.full_name)
    if (found.length) {
      try {
        const nb = neighborsOf(found, { showcase, vet })
        neighbors = nb.neighbors
        warnings.push(...nb.notes.map((detail) => ({ field: 'neighbors', class: 'warning', code: 'neighbors', detail })))
      } catch (err) {
        if (!(err instanceof NeighborsError)) throw err
        warnings.push({ field: 'neighbors', class: 'warning', code: 'neighbors', detail: `${err.message}; the card has no neighbours` })
      }
    }
    record = assemble({ profile: 'derived', writtenBy: publisher, tool, core, neighbors, skills, range, platforms: null, surface: null, guide: null, digest: prov.digest?.value })
    const wrong = vet('#SkillsRecord', record, 'index.json')
    if (wrong.length) skip(`its derived card does not pass #SkillsRecord of the contract:\n${wrong.join('\n')}`)
    files.set(`catalog/${tool}/index.json`, Buffer.from(formatRecord(record)))
    if (record.thumb) files.set(`catalog/${tool}/thumb.png`, thumbBytes)
    const { paths } = await hub.state()
    for (const p of paths) if (p.startsWith(`catalog/${tool}/`) && !files.has(p)) files.set(p, null)
    // plugin.json and the entry of marketplace.json stay as the last
    // publication left them: the next publication of the tool brings them to
    // the rule (docs/content/record.md), describe does not.
  }

  // The history of the versions the hub had.
  const source = sourceFor(record.repository_id)
  const versions = git.tags(tool)
  if (!versions.some((v) => v.tag === prov.source.tag)) versions.push({ ref: null, tag: prov.source.tag, date: null })
  versions.sort((a, b) => compareVersions(a.tag.slice(1), b.tag.slice(1)))
  let written = 0
  for (const version of versions) {
    const path = historyPath(tool, version.tag)
    if (await hub.read(path)) continue
    let file = null
    if (version.tag === record.tag) {
      // The current version: the record itself, the listing from its hub tag.
      file = historyOf(record, { listedAt: version.date, notes: notesOf(record), ref: version.ref })
    } else if (version.ref) {
      file = await historyOfVersion({ tool, version, record, source, git, publisher, warnings })
    }
    if (file) {
      const wrong = vet('#SkillsVersion', file, `${version.tag}.json`)
      if (wrong.length) {
        warnings.push({ field: `history.${version.tag}`, class: 'warning', code: 'history', detail: `${path} does not pass #SkillsVersion of the contract; not written:\n${wrong.join('\n')}` })
        continue
      }
      files.set(path, Buffer.from(formatRecord(file)))
      written++
    }
  }
  log(`${tool}: ${action} (${record.repository}@${record.tag}); history: ${written} new file(s) of ${versions.length} version(s)`)
  return { files, warnings, action, owner }
}

// historyId is the repository id the files of the versions of a tool name,
// or null when there is none; files that name different ids are a skip:
// a plugin name belongs to one repository, and vet refuses them.
async function historyId(hub, tool) {
  const { paths } = await hub.state()
  const ids = new Set()
  for (const p of paths.filter((x) => x.startsWith(`history/${tool}/`) && x.endsWith('.json'))) {
    let file = null
    try {
      file = readJSON(await hub.read(p))
    } catch {}
    if (Number.isSafeInteger(file?.repository_id)) ids.add(file.repository_id)
  }
  if (ids.size > 1) skip(`the files of the versions of ${tool} name ${ids.size} repositories; a plugin name belongs to one repository: fix history/${tool}/ first`)
  return ids.size ? [...ids][0] : null
}

// seedOwnership gives the lines the records of a hub without ownership.yml
// hold: the repository_id of each card and file of a version, labelled by
// the card's repository. A name whose records name two repositories stops
// describe: a maintainer decides whose it is. A name without a card that
// names its repository gets no line here; describing it claims one.
export async function seedOwnership(hub) {
  const { paths } = await hub.state()
  const ids = new Map()
  const labels = new Map()
  const fileOf = async (p) => {
    try {
      return readJSON(await hub.read(p))
    } catch {
      return null
    }
  }
  for (const p of paths.filter((x) => /^(catalog\/[^/]+\/index\.json|history\/[^/]+\/[^/]+\.json)$/.test(x)).sort()) {
    const [dir, name] = p.split('/')
    const v = await fileOf(p)
    if (!Number.isSafeInteger(v?.repository_id) || v.repository_id <= 0) continue
    if (!ids.has(name)) ids.set(name, new Set())
    ids.get(name).add(v.repository_id)
    if (dir === 'catalog' && typeof v.repository === 'string') labels.set(name, v.repository)
  }
  const names = new Map()
  for (const [name, set] of ids) {
    if (set.size > 1) throw new Error(`describe: ${OWNERSHIP} is missing, and the records of ${name} name the repositories ${[...set].join(', ')}: a maintainer writes the line of ${name}`)
    const one = new Map([[name, { id: [...set][0], label: labels.get(name) }]])
    // only lines of the grammar: a name or label it does not take stays out
    if (labels.has(name) && !parseOwnership(serializeOwnership(one)).error) names.set(name, one.get(name))
  }
  return names
}

// describe computes the changes for the hub at `root`; it does not write.
// Returns { changes: Map, described: [{tool, action}], skipped: [{tool,
// reason}], warnings: [{tool, field, class, code, detail}] }. links is a
// list of links files;
// repository is the showcase, whose own link is left out of the
// neighbours; cue gives the path of cue v0.18.0.
export async function describe({ root, tool = null, links = [], repository = null }, { sourceFor, git = hubGit(root), log = console.log, publisher = PUBLISHER, cue = () => ensureCue() } = {}) {
  const bin = await cue()
  const vet = (definition, value, name) => vetValue(bin, definition, value, name)
  const hub = localHub(root)
  const { paths } = await hub.state()
  const tools = [...new Set(paths.filter((p) => /^plugins\/[^/]+\/provenance\.json$/.test(p)).map((p) => p.split('/')[1]))].sort()
  const chosen = tool ? tools.filter((t) => t === tool) : tools
  if (tool && !chosen.length) throw new Error(`${tool}: no plugins/${tool}/provenance.json in the hub`)
  // ownership.yml: the lines there; a missing file is seeded from the
  // records first, then gets the lines of the tools described; a file that
  // does not parse stops describe.
  const held = await hub.read(OWNERSHIP)
  const parsed = held ? parseOwnership(held.toString('utf8')) : { names: await seedOwnership(hub) }
  if (parsed.error) throw new Error(`describe: ${parsed.error}`)
  const names = parsed.names
  const changes = new Map()
  const described = []
  const skipped = []
  const warnings = []
  let claimed = 0
  for (const t of chosen) {
    try {
      const out = await describeTool(t, { hub, sourceFor, links, git, publisher, log, showcase: repository, vet, names })
      if (out.owner) {
        names.set(t, out.owner)
        claimed++
        log(`${t}: ${OWNERSHIP} gets its line, repository ${out.owner.id} (${out.owner.label}); review it with the rest`)
      }
      for (const [p, b] of out.files) changes.set(p, b)
      warnings.push(...out.warnings.map((w) => ({ tool: t, ...w })))
      described.push({ tool: t, action: out.action })
    } catch (err) {
      const reason = err instanceof Skip ? err.message : `error: ${err.message}`
      log(`${t}: skipped: ${reason}`)
      skipped.push({ tool: t, reason })
    }
  }
  if (claimed || !held) changes.set(OWNERSHIP, Buffer.from(serializeOwnership(names)))
  // Only what differs from the checkout is a change.
  for (const [p, b] of [...changes]) {
    const cur = await hub.read(p)
    if ((b === null && cur === null) || (b !== null && cur !== null && b.equals(cur))) changes.delete(p)
  }
  return { changes, described, skipped, warnings }
}

// message is a commit message the owner may use for the change.
export const message = (described, changes, publisher = PUBLISHER) =>
  `chore(hub): describe ${described.length} tool(s)\n\n${described.map((d) => `- ${d.tool}: ${d.action}`).join('\n')}\n${changes.size} file(s) changed\n\nDescribed-by: ${publisher}`

// writeChanges writes the changes into dir (the checkout, or --out).
export function writeChanges(dir, changes) {
  for (const [p, b] of changes) {
    const file = join(dir, ...p.split('/'))
    if (b === null) rmSync(file, { force: true })
    else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, b)
    }
  }
}

// run describes, writes into the checkout and checks it with vet; with out,
// it writes there instead and the checkout is not checked (it did not
// change). Returns { ok, ...describe, checked }.
export async function run(opts, { sourceFor, git, log = console.log, write = (s) => process.stdout.write(s) } = {}) {
  const res = await describe(opts, { sourceFor, git, log })
  for (const w of res.warnings) log(`warning: ${w.tool}: ${w.field}: ${w.class}${w.detail ? `: ${w.detail}` : ` (${w.code})`}`)
  if (!res.changes.size) {
    log('describe: nothing to change')
    return { ok: true, ...res }
  }
  if (opts.out) {
    writeChanges(opts.out, res.changes)
    log(`describe: ${res.changes.size} file(s) written to ${opts.out}; the checkout is as it was`)
    return { ok: true, ...res }
  }
  writeChanges(opts.root, res.changes)
  const checked = vet({ hub: opts.root })
  report(checked, write)
  log(checked.ok ? `describe: ${res.changes.size} file(s) written; review and commit them:\n\n${message(res.described, res.changes)}` : 'describe: the check of the working copy failed; fix it before a commit')
  return { ok: checked.ok, ...res, checked }
}

// originOf reads owner/name from the remote origin of a checkout, a
// worktree too.
export function originOf(root) {
  try {
    const url = execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(url)?.[1] || null
  } catch {
    return null
  }
}

// parseArgs reads the options of the command line.
export function parseArgs(args) {
  const opts = { root: null, tool: null, links: [], out: null, offline: null, repository: null }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    const value = () => {
      if (i + 1 >= args.length) throw new Error(`describe: ${a} needs a value`)
      return args[++i]
    }
    if (a === '--tool') opts.tool = value()
    else if (a === '--repository') opts.repository = value()
    else if (a === '--out') opts.out = resolve(value())
    else if (a === '--offline') opts.offline = resolve(value())
    else if (a === '--links') {
      const file = JSON.parse(readFileSync(value(), 'utf8'))
      if (!file || typeof file !== 'object' || Array.isArray(file)) throw new Error(`describe: --links ${args[i]}: not a JSON object of repository ids and links`)
      opts.links.push(file)
    } else if (a.startsWith('--')) throw new Error(`describe: unknown option ${a}`)
    else if (opts.root === null) opts.root = resolve(a)
    else throw new Error(`describe: one hub checkout, not ${a}`)
  }
  opts.root ??= resolve('.')
  if (!existsSync(join(opts.root, PLUGINS))) throw new Error(`describe: ${opts.root} has no ${PLUGINS}/`)
  opts.repository ??= originOf(opts.root)
  if (!opts.repository) throw new Error('describe: the checkout has no origin on GitHub; name the showcase with --repository owner/name')
  return opts
}

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

export async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2))
    let sourceFor
    if (opts.offline) {
      const index = snapshotIndex(opts.offline)
      // A repository by its id, or by its owner/name.
      sourceFor = (ref) => snapshotSource(String(ref).includes('/') ? index.byName.get(String(ref).toLowerCase()) : index.byId.get(String(ref)))
    } else {
      const api = client(token())
      sourceFor = (id) => githubSource(api.rest, id, api.raw)
    }
    const res = await run(opts, { sourceFor })
    if (!res.ok) process.exit(1)
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
