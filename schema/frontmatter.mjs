// The YAML subset of the frontmatter of SKILL.md. It lives next to the
// schema so that schema/vet.mjs runs from a copy of this folder alone; the
// rest of the package imports it through scripts/lib.mjs.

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
