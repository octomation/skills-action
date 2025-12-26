// The record of a tool in a skills hub, catalog/<tool>/index.json schema 2
// (CONTRACT.md §2–3), and the files the rule of §4 derives from it:
// plugins/<tool>/.claude-plugin/plugin.json and the tool's entry of
// .claude-plugin/marketplace.json. The core comes from scripts/core.mjs; this
// module adds the fields of the channel and the profile.

import { parseFrontmatter } from '../schema/frontmatter.mjs'
import { isSkillName } from './lib.mjs'

export const SCHEMA = 2
export const PLATFORMS = ['macos', 'linux', 'windows']
export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const AXES = /^(kind|theme|family|status)--/

// White_Space of Unicode, for the edges and the inside of a line.
const WS = /[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u
const CONTROL = /[\p{Cc}\u2028\u2029]/u
const OTHER_WS = /[\u0009-\u000d\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u

// isLine is #Line of record.cue: not empty, no white space at the edges, no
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
// them, publish writes null (Р13).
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

// parseInputs reads the inputs of the channel (CONTRACT.md §5). `strict`
// (check) collects every problem as a refusal; otherwise (publish) a bad
// input is written as null, or with the defaults for surface, and warned
// about (Р13). Returns { extra, platforms, surface, guide, warnings, errors }.
export function parseInputs(tool, inputs) {
  const warnings = []
  const errors = []
  const extra = (inputs.extraSkills || '').split(/[ \t\n,]+/).filter(Boolean)
  if (!isSkillName(tool)) errors.push(`tool: ${tool} is not a skill name (kebab-case, at most 64 characters, not only digits)`)
  const seen = new Set([tool])
  for (const name of extra) {
    if (!isSkillName(name)) errors.push(`extra-skills: ${name} is not a skill name (kebab-case, at most 64 characters, not only digits)`)
    else if (name === tool) errors.push(`extra-skills: ${name} is the name of the tool`)
    else if (seen.has(name)) errors.push(`extra-skills: ${name} twice`)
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
  return { extra, platforms, surface: { embedded, binary, mcp }, guide, warnings, errors }
}

// #URL of record.cue.
const URL_RE = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/
export const isHttpsURL = (s) => typeof s === 'string' && URL_RE.test(s)

// assemble builds the record from the core of the channel (core.mjs, without
// icon) and the fields of the channel, in the order of the schema.
export function assemble({ profile, publisher, tool, core, skills, range, platforms, surface, guide }) {
  const { project, ...top } = core
  const rec = {
    schema: SCHEMA,
    profile,
    repository_id: top.repository_id,
    repository: top.repository,
    tag: top.tag,
    sha: top.sha,
    published_at: top.published_at,
    slogan: top.slogan,
    links: top.links,
    publisher,
    project: { name: tool, ...project },
    thumb: top.thumb ?? null,
    skills,
    tool_version_range: range,
    platforms: profile === 'derived' ? null : platforms,
    surface: profile === 'derived' ? null : surface,
    guide: profile === 'derived' ? null : guide,
  }
  return rec
}

// keywords are the topics of the repository in the order of the API, without
// the topics of the axes.
export const keywords = (topics) => (topics || []).filter((t) => !AXES.test(t))

// pluginJSON is plugin.json after the rule of CONTRACT.md §4.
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
// appends it; the header and the other entries stay as they are (Д1).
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

// The history file of one version (stage 7 delta, Д13.1):
// history/<tool>/<tag>.json at the root of the hub, schema 1 of the channel.
export const HISTORY_SCHEMA = 1
export const historyPath = (tool, tag) => `history/${tool}/${tag}.json`

// historyOf builds the history file of the version a record describes, in
// the order of the table of Д13.1. listedAt is when the version appeared in
// the hub (absent when not known); notes is { url, slogan } of the
// changelog link of this publication, if there was one.
export function historyOf(record, { listedAt = null, notes = null } = {}) {
  return {
    schema: HISTORY_SCHEMA,
    repository_id: record.repository_id,
    tag: record.tag,
    sha: record.sha,
    published_at: record.published_at,
    ...(listedAt ? { listed_at: listedAt } : {}),
    slogan: record.slogan,
    links: { release: record.links.release },
    ...(notes ? { notes } : {}),
    profile: record.profile,
    publisher: record.publisher,
    skills: record.skills.map((s) => s.name),
    ...(record.tool_version_range ? { tool_version_range: record.tool_version_range } : {}),
  }
}

// The neighbours the skills catalog shows and the fields it takes from each
// (stage 7 delta, Д4.1, row "skills"). The order is the order of the record.
export const NEIGHBORS = {
  brew: ['url', 'install', 'service', 'service_url'],
  install: ['url', 'install', 'since', 'platforms'],
  vanity: ['url', 'install'],
  changelog: ['url', 'slogan'],
}

const COMMAND_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const OS_ARCH = /^[a-z0-9]+\/[a-z0-9_]+$/

// FACTS check one field of a neighbour's link (Д4.2); a check returns the
// value to keep, or undefined to drop it.
const FACTS = {
  install: (v) => {
    if (!Array.isArray(v)) return undefined
    const list = v.filter((c) => c && typeof c === 'object' && !Array.isArray(c) && COMMAND_ID.test(c.id ?? '') && isLine(c.command)).map((c) => ({ id: c.id, command: c.command }))
    return list.length === v.length && list.length ? list : undefined
  },
  service: (v) => (typeof v === 'boolean' ? v : undefined),
  service_url: (v) => (isLine(v) ? v : undefined),
  since: (v) => (typeof v === 'string' && /^\S+$/.test(v) ? v : undefined),
  platforms: (v) => (Array.isArray(v) && v.length && v.every((p) => typeof p === 'string' && OS_ARCH.test(p)) ? [...v] : undefined),
  slogan: (v) => (isLine(v) && runes(v) <= 48 ? v : undefined),
}

// neighborsOf reads the input links, { <channel>: <link> }, as Д4.2 and Д4.4
// say: the declared neighbours only (the own link and unknown channels are
// dropped silently), the declared fields only, a link without a valid url
// dropped whole with a warning, a bad fact dropped alone with a warning.
// Returns { neighbors (null when none), warnings }.
export function neighborsOf(raw) {
  const warnings = []
  const warn = (field, detail) => warnings.push({ field, class: 'warning', code: 'neighbors', detail })
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    warn('neighbors', 'input links is empty: the record has no neighbours')
    return { neighbors: null, warnings }
  }
  let links = raw
  if (typeof raw === 'string') {
    try {
      links = JSON.parse(raw)
    } catch {
      warn('neighbors', 'input links is not JSON: the record has no neighbours')
      return { neighbors: null, warnings }
    }
  }
  if (!links || typeof links !== 'object' || Array.isArray(links)) {
    warn('neighbors', 'input links is not a JSON object: the record has no neighbours')
    return { neighbors: null, warnings }
  }
  const neighbors = {}
  for (const [channel, fields] of Object.entries(NEIGHBORS)) {
    if (!Object.hasOwn(links, channel)) continue
    const l = links[channel]
    const field = `neighbors.${channel}`
    if (!l || typeof l !== 'object' || Array.isArray(l) || !isHttpsURL(l.url)) {
      warn(field, 'the link has no valid https url: dropped')
      continue
    }
    const kept = { url: l.url }
    for (const name of fields.slice(1)) {
      if (!Object.hasOwn(l, name)) continue
      const v = FACTS[name](l[name])
      if (v === undefined) warn(`${field}.${name}`, 'not of the form of the link: dropped')
      else kept[name] = v
    }
    neighbors[channel] = kept
  }
  return { neighbors: Object.keys(neighbors).length ? neighbors : null, warnings }
}
