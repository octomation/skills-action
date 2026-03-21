#!/usr/bin/env node
// publish: one released tag of a tool into a skills showcase
// (docs/content/docs/index.md). It writes the card and the file of the version
// by the contract of Hugs (schema/hugs/), checked with cue before anything
// is written, and the plugin, the marketplace entry and the tag of the
// showcase. It refuses on the showcase (hugs.json: its type and the contract
// it accepts), the input links, identity, the gate (it admits the
// repository by its id), the holder of the plugin name in ownership.yml of
// the showcase, the signature and the artifact; an error of form in the core or a bad input of the channel
// writes the field as null (surface: its defaults) with a warning.
//
// The action runs it from the tool's release workflow. Environment:
//   TOOL, SKILLS, PLATFORMS, EMBEDDED, BINARY, BINARY_AGENTS, MCP, GUIDE   inputs of the channel
//   SOURCE_TAG                  the released tag (input tag); empty: the newest stable release
//   LINKS                       the links of the other channels, a JSON array (input links)
//   DRY_RUN                     true: everything but the writes to the hub
//   CALLER_REPOSITORY_ID        the id of the repository running the workflow
//   CATALOG_REPOSITORY          the showcase, owner/name
//   CATALOG_TOKEN               contents write on the showcase and variables read
//   SOURCE_TOKEN                reads the tool repository (github.token)
//   GITHUB_OUTPUT               step outputs
//
// The output decision: publish (a new version, or the record changed on a
// publication again), unchanged (a publication again that changed nothing),
// history (a tag older than the hub's version: its history file only), skip
// (a tag this channel does not publish: a pre-release or a draft).
//
// publish() takes a source and a hub (scripts/source.mjs, scripts/hub.mjs),
// so the tests run it without network (tests/e2e.test.mjs).

import { appendFileSync } from 'node:fs'
import { CLAUDE, NATIVE, checkRelease } from '../schema/manifests.mjs'

import { CueRunError, showcaseProblem, vetValue } from './contract.mjs'
import { warning } from './attention.mjs'
import { buildCore } from './core.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { client } from './github.mjs'
import { HubStale, githubHub } from './hub.mjs'
import {
  MARKETPLACE,
  PLUGINS,
  PUBLISHER,
  catalogTag,
  checkSkill,
  compareVersions,
  digestFiles,
  formatJSON,
  isMain,
  parseVersion,
  provenanceRecord,
  recordedSkills,
} from './lib.mjs'
import { FILE as OWNERSHIP, ownershipFor } from './ownership.mjs'
import { NeighborsError, assemble, channelEnv, formatRecord, historyOf, historyPath, marketplaceWith, neighborsOf, notesOf, parseInputs, pluginJSON, skillMeta } from './record.mjs'
import { githubSource } from './source.mjs'

const ATTEMPTS = 5
export const GATE = 'PUB_SKILLS'

export class PublishError extends Error {}

function fail(message) {
  throw new PublishError(message)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The gate PUB_SKILLS admits publishers, nothing else: a JSON object of
// repository ids (decimal, as strings) to "owner/repo". A repository whose
// id is a key may publish whatever it publishes; the value is for people
// reading the variable and decides nothing (a repository is renamed or
// moved, its id stays). No name is in the gate: that a plugin name belongs
// to one repository is a rule of the showcase, its ownership.yml
// (scripts/ownership.mjs, and vet).
const GATE_FORM = '{"<repository id>": "owner/repo"}'
const GATE_KEY = /^[1-9][0-9]*$/
const GATE_VALUE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

// parseGate reads the value of the gate. Anything else than its form is a
// refusal: the gate fails closed. The messages are fixed: no key or value
// of the gate reaches a log.
export function parseGate(raw, name = GATE) {
  if (raw === null || raw === undefined || raw === '') fail(`${name}: the hub has no such variable`)
  let gate
  try {
    gate = JSON.parse(raw)
  } catch {
    fail(`${name}: not JSON`)
  }
  if (!gate || typeof gate !== 'object' || Array.isArray(gate)) fail(`${name}: not a JSON object`)
  for (const [k, v] of Object.entries(gate)) {
    if (!GATE_KEY.test(k) || !Number.isSafeInteger(Number(k))) fail(`${name}: a key is not a repository id; the gate is ${GATE_FORM}`)
    if (typeof v !== 'string' || !GATE_VALUE.test(v)) fail(`${name}: a value is not an owner/repo string; the gate is ${GATE_FORM}`)
  }
  return gate
}

// admits tells whether the gate admits the repository { id, full_name }:
// its id is a key. That is the whole check. renamed tells that the value of
// the key is not the current owner/repo of the repository: the value is for
// people and decides nothing, so it only asks for an update.
export function admits(gate, repo) {
  const key = String(repo.id)
  if (!Object.hasOwn(gate, key)) return { admitted: false, renamed: false }
  return { admitted: true, renamed: gate[key].toLowerCase() !== String(repo.full_name).toLowerCase() }
}

// remote tells whether a hub is a repository of GitHub, owner/name: only
// then do the messages carry the commands of its owner.
const remote = (hub) => typeof hub === 'string' && hub.includes('/') && !hub.startsWith('local:')

// renamedNotice is the message of an admitted repository whose value in the
// gate is not its current owner/repo; it names no value of the gate.
export function renamedNotice(hub, repo, name = GATE) {
  return `${name}: the value of the key of ${repo.full_name} is not its owner/repo (renamed or moved?); the id admits it and the value decides nothing${remote(hub) ? `; an owner may update it: ${admission(hub, repo.full_name)}` : ''}`
}

// renamedWarning is the annotation of renamedNotice: a warning of the gate
// with the command that updates the value, when the hub has one.
export function renamedWarning(hub, repo) {
  return warning(renamedNotice(hub, repo), { title: GATE, command: remote(hub) ? admission(hub, repo.full_name) : undefined })
}

// gateRefusal is the refusal of a repository the gate does not admit, or of
// a hub that cannot read the gate (raw empty), with the command of an owner
// of the hub's organization.
export function gateRefusal(hub, repo, raw) {
  if (raw === null || raw === undefined || raw === '') {
    const how = remote(hub) ? `; an owner of the organization of ${hub} shares it with the showcase: ${sharing(hub)}; or, when the organization has none, creates it with the admission of ${repo.full_name}: ${admission(hub, repo.full_name)}` : ''
    return `${GATE}: the hub has no such variable${how}`
  }
  const how = remote(hub) ? `; an owner of the organization of ${hub} runs: ${admission(hub, repo.full_name)}` : ''
  return `${GATE}: ${repo.full_name} (${repo.id}) is not admitted to publish${how}`
}

// FORM is the jq test of the form of the gate: an object whose keys are all
// repository ids and whose values are all strings. The commands write
// nothing to a variable of another form, so a gate of both forms is never
// made.
const FORM = 'type == "object" and all(to_entries[]; (.key | test("^[1-9][0-9]*$")) and (.value | type == "string"))'
const NOT_FORM = 'error("PUB_SKILLS is not in the form {\\"<repository id>\\": \\"owner/repo\\"}")'

// admission is the command an owner of the hub's organization runs to admit
// a repository; publish puts it into its refusal, and connect.mjs of the
// skill prints the same text. It reads the variable, adds the pair
// {(id): "owner/repo"} and writes it back with PATCH, which keeps the
// repositories it is shared with; when the organization has no such
// variable (404) it creates it, shared with the hub alone. Then it reads the
// value back. Every step fails closed, and the value stays in shell
// variables: never printed or saved.
export function admission(hub, repository) {
  const [org, name] = hub.split('/')
  const api = `orgs/${org}/actions/variables/${GATE}`
  return (
    `id=$(gh api repos/${repository} -q .id) && ` +
    `if cur=$(gh variable get ${GATE} --org ${org} 2>/dev/null); then ` +
    `v=$(printf '%s' "$cur" | jq -ce --arg id "$id" --arg r ${repository} 'if ${FORM} then . + {($id): $r} else ${NOT_FORM} end') && ` +
    `gh api -X PATCH ${api} -f value="$v" >/dev/null; ` +
    `else gh api ${api} 2>&1 >/dev/null | grep -q 'HTTP 404' && ` +
    `v=$(jq -nc --arg id "$id" --arg r ${repository} '{($id): $r}') && ` +
    `gh variable set ${GATE} --org ${org} --visibility selected --repos ${name} --body "$v"; fi && ` +
    `gh variable get ${GATE} --org ${org} | jq -e --arg id "$id" '.[$id] != null' >/dev/null`
  )
}

// sharing is the command that shares the organization's variable with the
// hub, when the organization has one the hub cannot read.
export function sharing(hub) {
  const org = hub.split('/')[0]
  return `gh api -X PUT orgs/${org}/actions/variables/${GATE}/repositories/$(gh api repos/${hub} -q .id)`
}

// releaseOf is the release in the form core.mjs reads: the API's answer and
// the commit of the tag.
export function releaseOf(tag, commit, release, annotated) {
  return {
    tag_name: tag,
    name: release ? release.name : null,
    published_at: release ? release.published_at : null,
    prerelease: release ? release.prerelease : null,
    sha: commit,
    tag_object: annotated ? 'annotated' : 'lightweight',
  }
}

// verifyPublication checks that a hub ref really publishes this release: its
// provenance names the same source and the same skills with the same
// digests, and the files of every skill hash to them. Returns a problem or
// null.
async function verifyPublication(hub, ref, release) {
  const { tool, version, repository, tag, commit, skills } = release
  const raw = await hub.read(`${PLUGINS}/${tool}/provenance.json`, ref)
  const record = raw && JSON.parse(raw.toString('utf8'))
  if (!record) return `${ref} has no provenance for ${tool}`
  const s = record.source
  if (!s || typeof s.repository !== 'string') return `${ref} has a provenance.json of ${tool} without its source`
  // A renamed repository (a rename reaches the hub by a publication
  // again) keeps its id: the record at the ref names it, and the gate has
  // admitted that id before this check.
  let sameRepository = s.repository.toLowerCase() === repository.toLowerCase()
  // The record at the ref, or on main for an old hub tag whose record is of
  // another form or missing: main's record is the hub's word on it.
  if (!sameRepository && Number.isSafeInteger(release.repositoryId)) {
    for (const at of [ref, undefined]) {
      const held = await hub.read(`catalog/${tool}/index.json`, at)
      let id = null
      try {
        id = held ? JSON.parse(held.toString('utf8')).repository_id : null
      } catch {}
      if (id === release.repositoryId) {
        sameRepository = true
        break
      }
    }
  }
  if (record.version !== version || !sameRepository || s.tag !== tag || s.commit !== commit) {
    return `${ref} publishes ${s.repository}@${s.tag} (${s.commit}), not ${repository}@${tag} (${commit})`
  }
  let recorded
  try {
    recorded = new Map(recordedSkills(record, tool))
  } catch (err) {
    return err.message
  }
  const names = (list) => [...list].join(', ')
  if (names(recorded.keys()) !== names(skills.map((k) => k.name))) {
    return `${ref} publishes the skills [${names(recorded.keys())}], not [${names(skills.map((k) => k.name))}]`
  }
  const base = `${PLUGINS}/${tool}`
  const files = await hub.dir(base, ref)
  const problems = []
  checkRelease(files, base, record, () => skills[0].meta.description, problems)
  if (problems.length) return `${ref}: ${problems.join('; ')}`
  const payloads = new Map(skills.map(({ name }) => [name, new Map()]))
  for (const [path, bytes] of files) {
    if (!path.startsWith('skills/')) continue
    const [, name, ...parts] = path.split('/')
    if (!payloads.has(name) || !parts.length) return `${ref}: unexpected ${base}/${path}`
    payloads.get(name).set(parts.join('/'), bytes)
  }
  for (const { name, digest } of skills) {
    if (recorded.get(name).digest !== digest) return `${ref} records ${name} as ${recorded.get(name).digest}, not ${digest}`
    const held = digestFiles(payloads.get(name))
    if (held !== digest) return `the files of ${name} at ${ref} hash to ${held}, not ${digest}`
  }
  return null
}

async function requireVerified(hub, oid, wait) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (await hub.verified(oid)) return
    await wait(2000 * (attempt + 1))
  }
  fail(`${oid} is not a verified commit; refusing to tag it`)
}

async function createTag(hub, ctag, oid, release) {
  if (await hub.createTag(ctag, oid)) return oid
  const existing = await hub.tag(ctag)
  if (existing === oid) return oid
  const problem = await verifyPublication(hub, ctag, release)
  if (problem) fail(`${ctag} was created concurrently with different content: ${problem}`)
  return existing
}

// escape writes a message as one workflow command line.
export const escape = (m) => String(m).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')

// SKIP is the result of a tag this channel does not publish: the step stays
// green and the hub as it was.
const SKIP = Object.freeze({ decision: 'skip', changed: false, 'catalog-tag': '', 'catalog-commit': '', record: '', warnings: '[]', 'payload-digest': '', 'skills-digests': '' })

// contractOf gives the check of a value by a definition of the contract
// with the cue of cue: a function that returns the path of the binary.
const contractOf = (cue) => {
  let bin = null
  return async () => {
    bin ??= await cue()
    return (definition, value, name) => {
      try {
        return vetValue(bin, definition, value, name)
      } catch (err) {
        if (err instanceof CueRunError) fail(err.message)
        throw err
      }
    }
  }
}

// publish runs one publication. inputs: { tool, skills, platforms,
// embedded, binary, binaryAgents, mcp, guide, tag, sha, links, catalog, callerId, dryRun };
// source reads the tool repository, hub the showcase; cue gives the path of
// cue v0.18.0 (ensureCue by default). With dryRun it reads all and checks
// all, prints what it would commit and tag, and writes nothing.
export async function publish(inputs, { source, hub, log = console.log, wait = sleep, publisher = PUBLISHER, now = () => new Date(), cue = () => ensureCue() } = {}) {
  const { tool } = inputs
  const dryRun = inputs.dryRun === true || inputs.dryRun === 'true'
  let { tag } = inputs
  if (!tool) fail('tool is required')
  // The gate of the showcase before anything else: hugs.json says its type
  // and the highest contract it accepts.
  const showcase = inputs.catalog || hub.repository
  const refused = showcaseProblem(await hub.read('hugs.json'), showcase)
  if (refused) fail(refused)
  const contract = contractOf(cue)
  if (!tag) {
    // A publication again by hand without a tag: the newest stable release.
    tag = await latestTag(source)
    if (!tag) fail('tag is empty and the repository has no stable vX.Y.Z release')
    log(`tag: ${tag}, the newest stable release`)
  }
  const version = tag.replace(/^v/, '')
  const parsed = parseVersion(version)
  if (!tag.startsWith('v') || !parsed) fail(`${tag}: release tags look like vX.Y.Z`)
  // A pre-release tag goes through the job hub too: the skills
  // channel does not publish it, and that is a skip, not a refusal.
  if (parsed.pre.length) {
    log(`::notice::skip: ${tag} is a pre-release; the skills hub publishes stable releases only, nothing changes`)
    return { ...SKIP }
  }

  const ch = parseInputs(tool, inputs)
  if (ch.errors.length) fail(ch.errors.join('; '))
  const names = ch.names
  // The links of the other channels, by the contract: the own one dropped.
  let nb
  try {
    nb = neighborsOf(inputs.links, { showcase, vet: await contract() })
  } catch (err) {
    if (err instanceof NeighborsError) fail(err.message)
    throw err
  }
  for (const n of nb.notes) log(`::notice::${escape(n)}`)

  // Identity and the gate.
  const repo = await source.repo()
  if (inputs.callerId && String(repo.id) !== String(inputs.callerId)) {
    fail(`the workflow runs in repository ${inputs.callerId}, but the source is ${repo.full_name} (${repo.id})`)
  }
  // The gate admits the repository by its id, whatever it publishes.
  const raw = await hub.variable(GATE)
  if (raw === null || raw === undefined || raw === '') fail(`${gateRefusal(hub.repository, repo, raw)}; then rerun the failed job`)
  const { admitted, renamed } = admits(parseGate(raw), repo)
  if (!admitted) fail(`${gateRefusal(hub.repository, repo, raw)}; then rerun the failed job`)
  if (renamed) log(renamedWarning(hub.repository, repo))
  // The plugin name belongs to one repository, by ownership.yml of the
  // showcase (the rule vet runs there): before anything is read of the
  // release, and again on the main each attempt writes on.
  const early = await ownershipFor(hub, tool, repo, (await hub.state()).paths)
  if (early.problem) fail(early.problem)

  // The signature and the release.
  const resolved = await source.resolveTag(tag)
  if (!resolved) fail(`${repo.full_name}: tag ${tag} not found`)
  if (!resolved.annotated) fail(`${tag}: lightweight tag; release tags must be annotated and signed`)
  if (!resolved.verified) fail(`${tag}: tag signature is not verified (${resolved.reason}); release tags must be signed`)
  const commit = resolved.commit
  if (inputs.sha && inputs.sha !== commit) fail(`${tag} points at ${commit}, but the workflow released ${inputs.sha}`)
  const rel = await source.release(tag)
  if (!rel) fail(`${repo.full_name}: no GitHub release for ${tag}; a skills hub publishes the files of a release`)
  if (rel.draft || rel.prerelease) {
    log(`::notice::skip: the release ${tag} is ${rel.draft ? 'a draft' : 'marked a pre-release'}; the skills hub publishes stable releases only, nothing changes`)
    return { ...SKIP }
  }

  // The artifact: every skill at the commit, checked by the skill contract.
  const skills = []
  for (const name of names) {
    const path = `skills/${name}`
    const files = await source.dir(path, commit)
    if (!files.size) fail(`${repo.full_name}@${tag}: no files under ${path}`)
    const { errors, frontmatter } = checkSkill(tool, files, name)
    if (errors.length) fail(`${repo.full_name}@${tag}/${path}: ${errors.join('; ')}`)
    if (frontmatter.metadata.version !== version) fail(`${path}/SKILL.md metadata.version ${frontmatter.metadata.version} does not match ${tag}`)
    const digest = digestFiles(files)
    log(`${tool} ${tag}: ${path}: ${files.size} file(s), ${digest}`)
    skills.push({ name, path, files, digest, meta: skillMeta(files, skills.length) })
  }

  // The record.
  const readme = await source.file('README.md', commit)
  const thumbBytes = await source.file('docs/public/thumb.png', commit)
  const { core, diagnostics } = buildCore(
    { repo, release: releaseOf(tag, commit, rel, resolved.annotated), readme, thumb: thumbBytes, guideFile: await source.guide(commit) },
  )
  const warnings = [...diagnostics, ...ch.warnings, ...skills.flatMap((s) => s.meta.warnings)]
  const record = assemble({
    profile: 'published',
    writtenBy: publisher,
    tool,
    core,
    neighbors: nb.neighbors,
    skills: skills.map((s) => ({ name: s.name, summary: s.meta.summary, platforms: s.meta.platforms })),
    range: skills[0].meta.range,
    platforms: ch.platforms,
    surface: ch.surface,
    guide: ch.guide,
    digest: skills[0].digest,
  })
  const vet = await contract()
  const wrong = vet('#SkillsRecord', record, 'index.json')
  if (wrong.length) fail(`the card of ${tool} ${tag} does not pass #SkillsRecord of the contract; nothing is written:\n${wrong.join('\n')}`)
  for (const w of warnings) log(warning(`${w.field}: ${w.class}${w.detail ? `: ${w.detail}` : ` (${w.code})`}`))

  const ctag = catalogTag(tool, version)
  const base = { tool, version, repository: repo.full_name, tag, commit }
  const release = { ...base, skills, repositoryId: repo.id }
  const notes = notesOf(record)
  const outputs = {
    'catalog-tag': ctag,
    record: JSON.stringify(record),
    warnings: JSON.stringify(warnings.map(({ field, class: cls, code, detail }) => ({ field, class: cls, code, ...(detail ? { detail } : {}) }))),
    'payload-digest': skills[0].digest,
    'skills-digests': JSON.stringify(Object.fromEntries(skills.map((k) => [k.name, k.digest]))),
  }
  const hpath = historyPath(tool, tag)

  // historyFor is the history file of this version after this publication:
  // a new file, or the held one with the fields that are read again;
  // listed_at stays, and another commit of the same tag is a refusal.
  const historyFor = async (listedAt) => {
    const held = readJSONBytes(await hub.read(hpath))
    if (held && held.sha !== commit) fail(`${hpath} records ${tag} at ${held.sha}, not ${commit}; a version keeps its commit`)
    if (held && held.repository_id !== record.repository_id) fail(`${hpath} belongs to repository ${held.repository_id}, not ${record.repository_id}`)
    const listed = held ? held.listed_at ?? null : listedAt
    const file = historyOf(record, { listedAt: listed, notes, ref: ctag })
    const wrong = vet('#SkillsVersion', file, `${tag}.json`)
    if (wrong.length) fail(`${hpath} does not pass #SkillsVersion of the contract; nothing is written:\n${wrong.join('\n')}`)
    return Buffer.from(formatRecord(file))
  }
  const sameBytes = (a, b) => (a === null && b === null) || (a !== null && b !== null && a.equals(b))
  // DRY is the commit a dry run would make: it names none.
  const DRY = 'dry-run'
  // plan prints what a dry run would commit: the message and the files.
  const plan = (message, changes) => {
    log(`dry run: would commit to ${hub.repository || 'the hub'}:\n${message.replace(/^/gm, '  | ')}`)
    for (const [p, b] of changes) log(`  ${b === null ? 'delete' : 'write'} ${p}`)
  }
  // commitIfChanged writes only what differs from main; none — no commit.
  const commitIfChanged = async (message, changes, state) => {
    for (const [p, b] of [...changes]) if (sameBytes(b, await hub.read(p))) changes.delete(p)
    if (!changes.size) return null
    if (dryRun) {
      plan(message, changes)
      return DRY
    }
    const created = await hub.commit(message, changes, state.oid)
    await requireVerified(hub, created.oid, wait)
    return created.oid
  }
  // committed is the output catalog-commit: the commit this run made, or
  // empty when it made none (nothing changed, or a dry run).
  const committed = (oid) => (oid && oid !== DRY ? oid : '')
  // The files of the record a publication of the current version rewrites:
  // the record and its picture, both manifests and the tool's entry of
  // marketplace.json after the rule, the history file. The artifact stays.
  const recordFiles = async (market, state, listedAt) => {
    const changes = new Map()
    const root = `${PLUGINS}/${tool}`
    const description = skills[0].meta.description
    const manifest = Buffer.from(formatJSON(pluginJSON({ tool, version, description, record, topics: repo.topics })))
    changes.set(`${root}/${NATIVE}`, manifest)
    changes.set(`${root}/${CLAUDE}`, manifest)
    changes.set(MARKETPLACE, Buffer.from(formatJSON(marketplaceWith(market, tool, description))))
    changes.set(`catalog/${tool}/index.json`, Buffer.from(formatRecord(record)))
    if (record.thumb) changes.set(`catalog/${tool}/thumb.png`, thumbBytes)
    for (const p of state.paths) if (p.startsWith(`catalog/${tool}/`) && !changes.has(p)) changes.set(p, null)
    changes.set(hpath, await historyFor(listedAt))
    return changes
  }
  const readMarket = async () => {
    const raw = await hub.read(MARKETPLACE)
    if (!raw) fail(`${MARKETPLACE}: missing in the hub; its header is the catalog's`)
    return JSON.parse(raw.toString('utf8'))
  }
  const sourceLine = `Source: ${repo.full_name}@${commit} (${tag})`
  const retry = (err, attempt) => {
    if (!(err instanceof HubStale) || attempt >= ATTEMPTS) throw err
    log(`main moved while publishing (attempt ${attempt}); retrying`)
  }

  for (let attempt = 1; ; attempt++) {
    const state = await hub.state()
    // ownership.yml at this head: a claim or a label written again goes in
    // the same commit as the record.
    const owner = await ownershipFor(hub, tool, repo, state.paths)
    if (owner.problem) fail(owner.problem)
    const claim = (changes) => {
      if (owner.change) changes.set(OWNERSHIP, owner.change)
      return changes
    }
    const told = (oid) => {
      if (oid && owner.change && owner.notice) log(`::notice::${escape(dryRun ? `dry run: ${owner.notice}` : owner.notice)}`)
    }
    const current = await hub.read(`${PLUGINS}/${tool}/provenance.json`)
    const prov = current && JSON.parse(current.toString('utf8'))
    if (prov && !parseVersion(prov.version || '')) fail(`${PLUGINS}/${tool}/provenance.json on main has an invalid version`)
    const order = prov ? compareVersions(version, prov.version) : 1
    // A published release is frozen: its hub tag either holds the same
    // artifact or the run fails.
    const tagged = await hub.tag(ctag)
    if (tagged) {
      const problem = await verifyPublication(hub, ctag, release)
      if (problem) fail(`${ctag} already exists with different content (${problem}); a published release is frozen, ship a new version`)
    }

    try {
      if (order < 0) {
        // An older tag: its history file only; the record, the
        // artifact and the hub tags stay. Its artifact is the hub tag of
        // that version: without it the hub cannot serve the version, and
        // the channel refuses.
        if (!tagged) fail(`${tool} ${version} is older than ${prov.version} on main and the hub has no ${ctag}: the hub holds no artifact of that version; a history file needs one`)
        const changes = claim(new Map([[hpath, await historyFor(tagged ? null : utcNow(now))]]))
        const oid = await commitIfChanged(`chore(${tool}): history ${tag}\n\n${sourceLine}\nPublished-by: ${publisher}`, changes, state)
        told(oid)
        log(oid ? `${oid === DRY ? 'would write' : 'wrote'} ${hpath}; ${tool} ${prov.version} stays the current version` : `${hpath} is up to date`)
        return { decision: 'history', changed: Boolean(committed(oid)), ...outputs, 'catalog-commit': committed(oid) }
      }
      if (order === 0) {
        // The version on main: the same artifact, the record again.
        const problem = await verifyPublication(hub, state.oid, release)
        if (problem) fail(`${tool} ${version} is on main with different content: ${problem}; a published release is frozen, ship a new version`)
        if (!tagged) {
          const oid = (await hub.lastCommit(`${PLUGINS}/${tool}/provenance.json`, state.oid)) || state.oid
          if (dryRun) log(`dry run: ${tool} ${version} is on main without ${ctag}; would tag ${oid}`)
          else {
            log(`${tool} ${version} is on main without ${ctag}; tagging ${oid}`)
            await requireVerified(hub, oid, wait)
            await createTag(hub, ctag, oid, release)
          }
        }
        const changes = claim(await recordFiles(await readMarket(), state, tagged ? null : utcNow(now)))
        const oid = await commitIfChanged(`chore(${tool}): publish ${tag} again\n\n${sourceLine}\nPublished-by: ${publisher}`, changes, state)
        told(oid)
        log(oid ? `${tool} ${tag}: the record is ${oid === DRY ? 'to be written again' : `written again (${oid})`}; the artifact and ${ctag} stay` : `${ctag} is already published; the record is up to date`)
        return { decision: oid ? 'publish' : 'unchanged', changed: Boolean(committed(oid)), ...outputs, 'catalog-commit': committed(oid) }
      }
      // A new version.
      if (tagged) fail(`${ctag} exists, but main holds ${tool} ${prov ? prov.version : 'nothing'}; the hub is not consistent`)
      const changes = claim(await recordFiles(await readMarket(), state, utcNow(now)))
      const root = `${PLUGINS}/${tool}`
      for (const s of skills) for (const [rel2, bytes] of s.files) changes.set(`${root}/skills/${s.name}/${rel2}`, bytes)
      changes.set(
        `${root}/provenance.json`,
        Buffer.from(formatJSON(provenanceRecord({ tool, version, repository: repo.full_name, tag, commit, skills, publisher }))),
      )
      // What else lies in the tool's folders goes: old skills, og.png and
      // icon.svg of a hand-written record.
      for (const p of state.paths) if (p.startsWith(`${root}/`) && !changes.has(p)) changes.set(p, null)
      const message = `chore(${tool}): publish ${tag}\n\n${sourceLine}\n${
        skills.length > 1 ? skills.map((k) => `Digest: ${k.digest} (${k.name})`).join('\n') : `Digest: ${skills[0].digest}`
      }\nPublished-by: ${publisher}`
      if (dryRun) {
        plan(message, changes)
        told(DRY)
        log(`dry run: would tag the commit ${ctag}`)
        return { decision: 'publish', changed: false, ...outputs, 'catalog-commit': '' }
      }
      const created = await hub.commit(message, changes, state.oid)
      await requireVerified(hub, created.oid, wait)
      told(created.oid)
      const oid = await createTag(hub, ctag, created.oid, release)
      log(`published ${tool} ${tag} as ${ctag} (${oid})`)
      return { decision: 'publish', changed: true, ...outputs, 'catalog-commit': oid }
    } catch (err) {
      retry(err, attempt)
    }
  }
}

const readJSONBytes = (bytes) => (bytes ? JSON.parse(bytes.toString('utf8')) : null)
const utcNow = (now) => now().toISOString().replace(/\.\d{3}Z$/, 'Z')

// latestTag is the tag of the newest stable release of the repository: the
// highest vX.Y.Z with a published GitHub release that is neither a draft nor
// a pre-release; the tag of a publication again when the input tag is empty.
// A tag without a release (its release failed) is passed over.
export async function latestTag(source) {
  const tags = (await source.releases())
    .filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name || ''))
    .map((r) => r.tag_name)
  tags.sort((a, b) => compareVersions(a.slice(1), b.slice(1)))
  return tags.at(-1) || null
}

export function inputsFromEnv(env) {
  return {
    tool: env.TOOL,
    skills: env.SKILLS,
    platforms: env.PLATFORMS,
    embedded: env.EMBEDDED,
    binary: env.BINARY,
    binaryAgents: env.BINARY_AGENTS,
    mcp: env.MCP,
    guide: env.GUIDE,
    tag: env.SOURCE_TAG,
    links: env.LINKS,
    catalog: env.CATALOG_REPOSITORY,
    callerId: env.CALLER_REPOSITORY_ID,
    dryRun: env.DRY_RUN === 'true',
  }
}

// OUTPUTS are the outputs of publish that action.yml declares; the warnings
// go to the log as ::warning title=skills-action:: lines and to the block
// Needs attention of the summary, not to an output.
export const OUTPUTS = ['decision', 'changed', 'catalog-commit', 'catalog-tag', 'record', 'payload-digest', 'skills-digests']

export function writeOutputs(out) {
  if (!process.env.GITHUB_OUTPUT) return
  const lines = Object.entries(out).map(([k, v]) => {
    const value = String(v)
    if (!value.includes('\n')) return `${k}=${value}\n`
    const d = `EOF_${Math.random().toString(36).slice(2)}`
    return `${k}<<${d}\n${value}\n${d}\n`
  })
  appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''))
}

export async function main() {
  try {
    const env = channelEnv(process.env, process.argv.slice(2))
    if (!env.CATALOG_REPOSITORY) fail('catalog-repository is required for publish; there is no default')
    if (!env.CATALOG_TOKEN) fail('token is required for publish')
    const inputs = inputsFromEnv(env)
    const hubApi = client(env.CATALOG_TOKEN)
    const srcApi = client(env.SOURCE_TOKEN || env.CATALOG_TOKEN)
    const out = await publish(inputs, {
      source: githubSource(srcApi.rest, inputs.callerId || env.CALLER_REPOSITORY, srcApi.raw),
      hub: githubHub(hubApi, env.CATALOG_REPOSITORY),
    })
    writeOutputs(Object.fromEntries(OUTPUTS.map((k) => [k, out[k] ?? ''])))
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
