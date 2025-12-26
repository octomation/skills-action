#!/usr/bin/env node
// discovery compares what the skills CLI finds in a hub checkout with what the
// hub publishes, offline, from a saved listing (Д2; it replaces the input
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
// under plugins/<tool>/skills/<name>, by its name; nothing else may be found;
// a name declared twice, a pluginName other than the tool, or a tool with no
// entry in .claude-plugin/marketplace.json is a problem.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { MARKETPLACE, PLUGINS, isMain, provenanceSkills } from './lib.mjs'

const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8'))

// published returns name → { tool, path } of every skill the hub publishes.
export function publishedSkills(hub) {
  const out = new Map()
  const dir = join(hub, PLUGINS)
  const tools = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []
  for (const tool of tools) {
    const prov = join(dir, tool, 'provenance.json')
    if (!existsSync(prov)) continue
    for (const name of provenanceSkills(readJSON(prov)).keys()) out.set(name, { tool, path: `${PLUGINS}/${tool}/skills/${name}` })
  }
  return out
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
  const want = publishedSkills(hub)
  // name → source of every entry of marketplace.json.
  let market = new Map()
  try {
    market = new Map(readJSON(join(hub, MARKETPLACE)).plugins.map((p) => [p.name, p.source]))
  } catch {
    problems.push(`${MARKETPLACE}: missing or not JSON`)
  }
  const seen = new Set()
  for (const s of found) {
    if (seen.has(s.name)) problems.push(`${s.name}: listed twice`)
    seen.add(s.name)
    if (s.duplicates?.length) problems.push(`${s.name}: declared again in ${s.duplicates.join(', ')}; the skills CLI installs only the first`)
    const w = want.get(s.name)
    if (!w) {
      problems.push(`${s.name}: found by the skills CLI${s.path ? ` at ${s.path}` : ''}, but no provenance.json of the hub lists it`)
      continue
    }
    if (s.path === undefined) warnings.push(`${s.name}: the listing has no path (a well-known source?); not compared`)
    else if (s.path !== w.path) problems.push(`${s.name}: found at ${s.path}, published at ${w.path}`)
    if (s.pluginName !== undefined && s.pluginName !== w.tool) problems.push(`${s.name}: plugin ${s.pluginName}, published under ${w.tool}`)
  }
  for (const [name, w] of want) if (!seen.has(name)) problems.push(`${name}: published at ${w.path}, but the skills CLI does not find it`)
  for (const tool of new Set([...want.values()].map((w) => w.tool))) {
    if (!market.has(tool)) problems.push(`${tool}: no entry in ${MARKETPLACE}`)
    else if (market.get(tool) !== `./${PLUGINS}/${tool}`) problems.push(`${tool}: ${MARKETPLACE} points at ${JSON.stringify(market.get(tool))}, not ./${PLUGINS}/${tool}`)
  }
  const version = Array.isArray(listing) ? null : listing.version || null
  const summary = `${found.length} skill(s) found${version ? ` by skills ${version}` : ''}, ${want.size} published, ${market.size} marketplace entries`
  return { ok: problems.length === 0, problems, warnings, summary }
}

function main() {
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
  for (const w of res.warnings) console.log(`warning: ${w}`)
  for (const p of res.problems) console.log(`FAIL ${p}`)
  console.log(`${res.ok ? 'OK' : `FAIL ${res.problems.length} problem(s);`} ${res.summary}`)
  if (!res.ok) process.exit(1)
}

if (isMain(import.meta.url)) main()
