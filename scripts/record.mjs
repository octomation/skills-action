// The records of a tool in a skills showcase, by the contract of Hugs: the
// card catalog/<tool>/index.json (#SkillsRecord), the file of a version
// history/<tool>/<tag>.json (#SkillsVersion) and the links of the other
// channels it keeps (neighbors); and the files of the inventory the rule
// derives from the card: both plugin.json manifests and the
// tool's entry of .claude-plugin/marketplace.json (docs/content/record.md).
// The core comes from scripts/core.mjs; this module adds the fields of the
// channel and the profile.

import { CONTRACT, TYPE } from './contract.mjs'
import { parseFrontmatter } from '../schema/frontmatter.mjs'
import { isSkillName } from './lib.mjs'

export const PLATFORMS = ['macos', 'linux', 'windows']
export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const AXES = /^(kind|theme|family|series|status)--/

// White_Space of Unicode, for the edges and the inside of a line.
const WS = /[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u
const CONTROL = /[\p{Cc}\u2028\u2029]/u
const OTHER_WS = /[\u0009-\u000d\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u

// isLine is #Line of schema/inventory.cue: not empty, no white space at the edges, no
// two spaces in a row, no white space but U+0020, no controls.
export function isLine(s) {
  if (typeof s !== 'string' || s === '') return false
  if (WS.test([...s][0]) || WS.test([...s].at(-1))) return false
  return !s.includes('  ') && !CONTROL.test(s) && !OTHER_WS.test(s)
}

export const runes = (s) => [...s].length

// skillMeta reads what the channel takes from a skill's SKILL.md: the
// description for agents and metadata.summary, metadata.platforms,
// metadata.tool-version-range. Problems of the summary and the platforms are
// returned as warnings with the field of the record; `check` refuses on
// them, publish writes null.
export function skillMeta(files, index) {
  const text = files.get('SKILL.md')
  const fm = parseFrontmatter(text.toString('utf8')).data
  const meta = fm.metadata || {}
  const warnings = []
  let summary = null
  if (meta.summary !== undefined) {
    if (isLine(meta.summary) && runes(meta.summary) <= 160) summary = meta.summary
    else warnings.push({ field: `skills[${index}].summary`, class: 'form-error', code: 'summary', detail: 'metadata.summary must be one line of at most 160 characters' })
  } else {
    warnings.push({ field: `skills[${index}].summary`, class: 'warning', code: 'no-summary', detail: 'SKILL.md has no metadata.summary' })
  }
  let platforms = null
  if (meta.platforms !== undefined) {
    const list = parsePlatforms(meta.platforms)
    if (list) platforms = list
    else warnings.push({ field: `skills[${index}].platforms`, class: 'form-error', code: 'platforms', detail: `metadata.platforms must name ${PLATFORMS.join(', ')}, separated by spaces` })
  } else {
    warnings.push({ field: `skills[${index}].platforms`, class: 'warning', code: 'no-platforms', detail: 'SKILL.md has no metadata.platforms; the hub shows none for this skill' })
  }
  return {
    description: fm.description,
    summary,
    platforms,
    range: meta['tool-version-range'],
    version: meta.version,
    warnings,
  }
}

// parsePlatforms reads platforms separated by spaces; null on an unknown or
// repeated one, or on none.
export function parsePlatforms(value) {
  if (typeof value !== 'string') return null
  const list = value.split(/[ \t\n]+/).filter(Boolean)
  if (!list.length || list.some((p) => !PLATFORMS.includes(p)) || new Set(list).size !== list.length) return null
  return list
}

// Single-plugin link and publish use the runner environment. At a terminal
// accept the complete list as one option and never ignore a misspelled flag.
export function channelEnv(env, args) {
  if (Object.hasOwn(env, 'EXTRA_SKILLS')) throw new Error('EXTRA_SKILLS was removed; set SKILLS instead')
  if (!args.length) return env
  const [flag, inline] = args[0].split(/=(.*)/s)
  if (flag !== '--skills') throw new Error(`unknown option ${flag}`)
  const skills = inline ?? args[1]
  if (!skills?.trim() || args.length !== (inline === undefined ? 2 : 1)) throw new Error('pass --skills once with the complete ordered list')
  return { ...env, SKILLS: skills }
}

// All three commands refuse invalid skill lists. For other channel inputs,
// check refuses malformed values and publish warns and uses defaults. Returns { names, platforms, surface, guide, warnings, errors }.
export function parseInputs(tool, inputs) {
  const warnings = []
  const errors = []
  if (Object.hasOwn(inputs, 'extraSkills') || Object.hasOwn(inputs, 'extra-skills')) {
    errors.push('extra-skills was removed; pass the complete ordered list in skills')
  }
  if (inputs.skills !== undefined && typeof inputs.skills !== 'string') errors.push('skills: expected a list of names separated by whitespace')
  const value = typeof inputs.skills === 'string' ? inputs.skills.trim() : ''
  const names = value ? value.split(/\s+/) : [tool]
  if (!isSkillName(tool)) errors.push(`tool: ${tool} is not a skill name (kebab-case, at most 64 characters, not only digits)`)
  const seen = new Set()
  for (const name of names) {
    if (!isSkillName(name)) errors.push(`skills: ${name} is not a skill name (kebab-case, at most 64 characters, not only digits)`)
    else if (seen.has(name)) errors.push(`skills: ${name} twice`)
    seen.add(name)
  }
  let platforms = null
  if ((inputs.platforms || '').trim()) {
    platforms = parsePlatforms(inputs.platforms.trim())
    if (!platforms) warnings.push({ field: 'platforms', class: 'form-error', code: 'platforms', detail: `input platforms must name ${PLATFORMS.join(', ')}, separated by spaces` })
  }
  let guide = null
  if ((inputs.guide || '').trim()) {
    const g = inputs.guide.trim()
    if (isHttpsURL(g)) guide = g
    else warnings.push({ field: 'guide', class: 'form-error', code: 'guide', detail: 'input guide must be an https URL' })
  }
  const bool = (name, value) => {
    const v = (value ?? '').trim() || 'false'
    if (v === 'true' || v === 'false') return v === 'true'
    warnings.push({ field: `surface.${name}`, class: 'form-error', code: name, detail: `input ${name} must be true or false` })
    return false
  }
  const embedded = bool('embedded', inputs.embedded)
  const mcp = bool('mcp', inputs.mcp)
  let binary = null
  if (embedded) {
    const b = (inputs.binary || '').trim() || tool
    if (NAME.test(b) && b.length <= 64) binary = b
    else {
      warnings.push({ field: 'surface.binary', class: 'form-error', code: 'binary', detail: 'input binary must be a command name' })
      binary = tool
    }
  }
  const surface = { embedded, binary, mcp }
  const agents = inputs.binaryAgents ?? ''
  if (typeof agents !== 'string') errors.push('binary-agents: expected a space-separated list')
  else if (agents.trim()) {
    const list = agents.trim().split(/\s+/)
    if (!embedded) errors.push('binary-agents requires embedded: true')
    else if (warnings.some((w) => w.field === 'surface.binary')) errors.push('binary-agents requires a valid binary')
    else if (list.some((a) => !['antigravity', 'codex', 'claude-code'].includes(a)) || new Set(list).size !== list.length) {
      errors.push('binary-agents: list antigravity, codex or claude-code at most once each')
    } else surface.agents = list
  }
  return { names, platforms, surface, guide, warnings, errors }
}

// #URL of schema/inventory.cue.
const URL_RE = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/
export const isHttpsURL = (s) => typeof s === 'string' && URL_RE.test(s)

// assemble builds the card from the core of the channel (core.mjs, without
// icon) and the fields of the channel, in the order of #SkillsRecord of the
// contract: the core, written_by, the project, the neighbours, then the
// fields of skills, digest last, the digest of the main skill as
// provenance.json holds it. A card holds facts: no address of a showcase
// and no command.
export function assemble({ profile, writtenBy, tool, core, neighbors = [], skills, range, platforms, surface, guide, digest }) {
  const { project, ...top } = core
  return {
    schema: CONTRACT,
    type: TYPE,
    profile,
    repository_id: top.repository_id,
    repository: top.repository,
    tag: top.tag,
    sha: top.sha,
    published_at: top.published_at,
    slogan: top.slogan,
    links: top.links,
    written_by: writtenBy,
    project: { name: tool, ...project },
    neighbors,
    thumb: top.thumb ?? null,
    skills,
    tool_version_range: range,
    platforms: profile === 'derived' ? null : platforms,
    surface: profile === 'derived' ? null : surface,
    guide: profile === 'derived' ? null : guide,
    digest,
  }
}

// keywords are the topics of the repository in the order of the API, without
// the topics of the axes.
export const keywords = (topics) => (topics || []).filter((t) => !AXES.test(t))

// pluginJSON is plugin.json after the rule of docs/content/record.md.
export function pluginJSON({ tool, version, description, record, topics }) {
  const owner = record.repository.split('/')[0]
  return {
    name: tool,
    version,
    description,
    author: { name: owner, url: `https://github.com/${owner}` },
    ...(record.project.url ? { homepage: record.project.url } : {}),
    repository: `https://github.com/${record.repository}`,
    ...(record.project.license ? { license: record.project.license } : {}),
    keywords: keywords(topics),
  }
}

// marketplaceWith replaces the tool's entry of marketplace.json in place or
// appends it; the header and the other entries stay as they are.
export function marketplaceWith(marketplace, tool, description) {
  const entry = { name: tool, description, source: `./plugins/${tool}` }
  const plugins = [...(marketplace.plugins || [])]
  const i = plugins.findIndex((p) => p.name === tool)
  if (i >= 0) plugins[i] = entry
  else plugins.push(entry)
  return { ...marketplace, plugins }
}

// formatRecord writes a record as the hub holds it: two spaces, UTF-8 as is,
// a final newline; the same form as plugin.json and the catalog's stubs.
export function formatRecord(value) {
  return JSON.stringify(value, null, 2) + '\n'
}


// The file of one version: history/<tool>/<tag>.json at the root of the
// showcase, #SkillsVersion of the contract.
export const historyPath = (tool, tag) => `history/${tool}/${tag}.json`

// historyOf builds the file of the version a card describes, in the order
// of #SkillsVersion. listedAt is when the version appeared in the showcase,
// null when not known; notes is the release note of this publication
// (notesOf), null without one; ref is the tag of the showcase the action
// set for this version, null when it set none.
export function historyOf(record, { listedAt = null, notes = null, ref = null } = {}) {
  return {
    schema: CONTRACT,
    type: TYPE,
    profile: record.profile,
    repository_id: record.repository_id,
    tag: record.tag,
    sha: record.sha,
    published_at: record.published_at,
    listed_at: listedAt,
    slogan: record.slogan,
    links: { release: record.links.release },
    notes,
    written_by: record.written_by,
    ref,
    skills: record.skills.map((s) => s.name),
    tool_version_range: record.tool_version_range ?? null,
  }
}

// notesOf is the release note of a version from the neighbours of its card:
// the first link to a changelog showcase that names a note, its address and
// the slogan of the announcement; null when none does. vet compares the
// file of a version with its card the same way.
export function notesOf(record) {
  const c = (record.neighbors || []).find((n) => n?.type === 'changelog' && typeof n.notes === 'string')
  if (!c) return null
  const slogan = isLine(c.slogan) && runes(c.slogan) <= 48 ? c.slogan : null
  return { url: c.notes, slogan }
}

// NeighborsError: the input links is not what the contract takes. publish
// refuses it before it writes anything.
export class NeighborsError extends Error {}

// neighborsOf reads the input links: a JSON array of the links of the other
// channels of the release, each a #…Ref of the contract, as
// `jq -s '.' .hub-links/*.json` gathers the files of the steps link. The
// link to the showcase itself (its own channel, by repository in any case)
// is dropped with a note; two links to one pair of type and showcase, an
// array that is not one, or a link that is not of the contract is a
// refusal. vet checks every kept link with #Neighbors of the package (cue,
// see schema/contract.mjs); without it the form is left to the check of
// the whole card. Returns { neighbors, notes }.
export function neighborsOf(raw, { showcase, vet = null } = {}) {
  const notes = []
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    notes.push('input links is empty: the card has no neighbours')
    return { neighbors: [], notes }
  }
  let links = raw
  if (typeof raw === 'string') {
    try {
      links = JSON.parse(raw)
    } catch {
      throw new NeighborsError('links: not JSON; it is the array of the links of the other channels, as `jq -s \'.\' .hub-links/*.json` gives it')
    }
  }
  if (!Array.isArray(links)) throw new NeighborsError('links: not a JSON array; it is the array of the links of the other channels, as `jq -s \'.\' .hub-links/*.json` gives it')
  const own = typeof showcase === 'string' ? showcase.toLowerCase() : null
  const neighbors = []
  const seen = new Map()
  for (const [i, l] of links.entries()) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) throw new NeighborsError(`links[${i}]: not a JSON object`)
    if (own && typeof l.showcase === 'string' && l.showcase.toLowerCase() === own) {
      notes.push(`links[${i}]: the link to ${l.showcase} itself: dropped`)
      continue
    }
    neighbors.push([i, l])
  }
  // The form first, then the pairs: a pair is named by the facts of a link
  // of the contract.
  if (vet && neighbors.length) {
    const problems = vet('#Neighbors', neighbors.map(([, l]) => l))
    if (problems.length) throw new NeighborsError(`links: not the links of contract ${CONTRACT} (#Neighbor of schema/hugs/core.cue):\n${problems.join('\n')}`)
  }
  for (const [i, l] of neighbors) {
    const pair = `${l.type} ${String(l.showcase).toLowerCase()}`
    if (seen.has(pair)) throw new NeighborsError(`links[${i}]: a second link of type ${l.type} to ${l.showcase}, after links[${seen.get(pair)}]; one channel to a showcase gives one link`)
    seen.set(pair, i)
  }
  return { neighbors: neighbors.map(([, l]) => l), notes }
}
