// The record of a tool in a skills hub, the card catalog/<tool>/index.json of
// schema 1 (docs/content/record.md), and the files its rule derives from it:
// plugins/<tool>/.claude-plugin/plugin.json and the tool's entry of
// .claude-plugin/marketplace.json. The core comes from scripts/core.mjs, the
// link of the card and the commands of a version from schema/address.mjs;
// this module adds the fields of the channel and the profile.

import { parseFrontmatter } from '../schema/frontmatter.mjs'
import { linkOf, versionInstallOf } from '../schema/address.mjs'
import { isSkillName } from './lib.mjs'

// The number of the card of every hub. skills-action v0.3.0 to v0.3.3 wrote
// the same card, without digest and link, as schema 2: the check refuses it
// and names the fix, rewrite (scripts/rewrite.mjs) or a publication again.
export const SCHEMA = 1
export const SCHEMA_OF_V030 = 2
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

// parseInputs reads the inputs of the channel (action.yml). `strict`
// (check) collects every problem as a refusal; otherwise (publish) a bad
// input is written as null, or with the defaults for surface, and warned
// about. Returns { extra, platforms, surface, guide, warnings, errors }.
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
// icon) and the fields of the channel, in the order of the schema: digest,
// the digest of the main skill as provenance.json holds it, and link, the
// card's own link by the rule of the hub (linkOf of address.mjs), close it.
export function assemble({ profile, publisher, tool, core, skills, range, platforms, surface, guide, digest, rule }) {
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
    digest,
  }
  rec.link = linkOf(rule, tool, skills.map((s) => s.name), rec.surface)
  return rec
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

// The history file of one version:
// history/<tool>/<tag>.json at the root of the hub, schema 1 of the channel.
export const HISTORY_SCHEMA = 1
export const historyPath = (tool, tag) => `history/${tool}/${tag}.json`

// historyOf builds the history file of the version a record describes, in
// the order of #History in schema/record.cue. listedAt is when the version appeared in
// the hub (absent when not known); notes is { url, slogan } of the
// changelog link of this publication, if there was one; rule is the hub's,
// for install, the commands that install exactly this version.
export function historyOf(record, { listedAt = null, notes = null, rule }) {
  const skills = record.skills.map((s) => s.name)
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
    skills,
    ...(record.tool_version_range ? { tool_version_range: record.tool_version_range } : {}),
    install: versionInstallOf(rule, skills[0], record.tag, skills),
  }
}

// withInstall is a file of the history with the commands of its version, in
// their place at the end, every other key as it was: rewrite brings a file
// of v0.3.0 to v0.3.3 to this form with it. tool is the folder of the file.
export function withInstall(file, rule, tool) {
  const { install: _, ...rest } = file
  return { ...rest, install: versionInstallOf(rule, tool, file.tag, file.skills) }
}

// notesOf is the notes of a history file from its record: the url and the
// slogan of the changelog neighbour, or null when the record has none. The
// hub's check (schema/vet.mjs) compares them the same way.
export function notesOf(record) {
  const c = record.neighbors?.changelog
  if (!c) return null
  return { url: c.url, ...(c.slogan === undefined ? {} : { slogan: c.slogan }) }
}

// The neighbours the skills catalog shows and the fields it takes from each
// (#Neighbors in schema/record.cue). The order is the order of the record.
export const NEIGHBORS = {
  brew: ['url', 'install', 'life', 'service', 'service_url'],
  install: ['url', 'install', 'since', 'platforms'],
  vanity: ['url', 'install'],
  changelog: ['url', 'slogan'],
}

// The ids of ready commands in the open list every hub shares; an element
// of install[] with another id is skipped without a word.
export const COMMAND_IDS = ['brew', 'curl', 'wget', 'go-install', 'go-get', 'claude', 'codex', 'skills', 'binary']

// The roles of a command of the life of an installed package, the open list
// every hub shares: an element of life[] with another role is skipped
// without a word.
export const LIFE_ROLES = ['upgrade', 'remove', 'start', 'stop']

// a stable tag without leading zeros
const STABLE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const OS_ARCH = /^[a-z0-9]+\/[a-z0-9_]+$/
const PACKAGE = /^[a-z0-9]+([.@+-][a-z0-9]+)*$/
const distinct = (list) => new Set(list).size === list.length
const isSlogan = (v) => isLine(v) && runes(v) <= 48 && !/(^|[^.])\.$/.test(v)

// FACTS check one fact of a neighbour's link, the same rules in every hub:
// true keeps the value, false drops it alone with a warning.
const FACTS = {
  since: (v) => typeof v === 'string' && STABLE_TAG.test(v),
  platforms: (v) => Array.isArray(v) && v.length > 0 && v.every((p) => typeof p === 'string' && OS_ARCH.test(p)) && distinct(v),
  skills: (v) => Array.isArray(v) && v.length > 0 && v.every((k) => typeof k === 'string' && NAME.test(k) && k.length <= 64) && distinct(v),
  name: (v) => typeof v === 'string' && PACKAGE.test(v),
  service: (v) => typeof v === 'boolean',
  service_url: (v) => isLine(v) && runes(v) <= 512,
  slogan: isSlogan,
}

// commandsOf keeps the elements of install[] with a known id and a good
// command, in their order: an element without a string id is dropped with
// a warning, an unknown id is skipped without a word, a bad command of a
// known id is dropped with a warning. null when none is left.
function commandsOf(list, warn, at) {
  const kept = []
  for (const c of list) {
    const id = c && typeof c === 'object' && !Array.isArray(c) ? c.id : undefined
    if (typeof id !== 'string') {
      warn(at, 'an element without an id: dropped')
      continue
    }
    if (!COMMAND_IDS.includes(id)) continue
    if (!isLine(c.command) || runes(c.command) > 512) {
      warn(at, `the ${id} command is not one line of at most 512 characters: dropped`)
      continue
    }
    kept.push({ id, command: c.command })
  }
  return kept.length ? kept : null
}

// lifeOf keeps the elements of life[] with a known role and a good command,
// in their order, by the rules of commandsOf.
function lifeOf(list, warn, at) {
  const kept = []
  for (const c of list) {
    const role = c && typeof c === 'object' && !Array.isArray(c) ? c.role : undefined
    if (typeof role !== 'string') {
      warn(at, 'an element without a role: dropped')
      continue
    }
    if (!LIFE_ROLES.includes(role)) continue
    if (!isLine(c.command) || runes(c.command) > 512) {
      warn(at, `the ${role} command is not one line of at most 512 characters: dropped`)
      continue
    }
    kept.push({ role, command: c.command })
  }
  return kept.length ? kept : null
}

// neighborsOf reads the input links, { <channel>: <link> }, by the rules
// every hub shares: the declared neighbours only (the own link and unknown
// channels are dropped silently); a link without a good url (https, one
// line, at most 2048 characters) is dropped whole with a warning; install[]
// keeps its good elements; a bad fact is dropped alone with a warning; an
// unknown field goes silently; then the link is cut to the fields this
// catalog declares for that neighbour. Returns { neighbors (null when
// none), warnings }.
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
    if (!l || typeof l !== 'object' || Array.isArray(l) || !isHttpsURL(l.url) || l.url.length > 2048) {
      warn(field, 'the link has no valid https url: dropped')
      continue
    }
    const checked = { url: l.url }
    if (Object.hasOwn(l, 'install')) {
      if (!Array.isArray(l.install)) warn(`${field}.install`, 'not a list: dropped')
      else {
        const list = commandsOf(l.install, warn, `${field}.install`)
        if (list) checked.install = list
      }
    }
    if (Object.hasOwn(l, 'life')) {
      if (!Array.isArray(l.life)) warn(`${field}.life`, 'not a list: dropped')
      else {
        const list = lifeOf(l.life, warn, `${field}.life`)
        if (list) checked.life = list
      }
    }
    for (const [name, ok] of Object.entries(FACTS)) {
      if (!Object.hasOwn(l, name)) continue
      if (ok(l[name])) checked[name] = Array.isArray(l[name]) ? [...l[name]] : l[name]
      else warn(`${field}.${name}`, 'not of the form of the link: dropped')
    }
    const kept = {}
    for (const name of fields) if (Object.hasOwn(checked, name)) kept[name] = checked[name]
    neighbors[channel] = kept
  }
  return { neighbors: Object.keys(neighbors).length ? neighbors : null, warnings }
}
