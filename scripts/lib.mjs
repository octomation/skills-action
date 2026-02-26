// Shared helpers for the octolab/skills catalog: the registry, skill
// frontmatter, versions and compatibility ranges, payload digests, and the
// files generated from them. No npm dependencies; Node 22 or later.

import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MARKETPLACE = '.claude-plugin/marketplace.json'
export const PLUGINS = 'plugins'

// The package and its version, as records and provenance.json name it: the
// version of package.json, so the value does not depend on how a workflow
// pins the action (a tag, a branch or a commit).
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
export const PUBLISHER = `octomation/skills-action@v${VERSION}`
export const PROVENANCE_SCHEMA = 1
export const DIGEST_ALGORITHM = 'octolab-skill-sha256-v1'

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
// The regular expression from semver.org, without build metadata, which a
// release version doesn't need.
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/

// isMain reports whether the module at url is the script node was started
// with. Compared as real paths: a file:// URL built from argv by hand breaks on
// spaces, non-ASCII and symlinked install paths, and the script then silently
// does nothing.
export function isMain(url) {
  // In the CLI bundle all commands share one URL. Only the dispatcher runs them.
  if (typeof HUGS_BUNDLED !== 'undefined' && HUGS_BUNDLED) return false
  if (!process.argv[1]) return false
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url))
  } catch {
    return false
  }
}

// --- registry -----------------------------------------------------------------

export function readJSON(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function formatJSON(value) {
  return JSON.stringify(value, null, 2) + '\n'
}

// isRelativePath reports whether path stays inside the repository.
export function isRelativePath(path) {
  return typeof path === 'string' && path !== '' && !path.startsWith('/') && !path.split('/').includes('..')
}

// isRepository reports whether name looks like a GitHub owner/repo, neither
// part only dots.
export function isRepository(name) {
  return typeof name === 'string' && /^[\w.-]+\/[\w.-]+$/.test(name) && !name.split('/').some((p) => /^\.+$/.test(p))
}

// isSkillName reports whether name may name a skill: kebab-case, at most 64
// characters, not only digits (an integer-like key would move to the front
// of a JSON object and break the main-first order of provenance.json).
export function isSkillName(name) {
  return typeof name === 'string' && NAME.test(name) && name.length <= 64 && !/^\d+$/.test(name)
}

// provenanceSkills reads the skills a provenance record published, as a map
// from name to { path, digest } in recorded order. A record without `skills`,
// written by v0.1 or for a single-skill tool, holds the main skill only.
export function provenanceSkills(record) {
  if (record.skills !== undefined) {
    if (!record.skills || typeof record.skills !== 'object' || Array.isArray(record.skills)) {
      throw new Error('provenance.json: skills must be a map from skill name to { path, digest }')
    }
    return new Map(Object.entries(record.skills).map(([n, s]) => [n, { path: s?.path, digest: s?.digest }]))
  }
  return new Map([[record.tool, { path: record.source?.path, digest: record.digest?.value }]])
}

// recordedSkills reads the skills that the provenance record of tool lists, as
// [name, { path, digest }] in recorded order, and refuses what a publisher
// never writes: a name that can't name a skill, a path that leaves the tool's
// repository, a record without the main skill. Messages name the file in the
// catalog. Digests are not checked here: their readers hash the files.
export function recordedSkills(record, tool) {
  const at = `${PLUGINS}/${tool}/provenance.json`
  if (record === null || record === undefined) throw new Error(`${at}: must be a JSON object`)
  let list
  try {
    list = [...provenanceSkills(record)]
  } catch (err) {
    throw new Error(`${PLUGINS}/${tool}/${err.message}`)
  }
  for (const [n, { path }] of list) {
    if (!isSkillName(n)) throw new Error(`${at}: ${JSON.stringify(n)} is not a skill name`)
    if (!isRelativePath(path)) throw new Error(`${at}: skill ${n} has a path outside the repository`)
  }
  if (!list.some(([n]) => n === tool)) throw new Error(`${at} does not list the main skill ${tool}`)
  return list
}

// --- frontmatter ----------------------------------------------------------------

export { parseFrontmatter } from '../schema/frontmatter.mjs'
import { parseFrontmatter } from '../schema/frontmatter.mjs'

// --- versions -------------------------------------------------------------------

export function parseVersion(v) {
  const m = SEMVER.exec(String(v).replace(/^v/, ''))
  if (!m) return null
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [] }
}

export function compareVersions(a, b) {
  const x = typeof a === 'string' ? parseVersion(a) : a
  const y = typeof b === 'string' ? parseVersion(b) : b
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1
  if (!x.pre.length || !y.pre.length) return Math.sign(y.pre.length - x.pre.length)
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === undefined) return -1
    if (y.pre[i] === undefined) return 1
    const [p, q] = [x.pre[i], y.pre[i]]
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)]
    if (p === q) continue
    if (np && nq) return +p < +q ? -1 : 1
    if (np !== nq) return np ? -1 : 1
    return p < q ? -1 : 1
  }
  return 0
}

// defaultRange is the OctoLab compatibility policy: a skill written for X.Y.Z
// covers binaries from X.Y.Z up to the next breaking release. Before 1.0 a
// minor release is breaking; 0.0.z and prereleases match exactly.
export function defaultRange(version) {
  const v = parseVersion(version)
  if (!v) throw new Error(`not a version: ${version}`)
  const base = `${v.major}.${v.minor}.${v.patch}`
  if (v.pre.length || (v.major === 0 && v.minor === 0)) return `=${version}`
  if (v.major === 0) return `>=${base} <0.${v.minor + 1}.0`
  return `>=${base} <${v.major + 1}.0.0`
}

// parseRange accepts space-separated comparators (=, >=, >, <=, <), all of
// which must hold.
export function parseRange(range) {
  const parts = String(range).trim().split(/\s+/)
  if (!parts[0]) return null
  const out = []
  for (const p of parts) {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(p)
    if (!m || !parseVersion(m[2])) return null
    out.push({ op: m[1] || '=', version: m[2] })
  }
  return out
}

// satisfies follows npm's rule for prereleases: a prerelease matches only a
// range that names a prerelease of the same major.minor.patch.
export function satisfies(version, range) {
  const comparators = typeof range === 'string' ? parseRange(range) : range
  const v = parseVersion(version)
  if (!comparators || !v) return false
  if (v.pre.length) {
    const same = comparators.some(({ version: bound }) => {
      const b = parseVersion(bound)
      return b.pre.length && b.major === v.major && b.minor === v.minor && b.patch === v.patch
    })
    if (!same) return false
  }
  return comparators.every(({ op, version: bound }) => {
    const c = compareVersions(version, bound)
    return { '=': c === 0, '>=': c >= 0, '>': c > 0, '<=': c <= 0, '<': c < 0 }[op]
  })
}

// checkRange enforces the compatibility policy on a declared range: it starts
// at the release itself and ends no later than the next breaking release.
// Narrower is allowed, wider is not.
export function checkRange(version, range) {
  const comparators = parseRange(range)
  if (!comparators) return 'must be a version range'
  if (comparators.length === 1 && comparators[0].op === '=' && comparators[0].version === version) return null
  const stable = !parseVersion(version).pre.length
  if (stable && comparators.some((c) => parseVersion(c.version).pre.length)) {
    return 'must not name prereleases for a stable release'
  }
  const def = parseRange(defaultRange(version))
  if (def.length === 1) {
    return comparators.length === 1 && comparators[0].op === '=' && comparators[0].version === version
      ? null
      : `must be ${defaultRange(version)}`
  }
  const lower = comparators.filter((c) => c.op === '>=')
  const upper = comparators.filter((c) => c.op === '<')
  if (comparators.length !== 2 || lower.length !== 1 || upper.length !== 1) return 'must look like ">=X.Y.Z <A.B.C"'
  if (lower[0].version !== version) return `must start at the release: >=${version}`
  const limit = def.find((c) => c.op === '<').version
  if (compareVersions(upper[0].version, version) <= 0 || compareVersions(upper[0].version, limit) > 0) {
    return `must end after ${version} and no later than <${limit}`
  }
  return null
}

// --- skill payload --------------------------------------------------------------

// listFiles returns the payload's files as sorted POSIX paths relative to dir.
// Symbolic links and dotfiles are errors: they don't survive every channel
// and dotfiles are reserved for installers' ownership markers.
export function listFiles(dir, prefix = '') {
  const files = []
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.name.startsWith('.')) throw new Error(`${rel}: dotfiles are not allowed in a skill`)
    const st = lstatSync(join(dir, rel))
    if (st.isSymbolicLink()) throw new Error(`${rel}: symbolic links are not allowed in a skill`)
    if (st.isDirectory()) files.push(...listFiles(dir, rel))
    else if (st.isFile()) files.push(rel)
    else throw new Error(`${rel}: unsupported file type`)
  }
  return files.sort(byBytes)
}

function byBytes(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b))
}

// digestFiles hashes [path, bytes] pairs: for every file in byte order of its
// path, sha256 takes path, NUL, decimal size, NUL, contents. Installers and
// `<tool> skill info` must use the same definition.
export function digestFiles(entries) {
  const hash = createHash('sha256')
  for (const [path, bytes] of [...entries].sort(([a], [b]) => byBytes(a, b))) {
    hash.update(path)
    hash.update('\0')
    hash.update(String(bytes.length))
    hash.update('\0')
    hash.update(bytes)
  }
  return `sha256:${hash.digest('hex')}`
}

export function digestDir(dir) {
  return digestFiles(listFiles(dir).map((rel) => [rel, readFileSync(join(dir, rel))]))
}

// checkSkill validates a skill directory against the Agent Skills spec and the
// OctoLab metadata contract. files maps relative paths to contents.
// name is the skill's own name, the tool for the main skill.
export function checkSkill(tool, files, name = tool) {
  const errors = []
  const text = files.get('SKILL.md')
  if (text === undefined) return { errors: ['SKILL.md: missing'] }
  let fm
  try {
    fm = parseFrontmatter(text.toString('utf8'))
  } catch (err) {
    return { errors: [`SKILL.md: ${err.message}`] }
  }
  const d = fm.data
  if (d.name !== name) errors.push(`SKILL.md name: must be ${name}`)
  if (typeof d.description !== 'string' || !d.description.trim() || d.description.length > 1024) {
    errors.push('SKILL.md description: required, at most 1024 characters')
  }
  if (d.compatibility !== undefined && (typeof d.compatibility !== 'string' || d.compatibility.length > 500)) {
    errors.push('SKILL.md compatibility: at most 500 characters')
  }
  const meta = d.metadata
  if (!meta || typeof meta !== 'object') {
    errors.push('SKILL.md metadata: required')
    return { errors, frontmatter: d }
  }
  for (const [k, v] of Object.entries(meta)) {
    if (typeof v !== 'string') errors.push(`SKILL.md metadata.${k}: must be a string`)
  }
  if (meta.tool !== tool) errors.push(`SKILL.md metadata.tool: must be ${tool}`)
  if (!parseVersion(meta.version || '')) errors.push('SKILL.md metadata.version: must be a semantic version')
  const range = meta['tool-version-range'] || ''
  if (!range) errors.push('SKILL.md metadata.tool-version-range: required')
  else if (!/^[\x21-\x7e]+(?: [\x21-\x7e]+)*$/.test(range)) {
    // The record holds the range as one line (#Line of schema/inventory.cue).
    errors.push('SKILL.md metadata.tool-version-range: separate the comparators with one space, no spaces at the ends')
  } else if (parseVersion(meta.version || '')) {
    const problem = checkRange(meta.version, range)
    if (problem) errors.push(`SKILL.md metadata.tool-version-range: ${problem}`)
  }
  for (const [rel, bytes] of files) {
    if (!rel.endsWith('.md')) continue
    for (const [, target] of bytes.toString('utf8').matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue
      const path = posix.normalize(posix.join(posix.dirname(rel), target.split('#')[0]))
      if (path.startsWith('..') || path.startsWith('/')) errors.push(`${rel}: link leaves the skill: ${target}`)
      else if (!files.has(path) && ![...files.keys()].some((f) => f.startsWith(path + '/'))) {
        errors.push(`${rel}: broken link: ${target}`)
      }
    }
  }
  return { errors, frontmatter: d }
}

// --- generated files ------------------------------------------------------------

// provenanceRecord describes a publication. skills is [{ name, path, digest }]
// with the main skill first; `source.path` and `digest` stay those of the main
// skill, and a single-skill record has no `skills` key, as in v0.1.
export function provenanceRecord({ tool, version, repository, tag, commit, skills, publisher }) {
  const main = skills[0]
  return {
    schema: PROVENANCE_SCHEMA,
    tool,
    version,
    source: { repository, tag, commit, path: main.path },
    digest: { algorithm: DIGEST_ALGORITHM, value: main.digest },
    ...(skills.length > 1
      ? { skills: Object.fromEntries(skills.map((s) => [s.name, { path: s.path, digest: s.digest }])) }
      : {}),
    publisher,
  }
}

export function catalogTag(tool, version) {
  return `${tool}--v${version}`
}

// published lists the tools of a hub checkout: plugins/<tool>/ with a
// provenance.json.
export function published(root) {
  const dir = join(root, PLUGINS)
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'provenance.json')))
    .map((e) => e.name)
    .sort()
}
