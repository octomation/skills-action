// The workflows of the hub layout at a publisher:
// .github/workflows/cd.hub.yml (the skeleton and the areas of the
// channels), the job hub of the release workflow and the job
// hub-check of CI. The four hub skills insert their areas the
// same way, so that any order of them gives one file byte for byte; text
// outside the markers is never changed. Text in, text out, no dependencies.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))
export const asset = (name) => readFileSync(`${ASSETS}${name}`, 'utf8')

export class Refusal extends Error {}

// A marker line: `<indent># hub:<kind>:<channel> v<N>` opens an area,
// `<indent># /hub:<kind>:<channel>` closes it.
const OPEN = /^(\s*)# hub:([a-z]+):([a-z0-9-]+) v(\d+)\s*$/
const CLOSE = /^(\s*)# \/hub:([a-z]+):([a-z0-9-]+)\s*$/

// areasOf reads the areas between `# hub:<pair> begin` and `# hub:<pair> end`.
// Returns { begin, end, areas: [{ channel, version, start, stop }] } with
// line indexes, or throws Refusal: the pair is missing, not closed, twice,
// or an area is not closed, nested or twice.
export function areasOf(lines, pair, file) {
  const find = (word) => lines.map((l, i) => (l.trim() === `# hub:${pair} ${word}` ? i : -1)).filter((i) => i >= 0)
  const [b, e] = [find('begin'), find('end')]
  if (b.length === 0 && e.length === 0) return null
  if (b.length !== 1 || e.length !== 1 || e[0] < b[0]) throw new Refusal(`${file}: the markers # hub:${pair} begin / end are not one pair`)
  const areas = []
  let open = null
  for (let i = b[0] + 1; i < e[0]; i++) {
    const o = OPEN.exec(lines[i])
    const c = CLOSE.exec(lines[i])
    if (o) {
      if (open) throw new Refusal(`${file}:${i + 1}: an area opens inside # hub:${open.kind}:${open.channel}`)
      open = { kind: o[2], channel: o[3], version: Number(o[4]), start: i }
    } else if (c) {
      if (!open || open.kind !== c[2] || open.channel !== c[3]) throw new Refusal(`${file}:${i + 1}: # /hub:${c[2]}:${c[3]} closes no area`)
      if (areas.some((a) => a.channel === open.channel)) throw new Refusal(`${file}:${open.start + 1}: the area of ${open.channel} twice`)
      areas.push({ ...open, stop: i })
      open = null
    }
  }
  if (open) throw new Refusal(`${file}:${open.start + 1}: # hub:${open.kind}:${open.channel} is not closed`)
  return { begin: b[0], end: e[0], areas }
}

// diff is a plain line diff for a note.
export function diff(a, b) {
  const out = []
  for (const l of a) if (!b.includes(l)) out.push(`- ${l}`)
  for (const l of b) if (!a.includes(l)) out.push(`+ ${l}`)
  return out.join('\n')
}

// putArea puts the area of a channel (its text: lines, the markers included)
// between the pair: the same version and text — left
// as it is; another text of the same version or an older version — replaced
// whole, with a diff; a newer version — left, with a note; a new area — after
// the area before it in the order of the channels, or else right after begin.
// Returns { lines, notes, changed }.
export function putArea(lines, pair, area, file) {
  const parsed = areasOf(lines, pair, file)
  if (!parsed) throw new Refusal(`${file}: no markers # hub:${pair} begin / end`)
  const head = OPEN.exec(area[0])
  const channel = head[3]
  const version = Number(head[4])
  const notes = []
  const held = parsed.areas.find((a) => a.channel === channel)
  if (held) {
    const old = lines.slice(held.start, held.stop + 1)
    if (held.version > version) {
      notes.push(`${file}: the area hub:${pair.replace(/s$/, '')}:${channel} is v${held.version}, newer than this skill's v${version}; left as it is`)
      return { lines, notes, changed: false }
    }
    if (old.join('\n') === area.join('\n')) return { lines, notes, changed: false }
    notes.push(`${file}: the area of ${channel} replaced:\n${diff(old, area)}`)
    return { lines: [...lines.slice(0, held.start), ...area, ...lines.slice(held.stop + 1)], notes, changed: true }
  }
  const before = parsed.areas.filter((a) => a.channel < channel).at(-1)
  const at = before ? before.stop + 1 : parsed.begin + 1
  return { lines: [...lines.slice(0, at), ...area, ...lines.slice(at)], notes, changed: true }
}

// jobsEnd is the index after the last line of the top-level mapping jobs:,
// before trailing blank lines; null when there is no jobs:.
function jobsEnd(lines) {
  const start = lines.findIndex((l) => /^jobs:\s*(#.*)?$/.test(l))
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^[^\s#]/.test(lines[i])) {
      end = i
      break
    }
  }
  while (end > start + 1 && lines[end - 1].trim() === '') end--
  return end
}

// hasJob tells whether the top-level jobs: holds a job of this id.
export const hasJob = (lines, id) => {
  const start = lines.findIndex((l) => /^jobs:\s*(#.*)?$/.test(l))
  if (start < 0) return false
  for (let i = start + 1; i < lines.length; i++) {
    if (/^[^\s#]/.test(lines[i])) break
    if (new RegExp(`^  ${id}:\\s*(#.*)?$`).test(lines[i])) return true
  }
  return false
}

// appendJob puts a job at the end of jobs: exactly one empty line
// before it, and one between it and a top-level key that follows jobs:; the
// empty lines at the end of the file are not multiplied, and a file that
// ends with the job ends with one line feed.
export function appendJob(lines, job) {
  const end = jobsEnd(lines)
  if (end === null) throw new Refusal('no top-level jobs:')
  const add = job.replace(/\n$/, '').split('\n')
  const rest = lines.slice(end)
  const first = rest.findIndex((l) => l.trim() !== '')
  // Another top-level key after jobs:: one empty line between the job and it.
  return [...lines.slice(0, end), '', ...add, ...(first < 0 ? [''] : ['', ...rest.slice(first)])]
}

const toLines = (text) => text.split('\n')
const fromLines = (lines) => lines.join('\n')

// MERGE is the step that gathers the links of the job links into one array,
// the same in every action of the line: no file, an empty array; a broken
// file fails the step.
const MERGE = [
  '- name: Merge the links',
  '  id: merge',
  '  run: |',
  '    shopt -s nullglob',
  '    files=(.hub-links/*.json)',
  "    links='[]'",
  '    if ((${#files[@]})); then links="$(jq -c -s \'.\' "${files[@]}")"; fi',
  '    echo "links=${links}" >> "${GITHUB_OUTPUT}"',
]
// The step of the skeleton before it merged the links into one object by
// the names of the channels, which publish no longer takes.
const OLD_MERGE = /reduce inputs as \$l \(\{\};/

// mergeStep brings the step id: merge of cd.hub.yml to MERGE: the previous
// form is replaced with a note, any other form is a refusal naming its line.
// Returns { lines, notes, changed }.
export function mergeStep(lines, file) {
  // The step follows the link steps of the job links.
  const after = lines.findIndex((l) => /^\s*# hub:links end\s*$/.test(l))
  const before = lines.findIndex((l) => /^\s*# hub:publish begin\s*$/.test(l))
  const found = lines.slice(after + 1, before > after ? before : lines.length).findIndex((l) => /^\s*(- )?id: merge\s*(#.*)?$/.test(l))
  const at = found < 0 ? -1 : after + 1 + found
  if (at < 0) throw new Refusal(`${file}: no step id: merge in the job links; it gathers the links into the array publish takes (assets/cd.hub.yml)`)
  let start = at
  const own = /^(\s*)(- )?id:/.exec(lines[at])
  const dash = own[2] ? own[1].length : own[1].length - 2
  if (!own[2]) while (start > after + 1 && !(new RegExp(`^ {${dash}}- `).test(lines[start]))) start--
  if (!new RegExp(`^ {${dash}}- `).test(lines[start])) throw new Refusal(`${file}:${at + 1}: id: merge is not a key of a step`)
  // The step ends at the next key of its level or above; a comment ends it
  // only to the left of its dash, and a comment at its dash after it
  // belongs to what follows.
  const indent = (l) => /^(\s*)/.exec(l)[1].length
  let end = start + 1
  while (end < lines.length && (lines[end].trim() === '' || indent(lines[end]) > dash || (lines[end].trim().startsWith('#') && indent(lines[end]) === dash))) end++
  while (end > start + 1 && (lines[end - 1].trim() === '' || (lines[end - 1].trim().startsWith('#') && indent(lines[end - 1]) === dash))) end--
  const want = MERGE.map((l) => ' '.repeat(dash) + l)
  const step = lines.slice(start, end)
  if (step.join('\n') === want.join('\n')) return { lines, notes: [], changed: false }
  if (!step.some((l) => OLD_MERGE.test(l))) throw new Refusal(`${file}:${start + 1}: the step id: merge is not the one of the skeleton; make it gather the links into an array as assets/cd.hub.yml does`)
  const notes = [`${file}:${start + 1}: the step id: merge gathered the links into an object by channel; replaced with the step that gathers them into an array, as publish takes them`]
  return { lines: [...lines.slice(0, start), ...want, ...lines.slice(end)], notes, changed: true }
}

// cdHub writes the areas of a channel into cd.hub.yml: the skeleton when the
// file is not there (text null), then the link step and the publish job, and
// brings the step that gathers the links to its form (mergeStep).
// Returns { text, notes, changed }.
export function cdHub(text, { link, publish }, file = '.github/workflows/cd.hub.yml') {
  let lines = toLines(text ?? asset('cd.hub.yml'))
  const notes = []
  if (text === null) notes.push(`${file}: written from the skeleton hub:cd.hub v1`)
  else if (!/^# hub:cd\.hub v\d+ /.test(lines[0])) notes.push(`${file}: its first line is not the mark of the skeleton hub:cd.hub; the areas go between the markers as they stand`)
  // Both areas are checked before any change: a refusal writes nothing.
  areasOf(lines, 'links', file)
  areasOf(lines, 'publish', file)
  const m = mergeStep(lines, file)
  lines = m.lines
  notes.push(...m.notes)
  let changed = text === null || m.changed
  for (const [pair, area] of [['links', link], ['publish', publish]]) {
    const r = putArea(lines, pair, toLines(area.replace(/\n$/, '')), file)
    lines = r.lines
    notes.push(...r.notes)
    changed ||= r.changed
  }
  return { text: fromLines(lines), notes, changed }
}

// checkJob writes the area of a channel into a CI workflow: the job hub-check
// first when there is none (text null: the file ci.hub.yml).
export function checkJob(text, area, file) {
  const notes = []
  let lines = toLines(text ?? asset('ci.hub.yml'))
  let changed = text === null
  if (text === null) notes.push(`${file}: written from the skeleton hub:ci.hub v1`)
  else if (!hasJob(lines, 'hub-check')) {
    lines = appendJob(lines, asset('hub-check.job.yml'))
    notes.push(`${file}: the job hub-check added at the end of jobs:`)
    changed = true
  } else if (!areasOf(lines, 'check', file)) throw new Refusal(`${file}: the job hub-check has no markers # hub:check begin / end`)
  const r = putArea(lines, 'check', toLines(area.replace(/\n$/, '')), file)
  return { text: fromLines(r.lines), notes: [...notes, ...r.notes], changed: changed || r.changed }
}

// hubJob adds the job hub to the release workflow after the job that makes
// the release.
export function hubJob(text, releaseJob, file) {
  const lines = toLines(text)
  if (hasJob(lines, 'hub')) return { text, notes: [], changed: false }
  const job = asset('hub.job.yml').replaceAll('__JOB__', releaseJob)
  return { text: fromLines(appendJob(lines, job)), notes: [`${file}: the job hub added after ${releaseJob}`], changed: true }
}

// The steps that make a release: GoReleaser, or creating a GitHub release.
const RELEASES = [/^goreleaser\/goreleaser-action@/, /^softprops\/action-gh-release@/, /^ncipollo\/release-action@/]
export const makesRelease = (step) => RELEASES.some((r) => r.test(step.uses || '')) || /\bgh release create\b/.test(step.run || '')
