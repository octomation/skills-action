// A hub is the repository the commands write to. githubHub works on its main
// branch through the API (publish from a publisher's workflow); localHub
// works on a directory (describe in the hub's own checkout, and every command
// without network): a commit writes the files there, and its message, like
// every tag, goes to a log instead of a push.
//
// The interface (every method async):
//   state()                  { oid, paths } of main: the files it holds
//   read(path, ref?)         bytes of a file at main (or at the ref), or null
//   variable(name)           the value of a hub variable, or null
//   commit(message, changes, expected)
//                            one commit of changes (Map path → bytes, null
//                            deletes) on top of `expected`; { oid } or, on a
//                            moved main, throws HubStale
//   tag(name)                the commit a tag points at, or null
//   createTag(name, oid)     creates the tag; false if it exists already
//   verified(oid)            whether the commit is a verified one
//   dir(path, ref)           Map of the files under a directory at the ref

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { createHash } from 'node:crypto'

import { CREATE_COMMIT, decode, isStale } from './github.mjs'

export class HubStale extends Error {}

// commitMessage splits a message into the CommitMessage of the GraphQL API:
// the first line and the rest after the blank line.
export function commitMessage(message) {
  const [headline, ...rest] = message.split('\n')
  const body = rest.join('\n').replace(/^\n+/, '')
  return body ? { headline, body } : { headline }
}

export function githubHub(api, repository) {
  const file = async (path, ref) => {
    const url = `/repos/${repository}/contents/${path}?ref=${encodeURIComponent(ref)}`
    if (api.raw) return api.raw(url)
    const res = await api.rest('GET', url)
    if (!res || Array.isArray(res) || res.type !== 'file') return null
    if (res.encoding === 'none' || (res.content === '' && res.size > 0)) return decode((await api.rest('GET', `/repos/${repository}/git/blobs/${res.sha}`)).content)
    return decode(res.content)
  }
  let head = null
  return {
    repository,
    async state() {
      const ref = await api.rest('GET', `/repos/${repository}/git/ref/heads/main`)
      if (!ref) throw new Error(`${repository}: no main branch`)
      const oid = ref.object.sha
      const tree = await api.rest('GET', `/repos/${repository}/git/trees/${oid}?recursive=1`)
      if (tree.truncated) throw new Error(`${repository}: tree is too large to read`)
      head = oid
      return { oid, paths: tree.tree.filter((e) => e.type === 'blob').map((e) => e.path) }
    },
    read: (path, ref) => file(path, ref || head || 'main'),
    // A variable of the hub: its own, or one of its organization shared with
    // it (PUB_SKILLS is the latter, docs/content/publish.md, "The gate").
    async variable(name) {
      const own = await api.rest('GET', `/repos/${repository}/actions/variables/${name}`)
      if (own) return own.value
      for (let page = 1; ; page++) {
        const res = await api.rest('GET', `/repos/${repository}/actions/organization-variables?per_page=30&page=${page}`)
        const list = res?.variables || []
        const hit = list.find((v) => v.name === name)
        if (hit) return hit.value
        if (list.length < 30) return null
      }
    },
    async commit(message, changes, expected) {
      const additions = []
      const deletions = []
      for (const [path, bytes] of changes) {
        if (bytes === null) deletions.push({ path })
        else additions.push({ path, contents: bytes.toString('base64') })
      }
      try {
        const data = await api.graphql(CREATE_COMMIT, {
          input: {
            branch: { repositoryNameWithOwner: repository, branchName: 'main' },
            message: commitMessage(message),
            expectedHeadOid: expected,
            fileChanges: { additions, deletions },
          },
        })
        return { oid: data.createCommitOnBranch.commit.oid }
      } catch (err) {
        if (isStale(err)) throw new HubStale(`${repository}: main moved`)
        throw err
      }
    },
    async dir(path, ref) {
      const tree = await api.rest('GET', `/repos/${repository}/git/trees/${encodeURIComponent(ref)}?recursive=1`)
      if (!tree) return new Map()
      if (tree.truncated) throw new Error(`${repository}@${ref}: tree is too large to read`)
      const files = new Map()
      for (const e of tree.tree) {
        if (e.type !== 'blob' || !e.path.startsWith(`${path}/`)) continue
        const blob = await api.rest('GET', `/repos/${repository}/git/blobs/${e.sha}`)
        files.set(e.path.slice(path.length + 1), decode(blob.content))
      }
      return files
    },
    async tag(name) {
      const ref = await api.rest('GET', `/repos/${repository}/git/ref/tags/${encodeURIComponent(name)}`)
      return ref ? ref.object.sha : null
    },
    async createTag(name, oid) {
      try {
        await api.rest('POST', `/repos/${repository}/git/refs`, { ref: `refs/tags/${name}`, sha: oid })
        return true
      } catch (err) {
        if (/: 422 /.test(err.message)) return false
        throw err
      }
    },
    async verified(oid) {
      const c = await api.rest('GET', `/repos/${repository}/commits/${oid}`)
      return Boolean(c?.commit?.verification?.verified)
    },
    // The newest commit at or before head that touched path.
    async lastCommit(path, headOid) {
      const list = await api.rest('GET', `/repos/${repository}/commits?sha=${headOid}&path=${encodeURIComponent(path)}&per_page=1`)
      return list?.length ? list[0].sha : null
    },
  }
}

function walk(dir, root = dir, out = []) {
  if (!existsSync(dir)) return out
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, root, out)
    else if (e.isFile()) out.push(relative(root, p).split('\\').join('/'))
  }
  return out.sort()
}

// localHub works on the directory `root`. `log` is a directory for what a
// remote hub would record: commits.jsonl (one commit per line: oid, message,
// changed paths) and tags.json. Without `log` commits and tags are kept in
// memory. `variables` answers variable(). The oid of a local commit is a
// digest of its message and changes, after the previous one.
export function localHub(root, { log = null, variables = {} } = {}) {
  let oid = 'local'
  let tags = {}
  const commits = []
  const verified = new Set()
  if (log && existsSync(join(log, 'tags.json'))) tags = JSON.parse(readFileSync(join(log, 'tags.json'), 'utf8'))
  if (log && existsSync(join(log, 'commits.jsonl'))) {
    const lines = readFileSync(join(log, 'commits.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
    for (const l of lines) {
      const c = JSON.parse(l)
      commits.push(c)
      verified.add(c.oid)
      oid = c.oid
    }
  }
  const save = () => {
    if (!log) return
    mkdirSync(log, { recursive: true })
    writeFileSync(join(log, 'tags.json'), JSON.stringify(tags, null, 2) + '\n')
  }
  return {
    repository: `local:${root}`,
    root,
    commits,
    tags: () => ({ ...tags }),
    async state() {
      return { oid, paths: walk(root) }
    },
    async read(path) {
      const p = join(root, ...path.split('/'))
      return existsSync(p) ? readFileSync(p) : null
    },
    async variable(name) {
      return variables[name] ?? null
    },
    // A local hub has one state: the ref is ignored.
    async dir(path) {
      const files = new Map()
      for (const p of walk(join(root, ...path.split('/')))) files.set(p, readFileSync(join(root, ...path.split('/'), p)))
      return files
    },
    async commit(message, changes, expected) {
      if (expected !== undefined && expected !== oid) throw new HubStale(`${root}: main moved`)
      const h = createHash('sha256').update(oid).update(message)
      for (const [path, bytes] of [...changes].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const p = join(root, ...path.split('/'))
        h.update(path).update(bytes === null ? '\0' : bytes)
        if (bytes === null) {
          rmSync(p, { force: true })
          // Git tracks files only. Prune empty parents up to the checkout.
          let dir = dirname(p)
          for (let depth = path.split('/').length - 1; depth > 0; depth--) {
            if (!existsSync(dir) || readdirSync(dir).length) break
            rmdirSync(dir)
            dir = dirname(dir)
          }
        } else {
          mkdirSync(dirname(p), { recursive: true })
          writeFileSync(p, bytes)
        }
      }
      oid = h.digest('hex').slice(0, 40)
      const entry = { oid, message, paths: [...changes.keys()].sort() }
      commits.push(entry)
      verified.add(oid)
      if (log) {
        mkdirSync(log, { recursive: true })
        appendFileSync(join(log, 'commits.jsonl'), JSON.stringify(entry) + '\n')
      }
      return { oid }
    },
    async tag(name) {
      return tags[name] ?? null
    },
    async createTag(name, at) {
      if (tags[name]) return false
      tags[name] = at
      save()
      return true
    },
    async verified(at) {
      return verified.has(at)
    },
    async lastCommit(path) {
      for (let i = commits.length - 1; i >= 0; i--) if (commits[i].paths.includes(path)) return commits[i].oid
      return null
    },
  }
}
