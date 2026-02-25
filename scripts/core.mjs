import { cardFields } from './project.mjs'
// The record core shared by the OctoLab hubs: the release fields
// and the project fields.
// Pure functions of a snapshot: the API answers about the repository and
// the release of the tag, and the files at the tag. Written from the text
// of the shared rules; the reference tools are neither ported nor imported.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Definitions.

// The Unicode White_Space characters. JavaScript's \s is
// wider (U+FEFF) and narrower (U+0085), so the set is written out.
const WS = '\\t\\n\\v\\f\\r \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000'
const WS_RE = new RegExp(`[${WS}]`, 'u')
const WS_RUN = new RegExp(`[${WS}]+`, 'gu')
const WS_EDGES = new RegExp(`^[${WS}]+|[${WS}]+$`, 'gu')
const ONLY_WS = new RegExp(`^[${WS}]*$`, 'u')
// \s of the expressions of the shared rules is exactly [\t\n\f\r ].
const S = '[\\t\\n\\f\\r ]'
const NS = '[^\\t\\n\\f\\r ]'

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const CC = /\p{Cc}/u

const trim = (s) => s.replace(WS_EDGES, '')
const collapse = (s) => trim(s.replace(WS_RUN, ' '))
const isWS = (ch) => WS_RE.test(ch)
const codePoints = (s) => Array.from(s)
const length = (s) => codePoints(s).length

// ASCII-only case-insensitive pattern of a word: `div` → `[dD][iI][vV]`.
// The flag `i` of JavaScript is avoided: the shared rules fold only A–Z.
const ci = (word) => word.replace(/[A-Za-z]/g, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`)
// ASCII-only lowercase, for comparisons of names and words.
const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())

// A line string: non-empty, no white space at the edges, no two spaces in a
// row, no white space but U+0020, no character of category Cc.
export function isLine(value) {
  if (typeof value !== 'string' || value === '') return false
  if (isWS(codePoints(value)[0]) || isWS(codePoints(value).at(-1))) return false
  if (value.includes('  ')) return false
  for (const ch of value) {
    if (ch !== ' ' && isWS(ch)) return false
    if (CC.test(ch)) return false
  }
  return true
}

// An https-URL: https://, a host name, an optional port, a path of plain
// characters; no quotes, angle brackets, backslash, spaces or user info.
const LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'
const URL_RE = new RegExp(
  `^https://${LABEL}(?:\\.${LABEL})*(?::[0-9]{1,5})?(?:[/?#][A-Za-z0-9\\-._~!$&()*+,;=:@%/?#]*)?$`,
)
export const isURL = (value) => typeof value === 'string' && URL_RE.test(value)

// An emoji token: 1 to 8 code points, none of them ASCII or of the
// categories L, N, Z, Cc.
const NOT_EMOJI = /[\u0000-\u007F\p{L}\p{N}\p{Z}\p{Cc}]/u
export function isEmoji(token) {
  const points = codePoints(token)
  return points.length >= 1 && points.length <= 8 && !points.some((ch) => NOT_EMOJI.test(ch))
}

// The first token: the characters before the first white-space character.
function firstToken(s) {
  const points = codePoints(s)
  const end = points.findIndex(isWS)
  return end < 0 ? s : points.slice(0, end).join('')
}

const diag = (field, cls, code, detail) =>
  detail === undefined ? { field, class: cls, code } : { field, class: cls, code, detail }
const warning = (field, code, detail) => diag(field, 'warning', code, detail)
const formError = (field, code, detail) => diag(field, 'form-error', code, detail)

// Identity and release.

// The tag in links.release: every UTF-8 byte but A–Z a–z 0–9 . _ ~ - / as %XX.
export function releaseLink(repository, tag) {
  let encoded = ''
  for (const byte of new TextEncoder().encode(tag)) {
    const ch = String.fromCharCode(byte)
    encoded += /[A-Za-z0-9._~\-/]/.test(ch) ? ch : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`
  }
  return `https://github.com/${repository}/releases/tag/${encoded}`
}

// published_at in UTC, YYYY-MM-DDTHH:MM:SSZ, fractions of a second dropped.
export function utcSeconds(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/.exec(value)
  if (!m) throw new Error(`published_at is not RFC 3339: ${value}`)
  const [, y, mo, d, h, mi, s, z, sign, oh, om] = m
  let time = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)
  if (!z) time -= (sign === '-' ? -1 : 1) * (+oh * 60 + +om) * 60000
  return new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

// core.slogan(tag, name): the release name → slogan.
export function slogan(tag, name) {
  const value = sloganValue(tag, name)
  return { slogan: value, diagnostics: value === null ? [warning('slogan', 'no-slogan')] : [] }
}

function sloganValue(tag, name) {
  if (typeof name !== 'string' || typeof tag !== 'string') return null
  const prefix = `${tag} — `
  const trimmed = trim(name)
  if (!trimmed.startsWith(prefix)) return null
  let text = trimmed.slice(prefix.length)
  if (text.endsWith('.') && !text.endsWith('..')) text = text.slice(0, -1)
  const n = length(text)
  return isLine(text) && n >= 1 && n <= 48 ? text : null
}

// core.release_fields(repository, release): tag, sha, published_at, slogan,
// links.release. release is null when there is no version; published_at and
// name are null for a tag without a GitHub release.
export function releaseFields(repository, release) {
  if (!release) {
    return { tag: null, sha: null, published_at: null, slogan: null, links: { release: null }, diagnostics: [] }
  }
  const { tag_name: tag, sha } = release
  if (release.published_at === null || release.published_at === undefined) {
    return {
      tag,
      sha,
      published_at: null,
      slogan: null,
      links: { release: null },
      diagnostics: [warning('published_at', 'no-release')],
    }
  }
  const s = slogan(tag, release.name)
  return {
    tag,
    sha,
    published_at: utcSeconds(release.published_at),
    slogan: s.slogan,
    links: { release: releaseLink(repository, tag) },
    diagnostics: s.diagnostics,
  }
}

// core.describe(description) → project.emoji, project.about.
export function describe(description) {
  const text = typeof description === 'string' ? trim(description) : ''
  if (text === '') {
    return {
      emoji: null,
      about: null,
      diagnostics: [warning('project.emoji', 'no-emoji'), warning('project.about', 'empty')],
    }
  }
  const token = firstToken(text)
  let emoji = null
  let rest = text
  if (token.length < text.length && isEmoji(token)) {
    emoji = token
    rest = text.slice(token.length)
  }
  let about = collapse(rest)
  const diagnostics = []
  if (emoji === null) diagnostics.push(warning('project.emoji', 'no-emoji'))
  if (!isLine(about)) {
    about = null
    diagnostics.push(warning('project.about', 'not-a-line'))
  }
  return { emoji, about, diagnostics }
}

// core.homepage(value) → project.url.
export function homepage(value) {
  const text = typeof value === 'string' ? trim(value) : ''
  if (text === '') return { url: null, diagnostics: [] }
  if (isURL(text)) return { url: text, diagnostics: [] }
  return { url: null, diagnostics: [warning('project.url', 'not-a-url')] }
}

// core.license_id(license) → project.license.
export function licenseId(license) {
  const id = license?.spdx_id
  return { license: typeof id === 'string' && id !== 'NOASSERTION' ? id : null }
}

// Archived, fork, upstream.
export function flags(repo) {
  const fork = repo.fork === true
  return {
    archived: repo.archived === true,
    fork,
    upstream: fork ? (repo.parent?.full_name ?? null) : null,
  }
}

// The axes: core.axes(topics, is_template) →
// kind, theme, family, status. An axis is declared by a topic
// `<axis>--<value>`; the prefixes are reserved, the values are open. The
// dictionaries below only inform: check names a value outside them, without
// a warning.
export const DICTIONARIES = {
  kind: ['cli', 'app', 'action', 'service', 'library', 'research', 'catalog', 'template', 'site'],
  theme: ['agents', 'dev-workflow', 'knowledge', 'productivity', 'go-toolkit', 'platform'],
  family: ['octolab', 'tact', 'sparkle', 'hugs', 'lifeos'],
  status: ['active', 'experimental', 'legacy'],
}

export const AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function axes(topics, isTemplate) {
  const result = {}
  const diagnostics = []
  for (const axis of ['kind', 'theme', 'family', 'status']) {
    const prefix = `${axis}--`
    const values = (topics ?? []).filter((t) => t.startsWith(prefix)).map((t) => t.slice(prefix.length))
    const field = `project.${axis}`
    let value = null
    let error = null
    if (values.length === 0) {
      if (axis === 'kind') {
        if (isTemplate) value = 'template'
        else diagnostics.push(warning(field, 'no-declaration'))
      } else if (axis === 'theme') {
        diagnostics.push(warning(field, 'no-declaration'))
      } else if (axis === 'status') {
        value = 'active'
      }
    } else if (values.length > 1) {
      error = 'multiple-values'
    } else if (values[0] === '') {
      error = 'empty-value'
    } else if (!AXIS_VALUE.test(values[0])) {
      error = 'invalid-value'
    } else if (axis === 'kind' && values[0] === 'template' && !isTemplate) {
      error = 'template-without-flag'
    } else if (axis === 'kind' && values[0] !== 'template' && isTemplate) {
      error = 'kind-against-template-flag'
    } else if (axis === 'status' && values[0] === 'archived') {
      // The Archived flag declares an archive, not the axis.
      error = 'archived-is-a-flag'
    } else {
      value = values[0]
    }
    if (error) diagnostics.push(formError(field, error, values.join(',')))
    result[axis] = value
  }
  return { ...result, diagnostics }
}

// outsideDictionary lists the axes whose value is not in the dictionary of
// today: information for check, neither a warning nor an error.
export function outsideDictionary(values) {
  return Object.keys(DICTIONARIES)
    .filter((axis) => values[axis] != null && !DICTIONARIES[axis].includes(values[axis]))
    .map((axis) => ({ axis, value: values[axis] }))
}

// README → project.title, project.description.

// core.decode_readme(bytes): UTF-8 with WHATWG replacement, a leading U+FEFF
// dropped, CRLF and CR turned into LF. TextDecoder drops the leading BOM.
export function decodeReadme(bytes) {
  if (bytes === null || bytes === undefined) return null
  const text = new TextDecoder('utf-8').decode(bytes)
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

const s3 = (x) => x.replace(/^ {1,3}/, '')

function expanded(line) {
  let y = s3(line)
  if (!y.startsWith('>')) return y
  while (y.startsWith('>')) {
    y = y.slice(1)
    if (y.startsWith(' ')) y = y.slice(1)
  }
  return s3(y)
}

const BLOCK_NAMES = [
  'address', 'article', 'aside', 'blockquote', 'center', 'details', 'dialog', 'div', 'dl', 'fieldset',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol',
  'p', 'pre', 'section', 'summary', 'table', 'ul',
]
const INLINE_NAMES = [
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'img', 'ins',
  'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'tt', 'u', 'var', 'wbr',
]
const REMOVED_NAMES = ['sup', 'sub', 'picture', 'svg', 'style', 'script']

// A block name opens an HTML block in any ASCII case.
const HTML_BLOCK_RE = new RegExp(`^</?(?:${BLOCK_NAMES.map(ci).join('|')})(?:[\\t\\n\\f\\r />]|$)`)
// Names of one letter match only in lowercase.
const KNOWN_TAG_RE = new RegExp(
  `</?(?:${[...BLOCK_NAMES, ...INLINE_NAMES].map((n) => (n.length === 1 ? n : ci(n))).join('|')})(?:${S}[^<>]*)?/?>`,
  'g',
)
const REMOVED_RE = (() => {
  const names = REMOVED_NAMES.map(ci).join('|')
  return new RegExp(`<(?:${names})(?:${S}[^>]*)?>[\\s\\S]*?</(?:${names})${S}*>`, 'g')
})()

const IMAGE_RE = /!\[[^\]]*\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])?/g
const NOTE_RE = /\[\^[^\]]*\]/g
const LINK_RE = /\[([^[\]]*)\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g
const AUTOLINK_RE = /<(https?:\/\/[^\t\n\f\r <>]*)>/g
const COMMENT_RE = /<!--[\s\S]*?-->/g

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–',
  hellip: '…', copy: '©', reg: '®', trade: '™',
}
const ENTITY_RE = /&(?:([A-Za-z]+)|#([0-9]+)|#[xX]([0-9A-Fa-f]+));/g

function unescapeEntities(s) {
  return s.replace(ENTITY_RE, (whole, name, dec, hex) => {
    if (name !== undefined) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : whole
    const digits = dec ?? hex
    const n = digits.replace(/^0+/, '').length > 8 ? Infinity : parseInt(digits, dec !== undefined ? 10 : 16)
    if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return whole
    return String.fromCodePoint(n)
  })
}

// Emphasis, by code points.
function dropEmphasis(s) {
  const points = codePoints(s.replace(/`/g, '').replace(/~~/g, ''))
  const isSpace = (i) => i < 0 || i >= points.length || isWS(points[i])
  const isLetterOrDigit = (i) => i >= 0 && i < points.length && LETTER_OR_DIGIT.test(points[i])
  return points
    .filter((ch, i) => {
      if (ch === '*') return isSpace(i - 1) && isSpace(i + 1)
      if (ch === '_') return isLetterOrDigit(i - 1) && isLetterOrDigit(i + 1)
      return true
    })
    .join('')
}

// The function clean of the README rules, its steps in order.
export function clean(text) {
  let s = text.replace(IMAGE_RE, '')
  s = s.replace(NOTE_RE, '')
  for (let next = s.replace(LINK_RE, '$1'); next !== s; next = s.replace(LINK_RE, '$1')) s = next
  s = s.replace(AUTOLINK_RE, '$1')
  s = s.replace(COMMENT_RE, '')
  s = s.replace(REMOVED_RE, '')
  s = s.replace(KNOWN_TAG_RE, '')
  s = unescapeEntities(s)
  s = dropEmphasis(s)
  return collapse(s)
}

const GENERIC_TITLES = ['tool', 'service', 'module', 'library', 'template', 'project']
const HEADING_RE = /^#[ \t]+([^\n]*)$/
const SCOPE_END_RE = /^#{1,6}(?:[ \t]|$)/
const UNDERLINE_RE = /^(?:=+|-+)[ \t]*$/
const LIST_RE = /^(?:[-*+]|[0-9]{1,9}[.)])(?:[ \t]|$)/
const TABLE_ROW_RE = /^[-|: \t]+$/
const DEFINITION_RE = new RegExp(`^\\[[^\\]]+\\]:[ \\t]*${NS}`)

// Every line: its kind (text, code, comment) by the README rules, comments
// and fences not nested: whatever opened first holds.
function classify(lines) {
  const kinds = []
  let fence = null
  let comment = false
  for (const line of lines) {
    if (fence) {
      kinds.push('code')
      const y = expanded(line)
      let n = 0
      while (y[n] === fence.char) n++
      if (n >= fence.count && ONLY_WS.test(y.slice(n))) fence = null
      continue
    }
    if (comment) {
      kinds.push('comment')
      if (line.includes('-->')) comment = false
      continue
    }
    if (s3(line).startsWith('<!--')) {
      kinds.push('comment')
      if (!line.includes('-->')) comment = true
      continue
    }
    const y = expanded(line)
    const open = /^(`{3,})[^`]*$/.exec(y) ?? /^(~{3,})/.exec(y)
    if (open) {
      fence = { char: open[1][0], count: open[1].length }
      kinds.push('code')
      continue
    }
    kinds.push('text')
  }
  return kinds
}

function headingText(raw) {
  let text = trim(raw)
  text = /^#+$/.test(text) ? '' : text.replace(/[ \t]#+$/, '')
  return trim(text)
}

function titleOf(text) {
  let title = clean(text)
  const token = firstToken(title)
  if (token !== '' && isEmoji(token)) title = trim(title.slice(token.length))
  if (title === '') return { title: null, diagnostic: warning('project.title', 'empty-heading') }
  if (GENERIC_TITLES.includes(asciiLower(title))) return { title: null, diagnostic: warning('project.title', 'generic-title') }
  if (!isLine(title)) return { title: null, diagnostic: warning('project.title', 'not-a-line') }
  return { title, diagnostic: null }
}

const isQuote = (line) => s3(line).startsWith('>')
const isIndented = (line) => line.startsWith('    ') || line.startsWith('\t')

// Is a block whole in emphasis: the joined text starts and ends with the
// same marker, is longer than two markers, and has no marker between them.
function isEmphasized(joined) {
  for (const marker of ['**', '__', '*', '_']) {
    if (!joined.startsWith(marker) || !joined.endsWith(marker)) continue
    const n = marker.length
    if (length(joined) <= 2 * n) return false
    return !joined.slice(n, -n).includes(marker)
  }
  return false
}

function skipped(block, joined) {
  const first = s3(block[0])
  if (isIndented(block[0])) return true
  if (HTML_BLOCK_RE.test(first)) return true
  if (LIST_RE.test(first)) return true
  if (first.startsWith('|') || (block.length > 1 && TABLE_ROW_RE.test(s3(block[1])))) return true
  if (block.every((line) => DEFINITION_RE.test(s3(line)))) return true
  if (isEmphasized(joined)) return true
  return !LETTER_OR_DIGIT.test(clean(joined))
}

function descriptionOf(lines, kinds, start) {
  let end = lines.length
  for (let i = start; i < lines.length; i++) {
    if (kinds[i] === 'text' && SCOPE_END_RE.test(expanded(lines[i]))) {
      end = i
      break
    }
  }
  const blocks = []
  let block = []
  for (let i = start; i < end; i++) {
    const line = lines[i]
    if (kinds[i] !== 'text' || ONLY_WS.test(line) || isQuote(line)) {
      if (block.length) blocks.push(block)
      block = []
    } else {
      block.push(line)
    }
  }
  if (block.length) blocks.push(block)
  for (const b of blocks) {
    if (b.slice(1).some((line) => UNDERLINE_RE.test(s3(line)))) break
    const joined = trim(b.join(' '))
    if (skipped(b, joined)) continue
    const description = clean(joined)
    if (length(description) > 400) return { description: null, diagnostic: warning('project.description', 'too-long') }
    if (!isLine(description)) return { description: null, diagnostic: warning('project.description', 'not-a-line') }
    return { description, diagnostic: null }
  }
  return { description: null, diagnostic: warning('project.description', 'no-paragraph') }
}

// core.readme(text): text is the decoded README, or null without the file.
export function readme(text) {
  if (text === null || text === undefined) {
    return {
      title: null,
      description: null,
      diagnostics: [warning('project.title', 'no-readme'), warning('project.description', 'no-readme')],
    }
  }
  const lines = text.split('\n')
  const kinds = classify(lines)
  let heading = -1
  let match = null
  for (let i = 0; i < lines.length; i++) {
    if (kinds[i] !== 'text') continue
    match = HEADING_RE.exec(expanded(lines[i]))
    if (match) {
      heading = i
      break
    }
  }
  if (heading < 0) {
    return {
      title: null,
      description: null,
      diagnostics: [warning('project.title', 'no-heading'), warning('project.description', 'no-heading')],
    }
  }
  const t = titleOf(headingText(match[1]))
  const d = descriptionOf(lines, kinds, heading + 1)
  return {
    title: t.title,
    description: d.description,
    diagnostics: [t.diagnostic, d.diagnostic].filter(Boolean),
  }
}

// core.thumb(bytes) → thumb.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const THUMB_SIZES = ['2400x1260', '1200x630']
const THUMB_LIMIT = 2097152

export function thumb(bytes) {
  if (bytes === null || bytes === undefined) return { thumb: null, diagnostics: [warning('thumb', 'no-file')] }
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const bad = (code, detail) => ({ thumb: null, diagnostics: [formError('thumb', code, detail)] })
  if (b.length < 24 || PNG_SIGNATURE.some((v, i) => b[i] !== v) || b.toString('latin1', 12, 16) !== 'IHDR') {
    return bad('not-png')
  }
  const size = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
  if (!THUMB_SIZES.includes(size)) return bad('wrong-size', size)
  if (b.length > THUMB_LIMIT) return bad('too-large', `${b.length} bytes`)
  return { thumb: 'thumb.png', diagnostics: [] }
}

// The media fields a channel carries.
export const CHANNEL_MEDIA = {
  vanity: ['thumb'],
  skills: ['thumb'],
  'homebrew-tap': ['thumb', 'icon'],
  install: ['icon'],
}

// core.for_channel({core, diagnostics}, channel): drops the media fields the
// channel does not carry from the core and from the diagnostics.
export function forChannel({ core, diagnostics }, channel) {
  const carried = CHANNEL_MEDIA[channel]
  if (!carried) throw new Error(`unknown channel: ${channel}`)
  const dropped = ['thumb', 'icon'].filter((field) => !carried.includes(field))
  const out = { ...core }
  for (const field of dropped) delete out[field]
  return { core: out, diagnostics: diagnostics.filter((d) => !dropped.includes(d.field)) }
}

// The core of one snapshot: input is { repo, release, readme, thumb } as the
// GitHub API and the files at the tag give it; readme and thumb are the
// bytes of README.md and docs/public/thumb.png, or null without the file.
export function buildCore(input, { channel = 'skills' } = {}) {
  const carried = CHANNEL_MEDIA[channel]
  if (!carried) throw new Error(`unknown channel: ${channel}`)
  if (carried.includes('icon')) throw new Error(`channel ${channel} carries icon, which this package does not build`)
  const { repo, release } = input
  const rel = releaseFields(repo.full_name, release ?? null)
  const desc = describe(repo.description ?? null)
  const site = homepage(repo.homepage ?? null)
  const axesOf = axes(repo.topics ?? [], repo.is_template === true)
  const doc = readme(decodeReadme(input.readme ?? null))
  const media = thumb(input.thumb ?? null)
  const core = {
    repository_id: repo.id,
    repository: repo.full_name,
    tag: rel.tag,
    sha: rel.sha,
    published_at: rel.published_at,
    slogan: rel.slogan,
    links: { release: rel.links.release },
    project: {
      title: doc.title,
      about: desc.about,
      description: doc.description,
      emoji: desc.emoji,
      url: site.url,
      kind: axesOf.kind,
      theme: axesOf.theme,
      family: axesOf.family,
      status: axesOf.status,
      ...flags(repo),
      license: licenseId(repo.license).license,
    },
    thumb: media.thumb,
  }
  const diagnostics = [
    ...rel.diagnostics,
    ...desc.diagnostics,
    ...site.diagnostics,
    ...axesOf.diagnostics,
    ...doc.diagnostics,
    ...media.diagnostics,
  ]
  Object.assign(core.project, cardFields(core.project, repo.topics, input.guideFile, input.previewGuide, diagnostics))
  return forChannel({ core, diagnostics }, channel)
}

// The core of a snapshot directory: repo.json, release.json, README.md and
// thumb.png (the file docs/public/thumb.png at the snapshot's ref).
export function coreFromSnapshot(dir, { channel = 'skills' } = {}) {
  const json = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const file = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name)) : null)
  return buildCore(
    { repo: json('repo.json'), release: json('release.json'), readme: file('README.md'), thumb: file('thumb.png') },
    { channel },
  )
}
