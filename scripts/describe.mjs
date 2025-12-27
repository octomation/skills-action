#!/usr/bin/env node
// describe: the first fill of a skills hub (docs/content/describe.md). It runs once, at a terminal, in a checkout of the hub; it
// writes files and commits nothing: the result is an ordinary change of the
// hub, reviewed and committed by its owner. There is no schedule and no run
// from a workflow.
//
// For every plugins/<tool>/ with provenance.json:
//   - a card of schema 2, which skills-action v0.3.0 to v0.3.3 wrote:
//     skipped; `octolab-skills rewrite` brings it to schema 1 first;
//   - a record of a newer schema than this package knows: skipped (case 2);
//   - a card of profile published: kept as it is. A publication writes it,
//     and only a publication changes it; a published card behind the
//     artifact is a refusal of vet, cleared by the next publication;
//   - anything else (no record, a record of another form, a derived card):
//     a derived card wholly, on the tag of provenance.json
//     (case 3), with neighbors from the links files of the neighbour hubs
//     (--links <channel>=<file>). plugin.json and marketplace.json are
//     not written: the next publication brings them to the rule.
// And the history: a file history/<tool>/<tag>.json for every
// version the hub already had, by its tags <tool>--vX.Y.Z and the current
// provenance.json, with the facts of the publisher's tags; a fact that is not
// known is not written. A history file that exists stays as it is.
//
//   octolab-skills describe <hub checkout> [--tool <tool>] [--gate <file>]
//       [--links <channel>=<file>]... [--out <dir>] [--offline <snapshots>]
//       [--repository owner/name]
//
// --repository: the hub, for the card's link; the origin of the checkout by
// default. --gate: the value of PUB_SKILLS as a file (only a tool without a
// card needs its repository id from it); --out: write the files
// there, in the layout of the hub, and leave the checkout as it is. GitHub is
// read with GET only, with GITHUB_TOKEN (or `gh auth token`).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { requireRule } from '../schema/address.mjs'
import { report, vet } from '../schema/vet.mjs'
import { buildCore } from './core.mjs'
import { client } from './github.mjs'
import { localHub } from './hub.mjs'
import { PLUGINS, PUBLISHER, compareVersions, isMain, parseFrontmatter, provenanceSkills } from './lib.mjs'
import { parseGate, releaseOf } from './publish.mjs'
import { SCHEMA, SCHEMA_OF_V030, assemble, formatRecord, historyOf, historyPath, neighborsOf, notesOf, skillMeta } from './record.mjs'
import { originOf } from './rewrite.mjs'
import { githubSource, readTree, snapshotIndex, snapshotSource } from './source.mjs'

class Skip extends Error {}

const skip = (reason) => {
  throw new Skip(reason)
}

const readJSON = (bytes) => (bytes ? JSON.parse(bytes.toString('utf8')) : null)

// decide is what describe does with a previous record: skipped
// (case 2), kept (a published record: describe does not touch it), written
// or replaced-by-derived (case 3). accepts are the schemas of the new
// contract the package reads.
// old are the schemas of an earlier form of this package's card, which
// rewrite brings up first: 'rewrite'.
export function decide(previous, { schema = SCHEMA, accepts = [SCHEMA], old = [] } = {}) {
  if (previous && old.includes(previous.schema)) return 'rewrite'
  if (previous && typeof previous.schema === 'number' && previous.schema > schema) return 'skipped'
  if (previous && accepts.includes(previous.schema) && previous.profile === 'published') return 'kept'
  return previous ? 'replaced-by-derived' : 'written'
}

// linksFor finds the link of a repository in the links files of the
// neighbours: by repository_id, else by repository without ASCII case.
export function linksFor(files, id, repository) {
  const out = {}
  for (const [channel, file] of Object.entries(files || {})) {
    let link = id != null ? file[String(id)] : undefined
    if (!link && repository) link = Object.values(file).find((l) => typeof l?.repository === 'string' && l.repository.toLowerCase() === repository.toLowerCase())
    if (link) out[channel] = link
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
async function historyOfVersion({ tool, version, record, source, git, publisher, warnings, rule }) {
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
      publisher,
      skills: skills.map((name) => ({ name })),
      tool_version_range: range,
    },
    { listedAt: version.date, rule },
  )
  return file
}

// releaseOnly gives the release fields of core 2.1 for a tag through the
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
const OLD = { old: [SCHEMA_OF_V030] }

async function describeTool(tool, { hub, gate, sourceFor, links, git, publisher, log, rule }) {
  const prov = readJSON(await hub.read(`${PLUGINS}/${tool}/provenance.json`))
  if (!prov) skip('no provenance.json')
  if (prov.schema !== 1 || !prov.source?.tag || !prov.source?.commit) skip('provenance.json is not of schema 1')
  const rec = readJSON(await hub.read(`catalog/${tool}/index.json`))
  const action = decide(rec, OLD)
  if (action === 'rewrite') skip(`the card is of schema ${rec.schema}, which skills-action v0.3.0 to v0.3.3 wrote; rewrite the hub first: octolab-skills rewrite --root <hub checkout>`)
  if (action === 'skipped') skip(`the record is of schema ${rec.schema}, newer than this package knows`)

  const warnings = []
  const files = new Map()
  let record = rec
  if (action === 'kept') {
    if (rec.tag !== prov.source.tag) warnings.push({ field: 'tag', class: 'warning', code: 'behind', detail: `the published record is of ${rec.tag}, the artifact of ${prov.source.tag}; the next publication brings it up` })
  } else {
    // Case 3: a derived record on the tag of the artifact.
    let id = rec?.schema === SCHEMA && Number.isSafeInteger(rec.repository_id) ? rec.repository_id : null
    if (!id) {
      if (!Object.hasOwn(gate(), tool)) skip(`PUB_SKILLS has no entry for ${tool}`)
      id = gate()[tool]
    }
    const source = sourceFor(id)
    const repo = await source.repo()
    if (repo.full_name.toLowerCase() !== prov.source.repository.toLowerCase()) {
      warnings.push({ field: 'repository', class: 'warning', code: 'renamed', detail: `provenance.json names ${prov.source.repository}, the repository ${id} is ${repo.full_name}` })
    }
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
    record = assemble({ profile: 'derived', publisher, tool, core, skills, range, platforms: null, surface: null, guide: null, digest: prov.digest?.value, rule })
    // The neighbours as the neighbour hubs have them at the fill.
    const found = linksFor(links, record.repository_id, record.repository)
    if (Object.keys(found).length) {
      const nb = neighborsOf(found)
      if (nb.neighbors) record.neighbors = nb.neighbors
      warnings.push(...nb.warnings)
    }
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
      file = historyOf(record, { listedAt: version.date, notes: notesOf(record), rule })
    } else if (version.ref) {
      file = await historyOfVersion({ tool, version, record, source, git, publisher, warnings, rule })
    }
    if (file) {
      files.set(path, Buffer.from(formatRecord(file)))
      written++
    }
  }
  log(`${tool}: ${action} (${record.repository}@${record.tag}); history: ${written} new file(s) of ${versions.length} version(s)`)
  return { files, warnings, action }
}

// needsGate tells whether describing a tool needs its repository id from the
// gate: its record (if any) is not a card, and it is not skipped.
async function needsGate(hub, tool) {
  const prov = readJSON(await hub.read(`${PLUGINS}/${tool}/provenance.json`))
  const rec = readJSON(await hub.read(`catalog/${tool}/index.json`))
  if (!prov?.source?.tag || ['skipped', 'rewrite'].includes(decide(rec, OLD))) return false
  return !(rec?.schema === SCHEMA && Number.isSafeInteger(rec.repository_id))
}

// describe computes the changes for the hub at `root`; it does not write.
// Returns { changes: Map, described: [{tool, action}], skipped: [{tool,
// reason}], warnings: [{tool, field, class, code, detail}] }. gate is the
// value of PUB_SKILLS, read only when a chosen tool needs it (fail closed,
// docs/content/publish.md, "The gate"); links is { <channel>: <links file> }.
export async function describe({ root, tool = null, gate = null, links = {}, repository = 'octolab/skills' }, { sourceFor, git = hubGit(root), log = console.log, publisher = PUBLISHER } = {}) {
  // The card carries its link: a hub without a known site gets no card.
  const rule = requireRule(repository, 'the hub')
  const hub = localHub(root)
  const { paths } = await hub.state()
  const tools = [...new Set(paths.filter((p) => /^plugins\/[^/]+\/provenance\.json$/.test(p)).map((p) => p.split('/')[1]))].sort()
  const chosen = tool ? tools.filter((t) => t === tool) : tools
  if (tool && !chosen.length) throw new Error(`${tool}: no plugins/${tool}/provenance.json in the hub`)
  let parsed = null
  const need = []
  for (const t of chosen) if (await needsGate(hub, t)) need.push(t)
  if (need.length) {
    if (gate === null || gate === '') throw new Error(`gate: empty, but ${need.join(', ')} need their repository ids from PUB_SKILLS (--gate <file>); nothing is written`)
    parsed = typeof gate === 'string' ? parseGate(gate, 'gate') : gate
  }
  const gateOf = () => parsed
  const changes = new Map()
  const described = []
  const skipped = []
  const warnings = []
  for (const t of chosen) {
    try {
      const out = await describeTool(t, { hub, gate: gateOf, sourceFor, links, git, publisher, log, rule })
      for (const [p, b] of out.files) changes.set(p, b)
      warnings.push(...out.warnings.map((w) => ({ tool: t, ...w })))
      described.push({ tool: t, action: out.action })
    } catch (err) {
      const reason = err instanceof Skip ? err.message : `error: ${err.message}`
      log(`${t}: skipped: ${reason}`)
      skipped.push({ tool: t, reason })
    }
  }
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
  const checked = vet({ hub: opts.root, mode: 'transition' })
  report(checked, write)
  log(checked.ok ? `describe: ${res.changes.size} file(s) written; review and commit them:\n\n${message(res.described, res.changes)}` : 'describe: the check of the working copy failed; fix it before a commit')
  return { ok: checked.ok, ...res, checked }
}

// parseArgs reads the options of the command line.
export function parseArgs(args) {
  const opts = { root: null, tool: null, gate: null, links: {}, out: null, offline: null, repository: null }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    const value = () => {
      if (i + 1 >= args.length) throw new Error(`describe: ${a} needs a value`)
      return args[++i]
    }
    if (a === '--tool') opts.tool = value()
    else if (a === '--repository') opts.repository = value()
    else if (a === '--gate') opts.gate = readFileSync(value(), 'utf8').trim()
    else if (a === '--out') opts.out = resolve(value())
    else if (a === '--offline') opts.offline = resolve(value())
    else if (a === '--links') {
      const v = value()
      const m = /^(brew|install|vanity|changelog)=(.+)$/.exec(v)
      if (!m) throw new Error(`describe: --links takes <channel>=<file>, channel brew, install, vanity or changelog; not ${v}`)
      opts.links[m[1]] = JSON.parse(readFileSync(m[2], 'utf8'))
    } else if (a.startsWith('--')) throw new Error(`describe: unknown option ${a}`)
    else if (opts.root === null) opts.root = resolve(a)
    else throw new Error(`describe: one hub checkout, not ${a}`)
  }
  opts.root ??= resolve('.')
  if (!existsSync(join(opts.root, PLUGINS))) throw new Error(`describe: ${opts.root} has no ${PLUGINS}/`)
  opts.repository ??= originOf(opts.root)
  if (!opts.repository) throw new Error('describe: the checkout has no origin on GitHub; name the hub with --repository owner/name')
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

async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2))
    let sourceFor
    if (opts.offline) {
      const index = snapshotIndex(opts.offline)
      sourceFor = (id) => snapshotSource(index.byId.get(String(id)))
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
