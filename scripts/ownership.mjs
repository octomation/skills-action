// ownership.yml for publish and check: the grammar of schema/ownership.mjs
// (where vet reads it), what a publication does with the file on the head it
// builds on, and the early check of check, which reads the file of the
// showcase without a clone.

import { FILE, MISSING, heldBy, parse, recordProblem, serialize, standing } from '../schema/ownership.mjs'
import { MARKETPLACE, PLUGINS } from './lib.mjs'

export * from '../schema/ownership.mjs'

const object = (bytes) => {
  try {
    const v = JSON.parse(bytes.toString('utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

// recordsOf reads the records of a plugin that carry its repository: the
// card and the files of its versions. Fail closed: a record that gives no
// repository id is a problem. { ids: [[path, id]], unreadable: path|null }
async function recordsOf(hub, tool, paths) {
  const ids = []
  const files = [`catalog/${tool}/index.json`, ...paths.filter((p) => p.startsWith(`history/${tool}/`)).sort()]
  for (const p of files) {
    const bytes = await hub.read(p)
    if (!bytes) continue
    const v = p.endsWith('.json') ? object(bytes) : null
    if (!v || !Number.isSafeInteger(v.repository_id) || v.repository_id < 1) return { ids, unreadable: p }
    ids.push([p, v.repository_id])
  }
  return { ids, unreadable: null }
}

// holdsMore tells whether the showcase holds anything else of the plugin:
// its folders or its entry of the marketplace. A marketplace that cannot be
// read may hold it.
async function holdsMore(hub, tool, paths) {
  const held = paths.filter((x) => x.startsWith(`catalog/${tool}/`) || x.startsWith(`${PLUGINS}/${tool}/`)).sort()
  if (held.length) return held[0]
  const market = await hub.read(MARKETPLACE)
  if (!market) return null
  const m = object(market)
  if (!m) return `an unreadable ${MARKETPLACE}`
  return (Array.isArray(m.plugins) ? m.plugins : []).some((e) => e?.name === tool) ? `an entry ${tool} of ${MARKETPLACE}` : null
}

// readNames reads ownership.yml at the head: { names } or { problem }, the
// message of the check. Missing or unreadable fails closed.
export async function readNames(hub) {
  const bytes = await hub.read(FILE)
  if (!bytes) return { problem: MISSING }
  const { names, error } = parse(bytes.toString('utf8'))
  return error ? { problem: error } : { names }
}

// ownershipFor decides what a publication of the plugin `tool` by the
// repository { id, full_name } does with ownership.yml on the head it builds
// on (paths: the files of that head): { problem } refuses; otherwise
// { change, notice }, change the bytes of the file to write in the same
// commit as the record (null: as it is), notice what the change does.
//   - a line of another id: the name is held, refused;
//   - a line of this id: on; a label that is not the current owner/repo is
//     written again (it fixes itself, a notice);
//   - no line: claimed, unless records of the name name another repository,
//     or the showcase holds something of the name whose repository no record
//     gives (fail closed: the showcase is inconsistent, a maintainer fixes
//     it).
// A record of the name that names another repository than its line is
// refused too: the showcase is inconsistent, and a publication never
// overwrites another repository's record.
export async function ownershipFor(hub, tool, repo, paths) {
  const read = await readNames(hub)
  if (read.problem) return { problem: read.problem }
  const { names } = read
  const own = names.get(tool)
  if (own && own.id !== repo.id) return { problem: heldBy(tool, own) }
  const { ids, unreadable } = await recordsOf(hub, tool, paths)
  if (unreadable) return { problem: `${unreadable}: no repository id can be read from it; the records of ${tool} are not readable: a maintainer repairs or removes them, then publish again` }
  if (own) {
    for (const [p, id] of ids) {
      const wrong = recordProblem(names, tool, id)
      if (wrong) return { problem: `${p}: ${wrong}; the showcase is inconsistent: a maintainer fixes the record or the line, then publish again` }
    }
    if (own.label === repo.full_name) return { change: null, notice: null }
    names.set(tool, { id: repo.id, label: repo.full_name })
    return { change: Buffer.from(serialize(names)), notice: `${FILE}: the line of ${tool} names ${own.label}; this publication writes ${repo.full_name}, the owner/repo of repository ${repo.id} now` }
  }
  const other = ids.find(([, id]) => id !== repo.id)
  if (other) return { problem: `${other[0]}: repository ${other[1]} holds records of ${tool}, and ${FILE} has no line of ${tool}; the showcase is inconsistent: a maintainer adds the line of ${tool} or removes the records, then publish again` }
  if (!ids.length) {
    const held = await holdsMore(hub, tool, paths)
    if (held) return { problem: `${tool} has records but no line in ${FILE} (${held}), and no record of ${tool} gives its repository id; the showcase is inconsistent: a maintainer adds the line of ${tool} or removes the records, then publish again` }
  }
  names.set(tool, { id: repo.id, label: repo.full_name })
  return { change: Buffer.from(serialize(names)), notice: `${FILE}: ${tool} is claimed for ${repo.full_name} (repository ${repo.id}) by this publication` }
}

// readShowcaseFile reads ownership.yml of a showcase without a clone: the
// public file first, without a token, then the contents API with the token
// the command has. { text }, { missing: message } when the showcase is
// readable and has no file, or { unreadable: message }: the early check
// never passes silently.
export async function readShowcaseFile(showcase, { fetch = globalThis.fetch, rest } = {}) {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${showcase}/HEAD/${FILE}`, { signal: AbortSignal.timeout(30_000) })
    if (res.ok) return { text: await res.text() }
  } catch {
    // a private showcase, or no network: the API below
  }
  if (rest) {
    try {
      const res = await rest('GET', `/repos/${showcase}/contents/${FILE}`)
      if (res && res.type === 'file' && typeof res.content === 'string') return { text: Buffer.from(res.content, 'base64').toString('utf8') }
      // no such file: missing when the showcase itself is readable, since a
      // repository the token cannot see answers 404 too
      if (res === null && (await rest('GET', `/repos/${showcase}`))) return { missing: `${showcase}: ${MISSING}` }
    } catch {
      // not readable with this token
    }
  }
  return { unreadable: `not checked: ${FILE} of ${showcase} is not readable` }
}

// earlyCheck is what check says of the plugin name before the release:
// { note } (yours or free, a plain line), { warning } (no file, or a file
// that cannot be read: never a silent pass) or { refusal } (held, or a file
// that does not parse).
export function earlyCheck(read, tool, id) {
  if (read.missing) return { warning: read.missing }
  if (read.unreadable) return { warning: read.unreadable }
  const { names, error } = parse(read.text)
  if (error) return { refusal: error }
  const s = standing(names, { name: tool, id: Number(id) })
  return s.status === 'held' ? { refusal: s.message } : { note: s.message }
}
