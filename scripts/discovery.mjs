#!/usr/bin/env node
// discovery compares what the skills CLI finds in a hub checkout with what the
// hub publishes, offline, from a saved listing (it replaces the input
// discovery of v0.2).
//
//   node scripts/discovery.mjs <hub checkout> <listing.json>
//
// The listing is what `npx skills add <hub> --list` lists, as the CLI's
// documented library API gives it: `resolveSource(<hub>)` of the package
// `skills`, its `skills` array of SkillInfo { name, description, path?,
// duplicates?, pluginName? } (dist/index.d.mts of skills 1.9.0), saved as
// JSON, alone or as { version, source, skills }. The text that `--list` prints
// is not documented and is not read. docs/content/discovery.md has the step
// that saves the listing.
//
// Every skill that a plugins/<tool>/provenance.json lists must be found once,
// under plugins/<tool>/skills/<name>, and so must every skill of a bundle
// that hugs.json declares and its index, under plugins/<bundle>/skills/;
// nothing else may be found; a skill
// listed twice, a pluginName other than the tool, or a tool with no entry in
// .claude-plugin/marketplace.json is a problem. A skill is the pair (plugin,
// name): a name is unique inside its plugin only. The same name in two
// plugins is a notice, not a problem: the marketplace keeps them apart as
// <plugin>:<name>, but the skills CLI installs only the first of two skills
// of one name, and lists the others as its duplicates.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { declaredBundles, sameSkill } from './vet.mjs'
import { MARKETPLACE, PLUGINS, isMain, recordedSkills } from './lib.mjs'

const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8'))

// publishedSkills returns `<tool>/<name>` → { tool, name, path } of every
// skill the hub publishes: a skill is the pair of its plugin and its name.
// A bundle hugs.json declares, plugins/<bundle>/ without provenance.json,
// publishes its skills by their names in the bundle, each with from, the
// <plugin>:<skill> it copies, and its index, <bundle>/<bundle>.
export function publishedSkills(hub) {
  const out = new Map()
  const dir = join(hub, PLUGINS)
  const tools = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []
  for (const tool of tools) {
    const prov = join(dir, tool, 'provenance.json')
    if (!existsSync(prov)) continue
    for (const [name] of recordedSkills(readJSON(prov), tool)) out.set(`${tool}/${name}`, { tool, name, path: `${PLUGINS}/${tool}/skills/${name}` })
  }
  for (const [bundle, { skills }] of declaredBundles(hub)) {
    if (!tools.includes(bundle) || existsSync(join(dir, bundle, 'provenance.json'))) continue
    out.set(`${bundle}/${bundle}`, { tool: bundle, name: bundle, path: `${PLUGINS}/${bundle}/skills/${bundle}`, bundle })
    for (const [name, from] of skills) out.set(`${bundle}/${name}`, { tool: bundle, name, path: `${PLUGINS}/${bundle}/skills/${name}`, bundle, from })
  }
  return out
}

// pluginOf is the plugin of a found skill: its pluginName, else the plugin
// of its path plugins/<tool>/skills/<name>, else null.
const pluginOf = (s) => {
  if (typeof s.pluginName === 'string' && s.pluginName) return s.pluginName
  const m = typeof s.path === 'string' ? /^plugins\/([^/]+)\/skills\/([^/]+)$/.exec(s.path) : null
  return m && m[2] === s.name ? m[1] : null
}

// listingSkills reads the saved listing: an array of SkillInfo or an object
// with one.
export function listingSkills(listing) {
  const skills = Array.isArray(listing) ? listing : listing?.skills
  if (!Array.isArray(skills)) throw new Error('the listing is neither an array of skills nor { skills: [...] } (resolveSource of the skills CLI)')
  for (const [i, s] of skills.entries()) {
    if (!s || typeof s.name !== 'string' || !s.name) throw new Error(`the listing: skills[${i}] has no name`)
  }
  return skills
}

export function discovery({ hub, listing }) {
  const problems = []
  const warnings = []
  if (!existsSync(hub)) return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no hub at ${hub}` }
  let found
  try {
    found = listingSkills(listing)
  } catch (err) {
    return { ok: false, problems: [err.message], warnings, summary: 'no listing' }
  }
  // A listing of the checkout: a local source. Its warnings (onWarning of
  // resolveSource) are shown; a skipped skill is reported there with its reason.
  if (!Array.isArray(listing)) {
    if (listing.source?.type !== undefined && listing.source.type !== 'local') problems.push(`the listing is of a ${listing.source.type} source (${listing.source.url ?? listing.source.input}), not of the hub checkout`)
    // A local listing names its checkout; another path is another checkout
    // (a saved fixture writes <hub>). Neither proves the listing is fresh.
    const url = listing.source?.url
    if (listing.source?.type === 'local' && typeof url === 'string' && url !== '<hub>' && resolve(url) !== resolve(hub)) warnings.push(`the listing is of ${url}, not of ${resolve(hub)}`)
    for (const w of listing.warnings || []) warnings.push(`skills CLI: ${w?.code ? `${w.code}: ` : ''}${w?.message ?? w}`)
  }
  let want
  try {
    want = publishedSkills(hub)
  } catch (err) {
    return { ok: false, problems: [err.message], warnings, summary: 'invalid plugin inventory' }
  }
  // name → source of every entry of marketplace.json.
  let market = new Map()
  try {
    market = new Map(readJSON(join(hub, MARKETPLACE)).plugins.map((p) => [p.name, p.source]))
  } catch {
    problems.push(`${MARKETPLACE}: missing or not JSON`)
  }
  // name → the published skills of that name; a name in several plugins
  // is shown with its plugin, <plugin>:<name>.
  const byName = new Map()
  for (const w of want.values()) byName.set(w.name, [...(byName.get(w.name) || []), w])
  const label = (w) => (byName.get(w.name).length > 1 ? `${w.tool}:${w.name}` : w.name)
  const notices = []
  // A copy of a skill in a bundle under its own name is no second skill of
  // that name: the CLI lists it as a duplicate of its source, or the source
  // as its duplicate, and they are the same pair.
  for (const [name, ws] of byName) {
    const apart = ws.filter((w) => !(w.from && ws.some((o) => o !== w && `${o.tool}:${o.name}` === w.from)))
    if (apart.length > 1) notices.push(sameSkill(name, apart.map((w) => w.tool)))
  }
  const seen = new Set()
  // covered: the published skills the CLI names as duplicates of a found
  // skill of the same name in another plugin; it lists, and installs, the
  // first only (the notice above).
  const covered = new Set()
  for (const s of found) {
    const candidates = byName.get(s.name) || []
    const plugin = pluginOf(s)
    // The skill by its plugin; a found skill outside every plugin, or
    // under a plugin that does not publish it, is compared with the only
    // published skill of its name, when there is one.
    const w = (plugin && want.get(`${plugin}/${s.name}`)) || (candidates.length === 1 ? candidates[0] : null)
    if (!w) {
      problems.push(`${s.name}: found by the skills CLI${s.path ? ` at ${s.path}` : ''}, but no provenance.json of the hub lists it${candidates.length > 1 ? ` there (it lists ${candidates.map((c) => c.path).join(', ')})` : ''}`)
      continue
    }
    const key = `${w.tool}/${w.name}`
    if (seen.has(key)) problems.push(`${label(w)}: listed twice`)
    seen.add(key)
    for (const d of s.duplicates || []) {
      const other = candidates.find((c) => c !== w && c.path === d)
      if (other) covered.add(`${other.tool}/${other.name}`)
      else problems.push(`${label(w)}: declared again in ${d}; the skills CLI installs only the first`)
    }
    if (s.path === undefined) warnings.push(`${label(w)}: the listing has no path (a well-known source?); not compared`)
    else if (s.path !== w.path) problems.push(`${label(w)}: found at ${s.path}, published at ${w.path}`)
    if (s.pluginName !== undefined && s.pluginName !== w.tool) problems.push(`${label(w)}: plugin ${s.pluginName}, published under ${w.tool}`)
  }
  for (const [key, w] of want) if (!seen.has(key) && !covered.has(key)) problems.push(`${label(w)}: published at ${w.path}, but the skills CLI does not find it`)
  for (const tool of new Set([...want.values()].map((w) => w.tool))) {
    if (!market.has(tool)) problems.push(`${tool}: no entry in ${MARKETPLACE}`)
    else if (market.get(tool) !== `./${PLUGINS}/${tool}`) problems.push(`${tool}: ${MARKETPLACE} points at ${JSON.stringify(market.get(tool))}, not ./${PLUGINS}/${tool}`)
  }
  const version = Array.isArray(listing) ? null : listing.version || null
  const summary = `${found.length} skill(s) found${version ? ` by skills ${version}` : ''}, ${want.size} published, ${market.size} marketplace entries`
  return { ok: problems.length === 0, problems, warnings, notices, summary }
}

export function main() {
  const [hub, path] = process.argv.slice(2)
  if (!hub || !path) {
    console.error('usage: discovery <hub checkout> <listing.json>')
    process.exit(2)
  }
  let listing
  try {
    listing = readJSON(path)
  } catch (err) {
    console.error(`FAIL ${path}: ${err.message}`)
    process.exit(1)
  }
  const res = discovery({ hub, listing })
  for (const n of res.notices || []) console.log(`notice: ${n}`)
  for (const w of res.warnings) console.log(`warning: ${w}`)
  for (const p of res.problems) console.log(`FAIL ${p}`)
  console.log(`${res.ok ? 'OK' : `FAIL ${res.problems.length} problem(s);`} ${res.summary}`)
  if (!res.ok) process.exit(1)
}

if (isMain(import.meta.url)) main()
