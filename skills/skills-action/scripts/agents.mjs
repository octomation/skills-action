// The blocks of the OctoLab hubs in a publisher's AGENTS.md: the common block
// hub:presentation and one block per channel (brew, install, skills,
// vanity). The insertion is the exact algorithm the four connection skills
// share (presentation-block.md, revision 5: rule 1 on trailing blank lines,
// rule 10 on refusals that write nothing and exit 1), so that any order of the skills
// gives the same bytes. No dependencies; Node 22 or later.

export const CHANNELS = ['brew', 'install', 'skills', 'vanity']
const OPEN = /^<!-- hub:([a-z]+) v(\d+) -->$/
const CLOSE = /^<!-- \/hub:([a-z]+) -->$/
const HEADING = /^(#{1,6})[ \t]+(.*)$/
// A fence opens with ``` or ~~~; a backtick fence's info string has no
// backtick (```x``` on one line is inline code, CommonMark 4.5).
const FENCE = /^ {0,3}(`{3,}(?![^`]*`)|~{3,})/

// parseBlock reads a canonical block: its marker lines and the text between.
export function parseBlock(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const open = OPEN.exec(lines[0])
  const close = CLOSE.exec(lines.at(-1))
  if (!open || !close || open[1] !== close[1]) throw new Error('a block starts with <!-- hub:<name> vN --> and ends with <!-- /hub:<name> -->')
  return { name: open[1], version: Number(open[2]), lines }
}

// scan finds the headings and the hub blocks outside code blocks.
function scan(lines) {
  const headings = []
  const blocks = []
  let fence = null
  let open = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const f = FENCE.exec(line)
    if (fence) {
      const c = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (c && c[1][0] === fence[0] && c[1].length >= fence.length) fence = null
      continue
    }
    if (f) {
      fence = f[1]
      continue
    }
    const o = OPEN.exec(line)
    if (o && !open) {
      open = { name: o[1], version: Number(o[2]), start: i }
      continue
    }
    const c = CLOSE.exec(line)
    if (c && open && c[1] === open.name) {
      blocks.push({ ...open, end: i })
      open = null
      continue
    }
    if (open) continue
    const h = HEADING.exec(line)
    if (h) headings.push({ i, level: h[1].length, text: h[2] })
  }
  return { headings, blocks }
}

const isRelease = (text) => /[rR][eE][lL][eE][aA][sS]/.test(text) || /[рР]елиз/.test(text)

// render puts the block at the level of its section: ### of the canonical
// text becomes level + 1, #### level + 2 and so on.
export function render(block, level) {
  return block.lines.map((line) => {
    const h = /^(#{3,6})( .*)$/.exec(line)
    return h ? '#'.repeat(Math.min(6, h[1].length - 3 + level + 1)) + h[2] : line
  })
}

// Headings do not count when a block is compared with its canonical text.
const normal = (lines) => lines.map((l) => l.replace(/^#{1,6} /, '# ')).join('\n')

const sectionLevel = (headings, at) => {
  const above = headings.filter((h) => h.i < at).at(-1)
  return above ? above.level : 2
}

// insert puts one block into the text of AGENTS.md. Returns { text, notes }:
// notes say what was done or left for a person (a newer block, a block
// changed by hand, a new release section).
export function insert(text, block) {
  const notes = []
  const trailing = text === '' || text.endsWith('\n')
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n')
  let { headings, blocks } = scan(lines)
  const existing = blocks.find((b) => b.name === block.name)

  if (existing) {
    const level = sectionLevel(headings, existing.start)
    const current = lines.slice(existing.start, existing.end + 1)
    const wanted = render(block, level)
    if (existing.version > block.version) {
      notes.push(`hub:${block.name}: the file has v${existing.version}, newer than v${block.version} of this skill; left as it is`)
    } else if (existing.version < block.version) {
      lines.splice(existing.start, current.length, ...wanted)
      notes.push(`hub:${block.name}: v${existing.version} replaced with v${block.version}`)
    } else if (normal(current) !== normal(wanted)) {
      lines.splice(existing.start, current.length, ...wanted)
      notes.push(`hub:${block.name}: the text was changed by hand; replaced with the canonical one:\n${diff(current, wanted)}`)
    }
    return { text: lines.join('\n') + (trailing ? '\n' : ''), notes }
  }

  let section = headings.find((h) => (h.level === 2 || h.level === 3) && isRelease(h.text))
  if (!section) {
    if (lines.length && lines.at(-1) !== '') lines.push('')
    lines.push('## Before a release')
    notes.push('AGENTS.md had no section about releases: added "## Before a release" at the end')
    ;({ headings, blocks } = scan(lines))
    section = headings.at(-1)
  }

  // Where it goes.
  const channels = blocks.filter((b) => CHANNELS.includes(b.name))
  const common = blocks.find((b) => b.name === 'presentation')
  let at
  let level = section.level
  if (block.name === 'presentation') {
    if (channels.length) {
      const first = channels[0]
      level = sectionLevel(headings, first.start)
      lines.splice(first.start, 0, ...render(block, level), '')
      return { text: lines.join('\n') + (trailing ? '\n' : ''), notes }
    }
    at = null
  } else {
    const before = channels.filter((b) => b.name < block.name).sort((a, b) => (a.name < b.name ? -1 : 1)).at(-1) || common
    at = before ?? null
  }

  if (at) {
    level = sectionLevel(headings, at.start)
    const rendered = render(block, level)
    lines.splice(at.end + 1, 0, '', ...rendered)
    const next = at.end + 2 + rendered.length
    if (next < lines.length && lines[next] !== '') lines.splice(next, 0, '')
  } else {
    // Right after the heading of the section and one empty line.
    const rendered = render(block, level)
    let p = section.i + 1
    if (p < lines.length && lines[p] === '') p++
    else lines.splice(p++, 0, '')
    lines.splice(p, 0, ...rendered)
    const next = p + rendered.length
    if (next < lines.length && lines[next] !== '') lines.splice(next, 0, '')
  }
  return { text: lines.join('\n') + (trailing ? '\n' : ''), notes }
}

// refusal is rule 10 of presentation-block.md (revision 4): the reason and the
// line why the skill writes nothing, or null. A carriage return; a code fence
// left open (a section added at the end would land inside it); a hub marker
// that opens without closing or closes without opening; a block twice.
// Markers inside code blocks are text, as in scan.
export function refusal(text) {
  const cr = text.indexOf('\r')
  if (cr >= 0) return `line ${text.slice(0, cr).split('\n').length}: a carriage return (U+000D); convert the file to \\n line ends first`
  const lines = text.split('\n')
  let fence = null
  let open = null
  const seen = new Map()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (fence) {
      const c = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (c && c[1][0] === fence.mark[0] && c[1].length >= fence.mark.length) fence = null
      continue
    }
    const f = FENCE.exec(line)
    if (f) {
      fence = { mark: f[1], line: i + 1 }
      continue
    }
    const o = OPEN.exec(line)
    const c = CLOSE.exec(line)
    if (o) {
      if (open) return `line ${i + 1}: <!-- hub:${o[1]} --> opens inside hub:${open.name}, opened at line ${open.line} and not closed`
      if (seen.has(o[1])) return `line ${i + 1}: the block hub:${o[1]} again; it is already at line ${seen.get(o[1])}`
      open = { name: o[1], line: i + 1 }
      seen.set(o[1], i + 1)
    } else if (c) {
      if (!open) return `line ${i + 1}: <!-- /hub:${c[1]} --> closes a block that was not opened`
      if (c[1] !== open.name) return `line ${i + 1}: <!-- /hub:${c[1]} --> closes hub:${open.name}, opened at line ${open.line}`
      open = null
    }
  }
  if (fence) return `line ${fence.line}: a code fence ${fence.mark} that is not closed`
  if (open) return `line ${open.line}: <!-- hub:${open.name} --> is not closed`
  return null
}

// connect inserts the common block and then the block of the channel, and
// turns a step about og.png into thumb.png (rule 8 of edition 7); a refusal
// of rule 10 throws, and nothing is written.
export function connect(text, common, channel) {
  const why = refusal(text)
  if (why) throw new Error(`AGENTS.md: ${why}; nothing written`)
  const a = insert(text, common)
  const b = insert(a.text, channel)
  const c = ogSteps(b.text)
  return { text: c.text, notes: [...a.notes, ...b.notes, ...c.notes] }
}

// ogSteps changes a line about og.png outside the hub blocks into one about
// docs/public/thumb.png, the picture of the hubs and of og:image (rule 8 of
// edition 7, owner's decision 9: the only change outside the markers), and
// shows each change.
const OG = /\bog\.png\b/
// Lines that may contradict thumb.png: a size or a check of the geometry of
// the picture. Named, never changed: that is the owner's work.
const GEOMETRY = /\b\d{3,4}\s*[x×]\s*\d{3,4}\b|\bassert\b.*\b(size|width|height)\b|\b(width|height)\s*[=:]\s*\d{3,4}\b/

export function ogSteps(text) {
  const lines = text.split('\n')
  const { blocks } = scan(lines)
  const inside = (i) => blocks.some((b) => i >= b.start && i <= b.end)
  const notes = []
  const out = lines.map((line, i) => {
    if (inside(i) || !OG.test(line)) return line
    const next = line.replace(new RegExp(OG.source, 'g'), 'thumb.png')
    notes.push(`AGENTS.md:${i + 1}: the step about og.png now names thumb.png, the picture the hubs read (the same file as og:image):\n- ${line}\n+ ${next}`)
    return next
  })
  // Once a line names thumb.png, the sizes and checks of the picture near
  // it are named for the owner (rule 8): the skill does not change them.
  if (notes.length || out.some((l, i) => !inside(i) && /\bthumb\.png\b/.test(l))) {
    out.forEach((l, i) => {
      if (!inside(i) && GEOMETRY.test(l)) notes.push(`AGENTS.md:${i + 1}: check against thumb.png (a size or a check of the picture; not changed, the owner's work): ${l.trim()}`)
    })
  }
  return { text: out.join('\n'), notes }
}

// diff is a plain line diff for a note: removed lines, then added ones.
function diff(a, b) {
  const out = []
  for (const l of a) if (!b.includes(l)) out.push(`- ${l}`)
  for (const l of b) if (!a.includes(l)) out.push(`+ ${l}`)
  return out.join('\n')
}
