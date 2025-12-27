// ownership.yml, the names a skills showcase holds: one line per plugin
// name, the repository it belongs to, by id, and its owner/repo for the
// people who read it:
//
//   maintainer: {"325270885": "octomation/maintainer"}
//
// The file is at the root of the showcase, in git history, like CODEOWNERS:
// the first publication of a name adds its line, a maintainer may add one by
// hand to reserve a name, and only removing the line frees it. One
// repository may hold several plugins; a plugin belongs to one repository.
// The id decides; the label decides nothing.
//
// The grammar is the same in every action of the line: one line per name,
// sorted bytewise by name, each name once; nothing else, no comments, blank
// lines or indentation; LF line ends and a final newline. An empty file
// holds no names. It is valid YAML, but it is read by this line grammar,
// with no YAML dependency. The gate PUB_SKILLS never reads it.
//
// It is in schema/ so that schema/vet.mjs runs from a copy of this folder
// alone; scripts/ownership.mjs adds what publish and check need.

export const FILE = 'ownership.yml'

// NAME is the rule of a plugin name, the one publish enforces for the tool:
// kebab-case, at most 64 characters, not only digits.
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const isName = (s) => NAME.test(s) && s.length <= 64 && !/^\d+$/.test(s)

// LABEL is the shape of the owner/repo of a line, the gate's.
export const LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const ID = /^[1-9][0-9]*$/
const LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/

export const EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`
export const MISSING = `${FILE} is missing; every showcase holds its names in it`

const isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s))
const before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0

// parse reads the text of ownership.yml: { names } with names a Map of name
// to { id, label } in the order of the file, or { error } naming the line.
export function parse(text) {
  const names = new Map()
  if (text === '') return { names }
  const lines = text.split('\n')
  // the text after the last newline: empty when the file ends with one
  const tail = lines.pop()
  if (tail !== '') lines.push(null)
  let last = null
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1
    // a last line without its newline is not a line of the form
    const m = lines[i] === null ? null : LINE.exec(lines[i])
    if (!m || !isName(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { error: `${FILE}:${n}: ${EXPECTED}` }
    const [, name, id, label] = m
    if (names.has(name)) return { error: `${FILE}:${n}: ${name} appears twice` }
    if (last !== null && !before(last, name)) return { error: `${FILE}:${n}: ${name} is out of order; lines are sorted by name` }
    names.set(name, { id: Number(id), label })
    last = name
  }
  return { names }
}

// line writes one line, without its newline.
export const line = (name, { id, label }) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`

// serialize writes names, a Map of name to { id, label }, in the form parse
// reads: sorted bytewise, a final newline, empty for none.
export function serialize(names) {
  const sorted = [...names].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
  return sorted.map(([name, v]) => `${line(name, v)}\n`).join('')
}

// heldBy is the message of a name another repository holds.
export const heldBy = (name, { id, label }) => `${name} is held by ${label} (repository ${id}) in ${FILE}; choose another name, or a maintainer moves the line`

// recordProblem tells whether a record agrees with the file: null, or the
// message without the record's path (and without its name when the name
// has no line: then the message is the name's).
export function recordProblem(names, name, id) {
  const owner = names.get(name)
  if (!owner) return `${name} has records but no line in ${FILE}`
  if (owner.id !== id) return `repository ${id} does not hold ${name}; ${FILE} gives it to ${owner.label} (${owner.id})`
  return null
}

// standing tells where a name stands in the file for the repository id:
// { status, message } with status yours, free or held.
export function standing(names, { name, id }) {
  const owner = names.get(name)
  if (!owner) return { status: 'free', message: `${name}: free, claimed by the first publication; a maintainer can reserve it now` }
  if (owner.id === id) return { status: 'yours', message: `${name}: yours` }
  return { status: 'held', message: `${name}: held by ${owner.label} (repository ${owner.id})` }
}
