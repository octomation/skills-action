// A reader of the GitHub workflow files a publisher already has, enough for
// the notes of connect.mjs: the triggers, and per job its `if` and its steps
// with `id`, `uses`, `if` and the keys of `with`. It reads the block style
// GitHub workflows are written in, quoted scalars, flow mappings on one line
// (`with: { a: b }`) and comments; anything else (anchors, multi-line flow
// collections, block scalars as keys) is not understood, and the caller
// treats what it cannot read as unknown, never as fine. No dependencies.

// unquote returns a scalar without its quotes and its comment.
export function unquote(raw) {
  const v = raw.trim()
  if (v.startsWith("'")) {
    const end = v.indexOf("'", 1)
    return end > 0 ? v.slice(1, end) : v
  }
  if (v.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\.)*)"/.exec(v)
    return m ? m[1].replace(/\\(.)/g, '$1') : v
  }
  return v.replace(/\s+#.*$/, '').trim()
}

// flowMap reads `{ a: b, c: 'd, e' }` on one line; null when it is not one.
export function flowMap(raw) {
  const v = raw.replace(/\s+#.*$/, '').trim()
  if (!v.startsWith('{') || !v.endsWith('}')) return null
  const out = {}
  let cur = ''
  let quote = null
  const parts = []
  for (const ch of v.slice(1, -1)) {
    if (quote) {
      if (ch === quote) quote = null
      cur += ch
    } else if (ch === "'" || ch === '"') {
      quote = ch
      cur += ch
    } else if (ch === ',') {
      parts.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) parts.push(cur)
  for (const p of parts) {
    const m = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(p)
    if (!m) return null
    out[unquote(m[1])] = unquote(m[2])
  }
  return out
}

const indentOf = (l) => l.search(/\S/)
const blank = (l) => !l.trim() || /^\s*#/.test(l)

// children returns the lines of the block under line i: the following lines
// indented deeper than it.
function children(lines, i) {
  const base = indentOf(lines[i])
  const out = []
  for (let j = i + 1; j < lines.length; j++) {
    if (blank(lines[j])) continue
    if (indentOf(lines[j]) <= base) break
    out.push(j)
  }
  return out
}

// sequence returns the lines of a list under line i: deeper lines, or an
// indentless list (items "- " at the key's own indent), which YAML allows.
function sequence(lines, i) {
  const deeper = children(lines, i)
  if (deeper.length) return deeper
  const base = indentOf(lines[i])
  const out = []
  for (let j = i + 1; j < lines.length; j++) {
    if (blank(lines[j])) continue
    const ind = indentOf(lines[j])
    if (ind < base || (ind === base && !/^\s*- /.test(lines[j]))) break
    out.push(j)
  }
  return out
}

// scalar returns the whole value of a key: a plain scalar continued on the
// deeper lines, or a block scalar (| or >), joined by spaces.
function scalar(lines, key) {
  const v = key.value.replace(/\s+#.*$/, '').trim()
  const more = children(lines, key.line).map((j) => lines[j].trim())
  if (/^[|>][-+]?$/.test(v)) return more.join(' ')
  return [unquote(key.value), ...more].join(' ').trim()
}

// mapping reads the keys at the first indent of the given line numbers:
// { key: { value, line } }, value the raw text after the colon.
function mapping(lines, idx) {
  const out = {}
  if (!idx.length) return out
  const ind = indentOf(lines[idx[0]])
  for (const j of idx) {
    if (indentOf(lines[j]) !== ind) continue
    const m = /^\s*(?:- )?("[^"]*"|'[^']*'|[^:#\s][^:#]*?)\s*:(?:\s+(.*))?$/.exec(lines[j])
    if (m) out[unquote(m[1])] = { value: m[2] ?? '', line: j }
  }
  return out
}

// steps splits the lines under `steps:` into items at the list indent.
function stepItems(lines, idx) {
  const items = []
  if (!idx.length) return items
  const ind = indentOf(lines[idx[0]])
  for (const j of idx) {
    if (indentOf(lines[j]) === ind && /^\s*- /.test(lines[j])) items.push([j])
    else if (items.length) items.at(-1).push(j)
  }
  return items
}

function readStep(lines, item) {
  // The first key sits after "- ", the rest two columns deeper.
  const first = lines[item[0]].replace(/^(\s*)- /, (m, s) => `${s}  `)
  const ls = [...lines]
  ls[item[0]] = first
  const keys = mapping(ls, item)
  const step = { line: item[0] }
  // A step in flow style ("- { uses: … }") is not read: said so.
  if (/^\s*\{/.test(first)) return { line: item[0], unread: true }
  for (const k of ['id', 'uses', 'name']) if (keys[k]) step[k] = unquote(keys[k].value)
  if (keys.if) step.if = scalar(ls, keys.if)
  // run: one line, or the lines of a block scalar (| or >).
  if (keys.run) step.run = /^[|>]/.test(keys.run.value.trim()) ? children(ls, keys.run.line).map((i) => ls[i]).join('\n') : unquote(keys.run.value)
  // The version in the comment of a commit pin: uses: o/a@<sha> # v1.2.3
  const comment = keys.uses && /#\s*(v\d+\.\d+\.\d+\S*)/.exec(keys.uses.value)
  if (comment) step.usesComment = comment[1]
  if (keys.with) {
    const flow = flowMap(keys.with.value)
    if (flow) step.with = flow
    else if (!keys.with.value.trim() || /^#/.test(keys.with.value.trim())) {
      const w = mapping(ls, children(ls, keys.with.line))
      step.with = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, unquote(v.value)]))
    } else step.with = null // not understood
  }
  return step
}

// INPUT_EVENTS are the events with inputs, as named in `on: { … }`.
const INPUT_EVENTS = ['workflow_call', 'workflow_dispatch']

// parseWorkflow returns { on: [event names], inputs: { event: [input
// names] }, unread: { event: line }, jobs: [{ id, if, steps }] }; inputs
// holds the events that declare inputs in block style (workflow_call,
// workflow_dispatch), unread those whose inputs are written in flow style
// (`inputs: { tag: … }`, `workflow_dispatch: { inputs: … }`, or within `on:
// { … }`), with the line (from 1) they are written on: not read, so not
// known to be absent.
export function parseWorkflow(text) {
  const lines = text.split('\n')
  const top = mapping(lines, lines.map((_, i) => i).filter((i) => !blank(lines[i]) && indentOf(lines[i]) === 0))
  const onKey = top.on || top.true
  let on = []
  const inputs = {}
  const unread = {}
  // a value in flow style that may hold inputs: anything but nothing, a
  // comment, {} or null
  const flowValue = (raw) => {
    const v = raw.replace(/\s+#.*$/, '').trim()
    return !!v && !v.startsWith('#') && !/^(\{\s*\}|null|~)$/.test(v)
  }
  if (onKey) {
    const v = onKey.value.trim()
    if (v.startsWith('[')) on = v.replace(/[[\]]/g, '').split(',').map(unquote).filter(Boolean)
    else if (v.startsWith('{')) {
      on = [unquote(v)]
      for (const event of INPUT_EVENTS) if (v.includes(event) && /\binputs\b/.test(v)) unread[event] = onKey.line + 1
    } else if (v && !v.startsWith('#')) on = [unquote(v)]
    else {
      const events = mapping(lines, children(lines, onKey.line))
      on = Object.keys(events)
      for (const [event, { value, line }] of Object.entries(events)) {
        if (flowValue(value)) {
          if (/\binputs\b/.test(value)) unread[event] = line + 1
          continue
        }
        const body = mapping(lines, children(lines, line))
        if (!body.inputs) continue
        if (flowValue(body.inputs.value)) unread[event] = body.inputs.line + 1
        else inputs[event] = Object.keys(mapping(lines, children(lines, body.inputs.line)))
      }
    }
  }
  const jobs = []
  if (top.jobs) {
    const defs = mapping(lines, children(lines, top.jobs.line))
    for (const [id, { line }] of Object.entries(defs)) {
      const body = mapping(lines, children(lines, line))
      const job = { id, if: body.if ? scalar(lines, body.if) : null, steps: [] }
      if (body.steps) {
        // steps: [ … ] on one line is not read: said so.
        if (body.steps.value.replace(/\s+#.*$/, '').trim()) job.unread = true
        else job.steps = stepItems(lines, sequence(lines, body.steps.line)).map((item) => readStep(lines, item))
      }
      jobs.push(job)
    }
  }
  return { on, inputs, unread, jobs }
}
