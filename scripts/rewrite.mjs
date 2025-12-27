#!/usr/bin/env node
// rewrite: the cards and the files of the history of a skills hub checkout
// in the form of this version, in place, without the network
// (docs/content/vet.md, Rewrite). A card of schema 2, the form skills-action
// v0.3.0 to v0.3.3 wrote, becomes schema 1 with digest, the digest of
// plugins/<tool>/provenance.json, and link, by the rule of addresses of the
// hub (schema/address.mjs); a card of schema 1 gets them again. Each
// history/<tool>/<tag>.json gets install, the commands that install its
// version. Every other field and every other file stay as they are: the
// plugins and the skills byte for byte, the publisher of a card too.
//
//   octolab-skills rewrite [--root DIR] [--repository owner/name]
//
// The hub is --repository, else the origin of the checkout; a hub without a
// known site is refused. A card whose tool is not its folder's, a card behind
// its provenance.json (publish it again), a folder that is not a name, a file
// of the history of another tool or tag, and anything that is not a regular
// file or a directory are left as they are and named in the problems:
// rewrite follows no symbolic link, so it writes nothing outside --root. Run
// vet after it: rewrite writes the form, vet judges the hub.

import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { AddressError, isName, linkOf, requireRule } from '../schema/address.mjs'
import { isMain } from './lib.mjs'
import { formatRecord, SCHEMA, SCHEMA_OF_V030, withInstall } from './record.mjs'

const VERSION_FILE = /^(v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*))\.json$/
const DIGEST = /^sha256:[0-9a-f]{64}$/

// what a path is, never following a link: 'file', 'dir', 'none', or
// 'other' (a symbolic link, a device…)
function kind(path) {
  let st
  try {
    st = lstatSync(path)
  } catch {
    return 'none'
  }
  return st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'other'
}

const readObject = (path) => {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

// withCard is a card of schema 1 with its digest and link in their place
// before neighbors, every other key as it was: the bytes are then those
// publish writes.
export function withCard(record, digest, link) {
  const out = {}
  for (const [k, v] of Object.entries(record)) if (!['digest', 'link', 'neighbors'].includes(k)) out[k] = k === 'schema' ? SCHEMA : v
  out.digest = digest
  out.link = link
  if (record.neighbors !== undefined) out.neighbors = record.neighbors
  return out
}

// rewriteHub rewrites the hub checkout at root: { rewritten, problems }, the
// paths it wrote from the root, and one line for each file it left.
export function rewriteHub({ root = '.', repository }) {
  const rule = requireRule(repository, 'the hub')
  const rewritten = []
  const problems = []
  const write = (rel, value) => {
    const bytes = formatRecord(value)
    if (readFileSync(join(root, rel), 'utf8') === bytes) return
    writeFileSync(join(root, rel), bytes)
    rewritten.push(rel)
  }
  // the folders of names under base, each a real directory of a name;
  // anything else is named and left
  const folders = (base) => {
    const k = kind(join(root, base))
    if (k === 'none') return []
    if (k !== 'dir') {
      problems.push(`${base}: not a directory; left as it is`)
      return []
    }
    const out = []
    for (const e of readdirSync(join(root, base)).sort()) {
      if (kind(join(root, base, e)) !== 'dir') problems.push(`${base}/${e}: not a directory; left as it is`)
      else if (!isName(e)) problems.push(`${base}/${e}/: not a name of a tool; left as it is`)
      else out.push(e)
    }
    return out
  }
  // a regular file, or a problem when it is anything else
  const regular = (rel) => {
    const k = kind(join(root, rel))
    if (k === 'file') return true
    if (k !== 'none') problems.push(`${rel}: not a regular file; left as it is`)
    return false
  }

  for (const tool of folders('catalog')) {
    const rel = `catalog/${tool}/index.json`
    if (!regular(rel)) continue
    const record = readObject(join(root, rel))
    const prel = `plugins/${tool}/provenance.json`
    // plugins/ and plugins/<tool>/ are directories, never a link out of the root
    const prov = kind(join(root, 'plugins')) === 'dir' && kind(join(root, 'plugins', tool)) === 'dir' && regular(prel) ? readObject(join(root, prel)) : null
    if (!record) problems.push(`${rel}: not a JSON object; left as it is`)
    else if (record.schema !== SCHEMA && record.schema !== SCHEMA_OF_V030) problems.push(`${rel}: schema ${JSON.stringify(record.schema ?? null)}, neither ${SCHEMA} nor ${SCHEMA_OF_V030}; left as it is`)
    else if (record.project?.name !== tool) problems.push(`${rel}: the card of ${JSON.stringify(record.project?.name ?? null)} in the folder of ${tool}; left as it is`)
    else if (!prov) problems.push(`${rel}: no ${prel} to take the digest from; left as it is`)
    else if (prov.source?.tag !== record.tag || prov.source?.commit !== record.sha) problems.push(`${rel}: the card of ${record.tag} is behind ${prel} of ${prov.source?.tag}; left as it is: publish ${tool} again`)
    else if (typeof prov.digest?.value !== 'string' || !DIGEST.test(prov.digest.value)) problems.push(`${prel}: no digest of the form sha256:<hex>; ${rel} left as it is`)
    else {
      try {
        const skills = (record.skills || []).map((s) => s?.name)
        write(rel, withCard(record, prov.digest.value, linkOf(rule, tool, skills, record.surface ?? null)))
      } catch (err) {
        if (!(err instanceof AddressError)) throw err
        problems.push(`${rel}: ${err.message}; left as it is`)
      }
    }
  }

  for (const tool of folders('history')) {
    for (const f of readdirSync(join(root, 'history', tool)).sort()) {
      const rel = `history/${tool}/${f}`
      const m = VERSION_FILE.exec(f)
      if (!m) {
        problems.push(`${rel}: not the file of a version, <tag>.json; left as it is`)
        continue
      }
      if (!regular(rel)) continue
      const file = readObject(join(root, rel))
      if (!file || file.tag !== m[1] || !Array.isArray(file.skills) || file.skills[0] !== tool) {
        problems.push(`${rel}: not the file of ${tool} ${m[1]}, its tag and its skills with ${tool} first; left as it is`)
        continue
      }
      try {
        write(rel, withInstall(file, rule, tool))
      } catch (err) {
        if (!(err instanceof AddressError)) throw err
        problems.push(`${rel}: ${err.message}; left as it is`)
      }
    }
  }
  return { rewritten, problems }
}

// originOf reads owner/name from the remote origin of a checkout, a
// worktree too.
export function originOf(root) {
  try {
    const url = execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(url)?.[1] || null
  } catch {
    return null
  }
}

export function parseArgs(args) {
  const opts = { root: '.', repository: null }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--root' || a === '--repository') {
      if (i + 1 >= args.length) throw new AddressError(`rewrite: ${a} needs a value`)
      opts[a.slice(2)] = args[++i]
    } else throw new AddressError(`rewrite: unknown argument ${a}; usage: rewrite [--root DIR] [--repository owner/name]`)
  }
  opts.root = resolve(opts.root)
  if (kind(opts.root) !== 'dir' || !existsSync(join(opts.root, 'catalog'))) throw new AddressError(`rewrite: ${opts.root} is not a hub checkout: no catalog/`)
  opts.repository ??= originOf(opts.root)
  if (!opts.repository) throw new AddressError('rewrite: the checkout has no origin on GitHub; name the hub with --repository owner/name')
  return opts
}

function main() {
  try {
    const { rewritten, problems } = rewriteHub(parseArgs(process.argv.slice(2)))
    for (const p of rewritten) console.log(`rewritten: ${p}`)
    for (const p of problems) console.error(`left: ${p}`)
    console.log(`rewrite: ${rewritten.length} file(s) rewritten, ${problems.length} left; run vet on the checkout`)
    if (problems.length) process.exit(1)
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(2)
  }
}

if (isMain(import.meta.url)) main()
