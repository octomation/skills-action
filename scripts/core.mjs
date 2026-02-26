// Hugs owns the project fields. Skills adds release facts, media and inventory.
import {
  DICTIONARIES, decodeReadme as decode, formError, isLine,
  length, licenseId as spdx, projectCard, trim, warning,
} from '@octolab/hugs'
export {
  AXIS_VALUE, DICTIONARIES, axes, clean, describe, homepage, isEmoji, isLine, isUrl as isURL, readme,
} from '@octolab/hugs'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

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


export function decodeReadme(bytes) {
  return bytes == null ? null : decode(bytes)
}

export function licenseId(license) {
  return { license: typeof license?.spdx_id === 'string' ? spdx(license) : null }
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
// outsideDictionary lists the axes whose value is not in the dictionary of
// today: information for check, neither a warning nor an error.
export function outsideDictionary(values) {
  return Object.keys(DICTIONARIES)
    .filter((axis) => values[axis] != null && !DICTIONARIES[axis].includes(values[axis]))
    .map((axis) => ({ axis, value: values[axis] }))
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

// The core of one snapshot: input is { repo, release, readme, thumb } as the
// GitHub API and the files at the tag give it; readme and thumb are the
// bytes of README.md and docs/public/thumb.png, or null without the file.
export function buildCore(input) {
  const { repo, release } = input
  const rel = releaseFields(repo.full_name, release ?? null)
  const { project, diagnostics: notes } = projectCard({ ...repo, is_template: repo.is_template === true }, {
    readme: input.readme == null ? null : decode(input.readme),
    guideFile: input.guideFile,
    previewGuide: input.previewGuide,
  })
  const { title, about, description, emoji, url, kind, theme, family, status, series, guides } = project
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
      title, about, description, emoji, url, kind, theme, family, status,
      ...flags(repo),
      license: typeof repo.license?.spdx_id === 'string' ? project.license : null,
      ...(series !== undefined && { series }),
      ...(guides !== undefined && { guides }),
    },
    thumb: media.thumb,
  }
  const metadata = new Set(['project.emoji', 'project.about', 'project.url'])
  const diagnostics = [
    ...rel.diagnostics,
    ...notes.filter(({ field }) => metadata.has(field)),
    ...notes.filter(({ field, code }) => !metadata.has(field) && code !== 'invalid-declaration'),
    ...media.diagnostics,
    ...notes.filter((d) => d.code === 'invalid-declaration'),
  ]
  return { core, diagnostics }
}

// The core of a snapshot directory: repo.json, release.json, README.md and
// thumb.png (the file docs/public/thumb.png at the snapshot's ref).
export function coreFromSnapshot(dir) {
  const json = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const file = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name)) : null)
  return buildCore(
    { repo: json('repo.json'), release: json('release.json'), readme: file('README.md'), thumb: file('thumb.png') },
  )
}
