#!/usr/bin/env node
// vet checks the records of a skills hub checkout against schema/record.cue
// and the rules a schema can't see across files:
//
//   node schema/vet.mjs <hub> [--mode transition|strict]
//
// Every card is schema 1 with its digest and link, in both modes: a card of
// schema 2, which skills-action v0.3.0 to v0.3.3 wrote, is refused with the
// fix, a publication again or `octolab-skills rewrite`. A card's link and a
// file's install are the ones the rule of addresses (address.mjs) gives at
// the hub of the card's url, its digest the one of provenance.json, and a
// card behind its provenance.json is refused: the tool publishes again.
// transition (the default) accepts what an old pin of the publishers still
// writes: an entry of marketplace.json whose description is the one of
// catalog.json `tools`, and a plugin.json off the rule under a derived
// record. Under a published record plugin.json follows the rule in both
// modes: the new action wrote it. strict accepts the new rule only: every
// tool has a card, and every entry of marketplace.json and every
// plugin.json follow it. It doesn't read catalog.json at all.
//
// It needs cue v0.18.0 on PATH, or its path in CUE_BIN, and nothing else: it
// runs from a copy of this folder.
// It reads files only; it neither writes nor calls an API.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AddressError, cardURL, HUBS, hubRule, linkOf, ruleOfURL, versionInstallOf } from './address.mjs'
import { parseFrontmatter } from './frontmatter.mjs'

const SCHEMA = fileURLToPath(new URL('./record.cue', import.meta.url))

function usage(msg) {
  if (msg) process.stderr.write(`vet: ${msg}\n`)
  process.stderr.write('usage: node schema/vet.mjs <hub> [--mode transition|strict]\n')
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
    else usage('one hub at a time')
  }
  if (!hub) usage('no hub')
  if (mode !== 'transition' && mode !== 'strict') usage(`unknown mode ${mode}`)
  return { hub, mode }
}

// cueVet returns the error text of cue vet, or '' when the file passes.
function cueVet(definition, file) {
  const bin = process.env.CUE_BIN
  const res = spawnSync(bin || 'cue', ['vet', '-c', '-d', definition, SCHEMA, file], { encoding: 'utf8' })
  if (res.error) throw new Error(`vet: cue: ${res.error.message}; vet needs cue v0.18 ${bin ? 'in CUE_BIN' : 'on PATH'}`)
  return res.status === 0 ? '' : (res.stderr || res.stdout).trim()
}

// readJSON returns the object a file holds, or null with a problem: every
// file it reads is a JSON object, so null, a list or a scalar is one too.
let ROOT = '.'

function readJSON(path, problems) {
  const at = relative(ROOT, path) || path
  let value
  try {
    value = JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    problems.push(`${at}: ${err.message}`)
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
function agentDescription(hub, tool, problems) {
  const path = join(hub, 'plugins', tool, 'skills', tool, 'SKILL.md')
  try {
    const { data } = parseFrontmatter(readFileSync(path, 'utf8'))
    if (typeof data.description !== 'string') throw new Error('no description')
    return data.description
  } catch (err) {
    problems.push(`${join('plugins', tool, 'skills', tool, 'SKILL.md')}: ${err.message}`)
    return null
  }
}

// The digest of a skill folder (octolab-skill-sha256-v1, the catalog's
// AGENTS.md): for every file in byte order of its path, sha256 takes the path,
// NUL, the decimal size, NUL and the contents.
function folderDigest(dir) {
  const files = []
  const walk = (d, prefix) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name
      if (e.isDirectory()) walk(join(d, e.name), rel)
      else if (e.isFile()) files.push(rel)
    }
  }
  walk(dir, '')
  files.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
  const h = createHash('sha256')
  for (const rel of files) {
    const bytes = readFileSync(join(dir, rel))
    h.update(rel).update('\0').update(String(bytes.length)).update('\0').update(bytes)
  }
  return `sha256:${h.digest('hex')}`
}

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
    const got = folderDigest(dir)
    if (got !== want) problems.push(`plugins/${tool}/skills/${name}: hashes to ${got}, provenance.json records ${want}`)
    n++
  }
  for (const name of on) if (!list.some(([n]) => n === name)) problems.push(`plugins/${tool}/skills/${name}: not listed in provenance.json`)
  return n
}

// checkTags reads the tags of the hub's git checkout: every <tool>--v<version>
// names a published tool and a version, and the version of each provenance
// has its tag. Without git or without tags it says the tags were not checked.
function checkTags(hub, versions, problems, warnings, mode) {
  // Only the hub's own repository: a folder inside another checkout has none.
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
  }
  for (const [tool, version] of versions) {
    // publish tags right after its commit: in the transition mode a missing
    // tag may be one on its way and is a warning; strict wants it.
    if (!tags.includes(`${tool}--v${version}`)) (mode === 'strict' ? problems : warnings).push(`plugins/${tool}: no tag ${tool}--v${version} for the published version`)
  }
  return tags.length
}

// hubOfCheckout is the rule of the hub a checkout is: the one hub of its
// cards' links; without a card, the hub of its origin on GitHub when that
// is a hub with a site; else the one hub with a site this package knows.
// null when the cards name several hubs or nothing decides.
function hubOfCheckout(hub, records) {
  const named = new Set()
  for (const [tool, rec] of records) {
    const r = ruleOfURL(rec.link.url, tool)
    if (r) named.add(r.hub)
  }
  if (named.size) return named.size === 1 ? hubRule([...named][0]) : null
  const top = spawnSync('git', ['-C', hub, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' })
  if (top.status === 0 && realpathSync(top.stdout.trim()) === realpathSync(hub)) {
    const url = spawnSync('git', ['-C', hub, 'remote', 'get-url', 'origin'], { encoding: 'utf8' })
    const repo = url.status === 0 ? /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(url.stdout.trim())?.[1] : null
    const rule = repo ? hubRule(repo) : null
    if (rule) return rule
  }
  const known = Object.keys(HUBS)
  return known.length === 1 ? hubRule(known[0]) : null
}

// REWRITE is the command that brings the cards and the history of a hub
// checkout to the form of this version.
const REWRITE = 'octolab-skills rewrite --root <hub checkout>'

// The fields a history file shares with the record of its version: the
// common ones of every hub, then the fields of the channel. notes is the
// changelog neighbour of the record, { url, slogan }.
const HISTORY_FIELDS = ['repository_id', 'tag', 'sha', 'published_at', 'slogan', 'links', 'notes', 'profile', 'publisher', 'skills', 'tool_version_range']

// notesOf is the notes of the history file a record gives: the url and the
// slogan of its changelog neighbour, or null when it has none.
function notesOf(rec) {
  const c = rec.neighbors?.changelog
  if (!c) return null
  return { url: c.url, ...(c.slogan === undefined ? {} : { slogan: c.slogan }) }
}

// checkHistory checks history/<tool>/<tag>.json: each
// file against #History, named by its tag, of the repository of the record,
// its install the commands the rule gives at the hub of the card; the file
// of the record's version equal to the record; a record without the file of
// its version is a warning (a publisher on an old pin writes none). Returns
// the number of files.
function checkHistory(hub, records, plugins, problems, warnings, hubRuleOf) {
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
      if (file.install === undefined) {
        problems.push(`${rel}: no install, the commands of its version, which skills-action v0.3.0 to v0.3.3 did not write; rewrite the hub: ${REWRITE}`)
        continue
      }
      const err = cueVet('#History', path)
      if (err) {
        problems.push(`${rel}: does not match #History:\n${err.replace(/^/gm, '    ')}`)
        continue
      }
      if (name !== `${file.tag}.json`) problems.push(`${rel}: holds ${file.tag}; the file of a version is <tag>.json`)
      if (file.skills[0] !== tool) problems.push(`${rel}: the skills of ${file.skills[0]} first; the file of ${tool} names ${tool} first`)
      if (rec && file.repository_id !== rec.repository_id) problems.push(`${rel}: repository ${file.repository_id}, the record ${rec.repository_id}`)
      // The rule of the card's hub; a tool without a card, the rule of the
      // hub the checkout is.
      const rule = rec ? ruleOfURL(rec.link.url, tool) : hubRuleOf()
      if (!rule) {
        if (!rec) problems.push(`${rel}: no card of ${tool} and no hub with a site this package knows for the checkout (${Object.keys(HUBS).join(', ')}), so its install cannot be checked; rewrite the hub: ${REWRITE} --repository owner/name`)
        continue
      }
      if (file.skills[0] !== tool) continue
      try {
        const want = versionInstallOf(rule, tool, file.tag, file.skills)
        if (JSON.stringify(file.install) !== JSON.stringify(want)) problems.push(`${rel}: install is not what the rule of ${rule.hub} gives for ${tool} ${file.tag}, ${JSON.stringify(want)}; rewrite the hub: ${REWRITE}`)
      } catch (e) {
        if (!(e instanceof AddressError)) throw e
        problems.push(`${rel}: ${e.message}`)
      }
    }
  }
  for (const [tool, rec] of records) {
    const rel = `history/${tool}/${rec.tag}.json`
    const path = join(hub, rel)
    if (!existsSync(path)) {
      warnings.push(`catalog/${tool}/index.json: version ${rec.tag} without a history file; a publication on the new pin writes it`)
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

export function vet({ hub, mode = 'transition' }) {
  ROOT = hub
  const problems = []
  const warnings = []
  // A root that is not a directory is a refusal, not an empty hub.
  if (!existsSync(hub) || !statSync(hub).isDirectory()) {
    return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no hub at ${hub}, mode ${mode}` }
  }
  // The entries of catalog.json `tools`: read in the transition mode only.
  let manual = null
  if (mode === 'transition' && existsSync(join(hub, 'catalog.json'))) {
    manual = readJSON(join(hub, 'catalog.json'), problems)?.tools ?? null
  }
  const counts = { published: 0, derived: 0 }
  const records = new Map()
  const versions = new Map()
  let digests = 0

  // Records.
  for (const tool of dirs(join(hub, 'catalog'))) {
    const rel = join('catalog', tool, 'index.json')
    const path = join(hub, rel)
    if (!existsSync(path)) continue
    const rec = readJSON(path, problems)
    if (!rec) continue
    if (rec.schema === 2) {
      problems.push(`${rel}: a card of schema 2, which skills-action v0.3.0 to v0.3.3 wrote; the card is schema 1 now, with its digest and link: publish ${tool} again, or rewrite the hub: ${REWRITE}`)
      continue
    }
    if (rec.schema === 1 && typeof rec.name === 'string' && rec.profile === undefined) {
      problems.push(`${rel}: a hand-written record of hub-kit, which no version reads any more; describe gives the tool a derived card (octolab-skills describe), or publish ${tool} again`)
      continue
    }
    if (rec.schema !== 1) {
      problems.push(`${rel}: unknown schema ${JSON.stringify(rec.schema ?? null)}; a card is schema 1`)
      continue
    }
    const err = cueVet('#Record', path)
    if (err) {
      problems.push(`${rel}: does not match #Record:\n${err.replace(/^/gm, '    ')}`)
      continue
    }
    if (rec.project.name !== tool) {
      problems.push(`${rel}: names ${rec.project.name}, but lies under catalog/${tool}`)
      continue
    }
    // The link: the one the rule of addresses gives at the hub of its url.
    const rule = ruleOfURL(rec.link.url, tool)
    if (!rule) problems.push(`${rel}: link.url ${rec.link.url} is not the card of ${tool} in a hub this package knows (${cardURL({ site: '<site>' }, tool)}); publish ${tool} again, or rewrite the hub: ${REWRITE}`)
    else {
      try {
        const want = linkOf(rule, tool, rec.skills.map((k) => k.name), rec.surface)
        if (JSON.stringify(rec.link) !== JSON.stringify(want)) problems.push(`${rel}: link is not what the rule of ${rule.hub} gives for ${tool}, ${JSON.stringify(want)}; publish ${tool} again, or rewrite the hub: ${REWRITE}`)
      } catch (e) {
        if (!(e instanceof AddressError)) throw e
        problems.push(`${rel}: ${e.message}`)
        continue
      }
    }
    if (rec.thumb === 'thumb.png') {
      const bad = thumbProblem(join(hub, 'catalog', tool, 'thumb.png'))
      if (bad) problems.push(`catalog/${tool}/thumb.png: ${bad}; the record names it`)
    }
    counts[rec.profile]++
    records.set(tool, rec)
  }

  // Plugins: provenance.json and, under a card, plugin.json.
  const plugins = dirs(join(hub, 'plugins'))
  const descriptions = new Map()
  for (const tool of plugins) {
    const base = join('plugins', tool)
    const provPath = join(hub, base, 'provenance.json')
    const prov = existsSync(provPath) ? readJSON(provPath, problems) : null
    if (!prov) {
      if (existsSync(provPath)) continue
      problems.push(`${base}/provenance.json: missing`)
      continue
    }
    const err = cueVet('#Provenance', provPath)
    if (err) {
      problems.push(`${base}/provenance.json: does not match #Provenance:\n${err.replace(/^/gm, '    ')}`)
      continue
    }
    if (prov.tool !== tool) problems.push(`${base}/provenance.json: names ${prov.tool}`)
    descriptions.set(tool, agentDescription(hub, tool, problems))
    digests += checkDigests(hub, tool, prov, problems)
    versions.set(tool, prov.version)

    const rec = records.get(tool)
    if (!rec) {
      if (mode === 'strict') problems.push(`${base}: no card catalog/${tool}/index.json`)
      else if (!existsSync(join(hub, 'catalog', tool, 'index.json'))) {
        warnings.push(`${base}: no record yet; describe in the hub writes a derived one`)
      }
      continue
    }

    // The card and the artifact name one release, and the card carries the
    // digest of what it installs. An old pin can publish a newer version
    // without touching the card: the card is then behind the artifact, and
    // a page built from it would show one version and install another. It
    // is refused in either mode; a publication again of the tool brings it
    // up. A stale card skips the comparison of the skills and the digest,
    // which the newer version may have changed, but not the check of
    // plugin.json below.
    const stale = []
    if (rec.tag !== prov.source.tag) stale.push(`tag ${rec.tag}, provenance.json ${prov.source.tag}`)
    if (rec.sha !== prov.source.commit) stale.push(`sha ${rec.sha}, provenance.json ${prov.source.commit}`)
    if (stale.length) problems.push(`catalog/${tool}/index.json: ${stale.join('; ')}: the card is behind ${base}; publish ${tool} again: run the Hubs workflow (cd.hub.yml) of ${rec.repository} by hand with an empty tag`)
    else if (rec.digest !== prov.digest.value) problems.push(`catalog/${tool}/index.json: digest ${rec.digest}, provenance.json ${prov.digest.value}; publish ${tool} again, or rewrite the hub: ${REWRITE}`)
    if (rec.repository.toLowerCase() !== prov.source.repository.toLowerCase()) {
      // provenance.json keeps the name at publication; the record the current
      // one. The same id behind both is checked by publish and describe.
      warnings.push(`catalog/${tool}/index.json: repository ${rec.repository}, provenance.json ${prov.source.repository} (renamed?)`)
    }
    const provSkills = prov.skills ? Object.keys(prov.skills) : [tool]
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
    // Off the rule: a warning under a derived record in the transition
    // mode, since an old pin may still publish the tool; else an error.
    const offRule = []
    const pjErr = cueVet('#Plugin', pjPath)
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
    // same name and repository as the rule (catalog.json names them), so a
    // plugin.json that names another tool or repository is not its work.
    const identity = []
    if (pj.name !== tool) identity.push(`name is ${JSON.stringify(pj.name)}, not ${tool}`)
    // The transition mode allows a rename: the name of provenance.json, in
    // any case. The strict rule is the repository of the record as it is.
    const repoOK =
      typeof pj.repository === 'string' &&
      (mode === 'strict'
        ? pj.repository === `https://github.com/${rec.repository}`
        : [rec.repository, prov.source.repository].some(
            (r) => `https://github.com/${r}`.toLowerCase() === pj.repository.toLowerCase(),
          ))
    if (!repoOK) {
      const want = mode === 'strict' ? `https://github.com/${rec.repository}` : 'the one of the record or provenance.json'
      identity.push(`repository is ${JSON.stringify(pj.repository)}, not ${want}`)
    }
    for (const o of identity) problems.push(`${pjRel}: ${o}`)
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
    const m = readJSON(mPath, problems)
    const err = m && cueVet('#Marketplace', mPath)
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
        const rule = descriptions.get(p.name)
        if (rule === null || rule === undefined || p.description === rule) continue
        const old = manual?.[p.name]?.description
        if (old !== undefined && p.description === old) {
          warnings.push(`${mRel}: ${p.name} has the description of catalog.json; the next publication of ${p.name} restores the rule`)
          continue
        }
        problems.push(`${mRel}: ${p.name}: the description is not the one of its main SKILL.md`)
      }
      for (const tool of plugins) {
        if (!seen.has(tool)) problems.push(`${mRel}: no entry for plugins/${tool}/`)
      }
    }
  }

  let ruleOfHub
  const histories = checkHistory(hub, records, plugins, problems, warnings, () => (ruleOfHub === undefined ? (ruleOfHub = hubOfCheckout(hub, records)) : ruleOfHub))
  const tags = checkTags(hub, versions, problems, warnings, mode)
  const summary =
    `${records.size} cards (${counts.published} published, ${counts.derived} derived), ` +
    `${plugins.length} plugins, ${digests} skill folders hashed, ${histories} history files, ${tags} tags, ${entries} marketplace entries, mode ${mode}`
  return { ok: problems.length === 0, problems, warnings, summary }
}

// report prints the result of vet the way the command does and returns the
// exit code.
export function report({ problems, warnings, summary }, write = (s) => process.stdout.write(s)) {
  for (const w of warnings) write(`warning: ${w}\n`)
  for (const p of problems) write(`FAIL ${p}\n`)
  if (problems.length) {
    write(`FAIL ${problems.length} problem(s); ${summary}\n`)
    return 1
  }
  write(`OK ${summary}\n`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  try {
    process.exit(report(vet(parseArgs(process.argv.slice(2)))))
  } catch (err) {
    process.stderr.write(`${err.message}\n`)
    process.exit(2)
  }
}
