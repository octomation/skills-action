// The YAML subset of the frontmatter of SKILL.md. It lives next to the
// schema so that schema/vet.mjs runs from a copy of this folder alone; the
// rest of the package imports it through scripts/lib.mjs.

import { isUtf8 } from 'node:buffer'

// parseFrontmatter reads the YAML subset SKILL.md may use and rejects the rest
// instead of guessing:
//
//   key: plain scalar          a string that YAML would also read as a string
//   key: "double" | 'single'   quoted strings
//   key: >- | > | |- | |       block scalars indented by two spaces
//   key:                       a map of the same key-value lines, indented by
//     sub: value               two spaces, one level deep
//
// Duplicate keys, flow collections, anchors, tags, and plain scalars YAML
// would type as booleans, nulls or numbers are errors.
export function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/)
  if (lines[0] !== '---') throw new Error('SKILL.md must start with a --- frontmatter line')
  const end = lines.indexOf('---', 1)
  if (end < 0) throw new Error('SKILL.md frontmatter has no closing --- line')
  const body = lines.slice(1, end)
  const data = {}
  let i = 0
  const indent = (line) => line.length - line.trimStart().length
  const blank = (line) => line.trim() === ''

  const scalar = (raw, where) => {
    const v = raw.trim()
    if (v.startsWith('"')) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(v)) throw new Error(`${where}: unterminated or trailing double-quoted string`)
      return JSON.parse(v)
    }
    if (v.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(v)) throw new Error(`${where}: unterminated or trailing single-quoted string`)
      return v.slice(1, -1).replaceAll("''", "'")
    }
    if (/^[[\]{}&*!|>@`%,?#-]/.test(v) && !/^-[^\s]/.test(v)) {
      throw new Error(`${where}: quote values that start with ${v[0]}`)
    }
    if (/:\s|\s#/.test(v)) throw new Error(`${where}: quote values that contain ": " or " #"`)
    if (/^(?:~|null|true|false|yes|no|on|off|y|n)$/i.test(v)) throw new Error(`${where}: quote "${v}", YAML reads it as a non-string`)
    if (/^[-+]?(?:\d[\d_]*(?:\.\d*)?(?:e[-+]?\d+)?|\.\d+|0x[\da-f]+|0o[0-7]+|\.inf|\.nan)$/i.test(v)) {
      throw new Error(`${where}: quote "${v}", YAML reads it as a number`)
    }
    return v
  }

  const block = (style, base, where) => {
    const out = []
    while (i < body.length && (blank(body[i]) || indent(body[i]) > base)) {
      if (!blank(body[i]) && indent(body[i]) !== base + 2) throw new Error(`${where}: block lines must be indented by ${base + 2} spaces`)
      out.push(blank(body[i]) ? '' : body[i].slice(base + 2))
      i++
    }
    while (out.length && out[out.length - 1] === '') out.pop()
    if (!out.length) throw new Error(`${where}: empty block scalar`)
    // Folding joins adjacent lines with a space; each empty line between
    // them stands for one newline.
    let joined = out.join('\n')
    if (style.startsWith('>')) {
      joined = ''
      let empty = 0
      for (const line of out) {
        if (line === '') {
          empty++
          continue
        }
        if (joined) joined += empty ? '\n'.repeat(empty) : ' '
        else if (empty) joined += '\n'.repeat(empty)
        joined += line
        empty = 0
      }
    }
    return style.endsWith('-') ? joined : joined + '\n'
  }

  const entries = (base, target, where) => {
    while (i < body.length) {
      const line = body[i]
      if (blank(line) || line.trimStart().startsWith('#')) {
        i++
        continue
      }
      if (indent(line) < base) return
      if (indent(line) !== base) throw new Error(`${where}: inconsistent indentation: ${line.trim()}`)
      const m = line.slice(base).match(/^([A-Za-z0-9_.-]+):(?:[ ]+(.*))?$/)
      if (!m) throw new Error(`${where}: unsupported line: ${line.trim()}`)
      const [, key, rest = ''] = m
      const at = where ? `${where}.${key}` : key
      if (Object.hasOwn(target, key)) throw new Error(`${at}: duplicate key`)
      i++
      if (/^[>|]-?$/.test(rest)) target[key] = block(rest, base, at)
      else if (rest === '') {
        if (base > 0) throw new Error(`${at}: only one level of nesting is supported`)
        const map = {}
        entries(base + 2, map, at)
        if (!Object.keys(map).length) throw new Error(`${at}: empty value`)
        target[key] = map
      } else target[key] = scalar(rest, at)
    }
  }

  entries(0, data, '')
  return { data, body: lines.slice(end + 1).join('\n') }
}

// agy 1.6.5 trims Unicode White_Space, preserving inner CRLF. The body
// returned by parseFrontmatter normalizes newlines, so count the source.
export function bodyProblem(source) {
  if (Buffer.isBuffer(source) && !isUtf8(source)) return 'invalid UTF-8'
  const text = source.toString('utf8')
  const end = /\n---(?:\r?\n|$)/.exec(text)
  if (!end || !/^---\r?\n/.test(text)) return 'missing frontmatter delimiters'
  const body = text.slice(end.index + end[0].length)
  const size = Buffer.byteLength(body.match(/\P{White_Space}(?:.*\P{White_Space})?/su)?.[0] ?? '')
  return size > 24000 ? `Antigravity loads only 24000 UTF-8 bytes of the ${size}-byte body; move details to a linked reference` : null
}

// fieldSpan reads a top-level field of the frontmatter of SKILL.md as
// parseFrontmatter does, and as hugs bundle does (fieldOf of hub/bundle.mjs
// of Hugs), which renames a copy of a skill in a bundle: the lines split on
// \n with a \r right before it dropped, read as UTF-8; a line `key:`, one or
// more spaces and the rest; the rest is a block scalar when it is exactly
// > >- | or |-, its lines indented by two characters of white space as
// String.prototype.trim knows it; otherwise it is the value with the white
// space at its ends trimmed, plain, in double quotes (JSON) or in single
// quotes. { value, start, end }: the value and its span in the bytes, from
// its first byte to its last, the white space at its ends left out; for a
// block from the indicator to the end of its last line that is not blank.
// Offsets are bytes of the source, so a byte that is no UTF-8 outside the
// span stays as it is. null when the field is not there. source: a Buffer
// or a string.
const isBlank = (text) => text.trim() === ''
const indentOf = (text) => text.length - text.trimStart().length
const bytesOf = (text) => Buffer.byteLength(text, 'utf8')

export function fieldSpan(source, key) {
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source, 'utf8')
  const lines = []
  for (let at = 0; at < bytes.length; ) {
    const nl = bytes.indexOf(0x0a, at)
    const stop = nl < 0 ? bytes.length : nl
    const end = nl >= 0 && stop > at && bytes[stop - 1] === 0x0d ? stop - 1 : stop
    lines.push({ start: at, end, text: bytes.subarray(at, end).toString('utf8') })
    at = nl < 0 ? bytes.length : nl + 1
  }
  if (lines[0]?.text !== '---') throw new Error('SKILL.md must start with a --- frontmatter line')
  const close = lines.findIndex((line, index) => index > 0 && line.text === '---')
  if (close < 0) throw new Error('SKILL.md frontmatter has no closing --- line')
  let found = null
  for (let i = 1; i < close; i++) {
    const { text: line } = lines[i]
    if (isBlank(line) || line.trimStart().startsWith('#') || indentOf(line) > 0) continue
    const m = line.match(/^([A-Za-z0-9_.-]+):(?:([ ]+)(.*))?$/)
    if (!m) throw new Error(`unsupported line: ${line.trim()}`)
    if (m[1] !== key) continue
    if (found) throw new Error(`${key}: duplicate key`)
    const rest = m[3] ?? ''
    // the key, its colon and the spaces after it are ASCII: one byte each
    const from = lines[i].start + m[1].length + 1 + (m[2]?.length ?? 0)
    if (rest === '') throw new Error(`${key}: not a string`)
    if (/^[>|]-?$/.test(rest)) {
      const body = []
      let last = i
      for (let j = i + 1; j < close && (isBlank(lines[j].text) || indentOf(lines[j].text) > 0); j++) {
        const content = lines[j].text
        if (!isBlank(content)) {
          if (indentOf(content) !== 2) throw new Error(`${key}: block lines must be indented by 2 spaces`)
          last = j
        }
        body.push(isBlank(content) ? '' : content.slice(2))
      }
      if (last === i) throw new Error(`${key}: empty block scalar`)
      const kept = body.slice(0, last - i)
      let value = kept.join('\n')
      if (rest.startsWith('>')) {
        value = ''
        let empty = 0
        for (const part of kept) {
          if (part === '') {
            empty++
            continue
          }
          if (value) value += empty ? '\n'.repeat(empty) : ' '
          else if (empty) value += '\n'.repeat(empty)
          value += part
          empty = 0
        }
      }
      if (!rest.endsWith('-')) value += '\n'
      found = { value, start: from, end: lines[last].end }
      i = last
      continue
    }
    const raw = rest.trim()
    const start = from + bytesOf(rest.slice(0, rest.length - rest.trimStart().length))
    const end = lines[i].end - bytesOf(rest.slice(rest.trimEnd().length))
    let value = raw
    if (raw.startsWith('"')) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(raw)) throw new Error(`${key}: unterminated or trailing double-quoted string`)
      value = JSON.parse(raw)
    } else if (raw.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(raw)) throw new Error(`${key}: unterminated or trailing single-quoted string`)
      value = raw.slice(1, -1).replaceAll("''", "'")
    }
    found = { value, start, end }
  }
  return found
}

// renameSkill is SKILL.md with the value of name replaced by the given name
// in double quotes, as hugs bundle writes a copy of a skill under another
// name in a bundle: the bytes before and after the value are the source's.
// A string in gives a string out, a Buffer a Buffer.
export function renameSkill(source, name) {
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source, 'utf8')
  const span = fieldSpan(bytes, 'name')
  if (!span) throw new Error('SKILL.md has no name in its frontmatter')
  const out = Buffer.concat([bytes.subarray(0, span.start), Buffer.from(JSON.stringify(name)), bytes.subarray(span.end)])
  if (fieldSpan(out, 'name')?.value !== name) throw new Error(`name cannot be replaced by ${name}`)
  return Buffer.isBuffer(source) ? out : out.toString('utf8')
}
