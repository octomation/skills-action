// A source is what a command reads about one tool repository: the answer of
// the API about the repository, its tags and releases, and files at a ref.
// githubSource reads GitHub; snapshotSource reads a snapshot of the hubs'
// reference data (tests/fixtures/core/snapshots/<owner>__<name>/), so the commands run without
// network; dirSource reads a working copy on disk.
//
// The interface (every method async):
//   repo()            the repository, as GET /repos/{owner}/{repo} answers
//   resolveTag(tag)   { commit, annotated, verified, reason } or null
//   release(tag)      the GitHub release of the tag, as the API answers, or null
//   tags()            tag names, newest first as the API lists them
//   releases()        the GitHub releases, every page: { tag_name, draft, prerelease }
//   file(path, ref)   the bytes of a file at the ref, or null
//   dir(path, ref)    Map of the files under a directory at the ref: rel → bytes

import { remoteGuide, workingGuide } from '@octolab/hugs/project'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'

import { decode } from './github.mjs'

export class SourceError extends Error {}

const fail = (message) => {
  throw new SourceError(message)
}

// checkEntry refuses what a skill directory may not hold: links, dotfiles,
// submodules.
function checkEntry(path, rel, kind) {
  if (kind === 'link') fail(`${path}: symbolic links are not allowed in a skill`)
  if (rel.split('/').some((part) => part.startsWith('.'))) fail(`${path}: dotfiles are not allowed in a skill`)
  if (kind !== 'file' && kind !== 'dir') fail(`${path}: ${kind} entries (submodules) are not allowed in a skill`)
}

// githubSource reads the repository `repository` ("owner/name" or a numeric
// id) through the REST client `rest`; files go through `raw` (the raw media
// type of the Contents API) when the client has it.
export function githubSource(rest, repository, raw = null) {
  let name = typeof repository === 'string' && repository.includes('/') ? repository : null
  const byId = name ? null : String(repository)
  const repoPath = async () => {
    if (!name) name = (await source.repo()).full_name
    return `/repos/${name}`
  }
  // pages reads every page of a list of the API, 100 entries a page.
  const pages = async (path) => {
    const all = []
    for (let page = 1; ; page++) {
      const list = (await rest('GET', `${path}?per_page=100&page=${page}`)) || []
      all.push(...list)
      if (list.length < 100) return all
    }
  }
  // A release reads the declaration from a complete Git tree.
  const source = {
    guide: (commit) => remoteGuide(rest, name, commit),
    async repo() {
      const r = await rest('GET', byId && !name ? `/repositories/${byId}` : `/repos/${name}`)
      if (!r) fail(`${repository}: repository not found`)
      if (r.private) fail(`${r.full_name}: the repository is private`)
      name = r.full_name
      return r
    },
    async resolveTag(tag) {
      const base = await repoPath()
      const ref = await rest('GET', `${base}/git/ref/tags/${encodeURIComponent(tag)}`)
      if (!ref) return null
      if (ref.object.type !== 'tag') return { commit: ref.object.sha, annotated: false, verified: false, reason: 'lightweight' }
      const obj = await rest('GET', `${base}/git/tags/${ref.object.sha}`)
      if (obj.object.type !== 'commit') fail(`${tag}: must point at a commit`)
      return {
        commit: obj.object.sha,
        annotated: true,
        verified: Boolean(obj.verification?.verified),
        reason: obj.verification?.reason || 'unsigned',
      }
    },
    async release(tag) {
      return rest('GET', `${await repoPath()}/releases/tags/${encodeURIComponent(tag)}`)
    },
    async tags() {
      return (await pages(`${await repoPath()}/tags`)).map((t) => t.name)
    },
    async releases() {
      return (await pages(`${await repoPath()}/releases`)).map((r) => ({ tag_name: r.tag_name, draft: Boolean(r.draft), prerelease: Boolean(r.prerelease) }))
    },
    async file(path, ref) {
      const url = `${await repoPath()}/contents/${path}?ref=${encodeURIComponent(ref)}`
      if (raw) return raw(url)
      const res = await rest('GET', url)
      if (!res || Array.isArray(res) || res.type !== 'file') return null
      // Over 1 MB the Contents API gives no content: read the blob.
      if (res.encoding === 'none' || (res.content === '' && res.size > 0)) return decode((await rest('GET', `${await repoPath()}/git/blobs/${res.sha}`)).content)
      return decode(res.content)
    },
    async dir(path, ref) {
      const base = await repoPath()
      const tree = await rest('GET', `${base}/git/trees/${encodeURIComponent(ref)}?recursive=1`)
      if (!tree) fail(`${name}@${ref}: no such ref`)
      if (tree.truncated) fail(`${name}@${ref}: tree is too large to read`)
      const prefix = `${path}/`
      const files = new Map()
      for (const entry of tree.tree) {
        if (!entry.path.startsWith(prefix)) continue
        const rel = entry.path.slice(prefix.length)
        const kind = entry.mode === '120000' ? 'link' : entry.type === 'tree' ? 'dir' : entry.type === 'blob' ? 'file' : entry.type
        checkEntry(entry.path, rel, kind)
        if (kind === 'dir') continue
        const blob = await rest('GET', `${base}/git/blobs/${entry.sha}`)
        files.set(rel, decode(blob.content))
      }
      return files
    },
  }
  return source
}

// readTree reads the files under dir on disk, refusing what a skill may not
// hold.
export function readTree(dir, prefix = '') {
  const files = new Map()
  if (!existsSync(dir)) return files
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    const path = join(dir, entry.name)
    const kind = entry.isSymbolicLink() ? 'link' : entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other'
    checkEntry(path, rel, kind)
    if (kind === 'dir') for (const [k, v] of readTree(path, rel)) files.set(k, v)
    else files.set(rel, readFileSync(path))
  }
  return files
}

// dirSource reads the files of a working copy at `root`; the ref is ignored.
// The API part comes from `api`, another source, when given.
export function dirSource(root, api = null) {
  const need = (what) => {
    if (!api) fail(`${root}: no source of ${what} for a working copy`)
    return api
  }
  return {
    previewGuide: () => workingGuide(root),
    repo: () => need('the repository').repo(),
    resolveTag: (tag) => need('tags').resolveTag(tag),
    release: (tag) => need('releases').release(tag),
    tags: () => need('tags').tags(),
    releases: () => need('releases').releases(),
    async file(path) {
      const p = join(root, ...path.split('/'))
      return existsSync(p) && statSync(p).isFile() ? readFileSync(p) : null
    },
    async dir(path) {
      return readTree(join(root, ...path.split('/')))
    },
  }
}

// The snapshot files that stand for files of the repository at its ref.
const SNAPSHOT_FILES = {
  'README.md': 'README.md',
  'docs/public/thumb.png': 'thumb.png',
  'docs/public/icon.svg': 'icon.svg',
}

const readJSONFile = (path) => JSON.parse(readFileSync(path, 'utf8'))

// snapshotSource reads a snapshot of the package, `root` =
// fixtures/snapshots/<owner>__<name>. The main directory answers for the tag
// of its release (or for the default branch when it has none), `head/` for
// the default branch, `tags/<tag>/` for that tag. Options:
//   skills    a directory whose `<name>/` subfolders stand for skills/<name>
//             at every ref (a snapshot holds no skills)
//   overlay   topics to add to the repository (its target state)
//   thumb     a file to stand for docs/public/thumb.png at every ref
//   files     { "<path>": "<file on disk>" } more files at every ref
// A tag is verified when it is annotated: a snapshot does not record the
// signature, and the action refuses a lightweight tag anyway.
export function snapshotSource(root, { skills = null, overlay = null, thumb = null, files = {} } = {}) {
  const main = readJSONFile(join(root, 'release.json'))
  // A ref names a variant by its tag, or by its commit: the sha of a
  // release.json, or ref_sha of files.json for head/.
  const shaOf = (dir) => {
    const rel = existsSync(join(dir, 'release.json')) ? readJSONFile(join(dir, 'release.json')) : null
    const files = existsSync(join(dir, 'files.json')) ? readJSONFile(join(dir, 'files.json')) : {}
    return rel?.sha || files.ref_sha || null
  }
  const dirs = [root, join(root, 'head'), ...(existsSync(join(root, 'tags')) ? readdirSync(join(root, 'tags')).map((t) => join(root, 'tags', t)) : [])]
  const variant = (ref) => {
    if (ref && /^[0-9a-f]{40}$/.test(ref)) return dirs.find((d) => existsSync(d) && shaOf(d) === ref) || null
    if (ref && main && main.tag_name === ref) return root
    if (ref && existsSync(join(root, 'tags', ref.replace(/\//g, '__'), 'release.json'))) return join(root, 'tags', ref.replace(/\//g, '__'))
    if (ref === 'HEAD' || ref === null) return existsSync(join(root, 'head')) ? join(root, 'head') : root
    return null
  }
  const releaseAt = (ref) => {
    const v = variant(ref)
    return v ? readJSONFile(join(v, 'release.json')) : null
  }
  return {
    previewGuide: () => workingGuide(variant(null)),
    guide(ref) {
      const dir = variant(ref)
      if (!dir) fail('No snapshot for the project declaration')
      return workingGuide(dir)
    },
    async repo() {
      const r = readJSONFile(join(root, 'repo.json'))
      if (r.private) fail(`${r.full_name}: the repository is private`)
      return overlay ? { ...r, topics: [...(r.topics || []), ...overlay.filter((t) => !(r.topics || []).includes(t))] } : r
    },
    async resolveTag(tag) {
      const rel = releaseAt(tag)
      if (!rel || rel.tag_name !== tag) {
        const names = existsSync(join(root, 'tags.json')) ? readJSONFile(join(root, 'tags.json')).names : []
        if (names.includes(tag)) fail(`${tag}: the snapshot holds no commit of this tag`)
        return null
      }
      const annotated = rel.tag_object === 'annotated'
      return { commit: rel.sha, annotated, verified: annotated, reason: annotated ? 'valid' : 'lightweight' }
    },
    async release(tag) {
      const rel = releaseAt(tag)
      if (!rel || rel.tag_name !== tag || rel.published_at === null) return null
      return { tag_name: rel.tag_name, name: rel.name, published_at: rel.published_at, prerelease: rel.prerelease, draft: false }
    },
    async tags() {
      return existsSync(join(root, 'tags.json')) ? readJSONFile(join(root, 'tags.json')).names : []
    },
    // releases are the published releases the snapshot holds: its main one
    // and those of tags/.
    async releases() {
      const list = []
      for (const d of dirs) {
        if (d === join(root, 'head') || !existsSync(join(d, 'release.json'))) continue
        const rel = readJSONFile(join(d, 'release.json'))
        if (rel?.tag_name && rel.published_at !== null && rel.published_at !== undefined) list.push({ tag_name: rel.tag_name, draft: false, prerelease: Boolean(rel.prerelease) })
      }
      return list
    },
    async file(path, ref) {
      if (path === 'docs/public/thumb.png' && thumb) return readFileSync(thumb)
      if (files[path]) return readFileSync(files[path])
      const v = variant(ref)
      const name = SNAPSHOT_FILES[path]
      if (!v || !name) return null
      return existsSync(join(v, name)) ? readFileSync(join(v, name)) : null
    },
    async dir(path) {
      const m = /^skills\/([^/]+)$/.exec(path)
      if (!m || !skills) return new Map()
      return readTree(join(skills, m[1]))
    },
  }
}

// snapshotIndex maps repository ids and names of a snapshots directory to
// their main snapshot, for describe without network.
export function snapshotIndex(dir) {
  const byId = new Map()
  const byName = new Map()
  for (const name of readdirSync(dir)) {
    const repo = join(dir, name, 'repo.json')
    if (!existsSync(repo)) continue
    const r = readJSONFile(repo)
    byId.set(String(r.id), join(dir, name))
    byName.set(r.full_name.toLowerCase(), join(dir, name))
  }
  return { byId, byName }
}

export const joinPosix = posix.join
