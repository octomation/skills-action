// A single plugin, two descriptions of the same skill tree. The reader
// works on local checkouts (vet and inspect) and immutable Git trees (publish).
import { isUtf8 } from 'node:buffer'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

// The first dual writers are skills-action v0.7.0 and Hugs v0.4.0.
// A republish updates written_by while provenance keeps its first publisher.
export function dualWriter(writer, firstMinor) {
  const version = /@v(\d+)\.(\d+)\.\d+$/.exec(writer)
  return version && (+version[1] > 0 || +version[2] >= firstMinor)
}

export const CLAUDE = '.claude-plugin/plugin.json'
export const NATIVE = '.antigravity-plugin/plugin.json'

// duplicateKey is the first key that an object of a JSON text holds twice,
// or null: JSON.parse keeps the last, and cue reads the text. text is valid
// JSON.
export function duplicateKey(text) {
  const stack = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      let j = i + 1
      while (text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      const top = stack.at(-1)
      if (top?.keys && top.expectKey) {
        const key = JSON.parse(text.slice(i, j + 1))
        if (top.keys.has(key)) return key
        top.keys.add(key)
        top.expectKey = false
      }
      i = j
    } else if (c === '{') stack.push({ keys: new Set(), expectKey: true })
    else if (c === '[') stack.push({})
    else if (c === '}' || c === ']') stack.pop()
    else if (c === ',' && stack.at(-1)?.keys) stack.at(-1).expectKey = true
  }
  return null
}

export function parseObject(bytes, unique = true) {
  if (!isUtf8(bytes)) throw new Error('invalid UTF-8')
  const text = bytes.toString('utf8')
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not a JSON object')
  const twice = unique ? duplicateKey(text) : null
  if (twice !== null) throw new Error(`the key ${JSON.stringify(twice)} twice; JSON.parse and cue would read it apart`)
  return value
}

// Only a completely absent directory is a legacy layout. Never follow
// symlinks in place of either manifest or its parent folder.
function localManifest(root, base, rel) {
  const path = join(root, base, rel)
  const dir = lstatSync(join(root, base, rel.split('/')[0]), { throwIfNoEntry: false })
  if (!dir) return null
  if (!dir.isDirectory() || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error('missing or not a regular file')
  return readFileSync(path)
}

export function manifests(root, base, required, problems, withoutCard = false) {
  const read = (rel, optional) => {
    try {
      const bytes = root instanceof Map ? root.get(rel) : localManifest(root, base, rel)
      if (bytes) return parseObject(bytes)
      if (!optional) throw new Error('missing or not a regular file')
    } catch (err) {
      problems.push(`${base}/${rel}: ${err.message}`)
    }
    return null
  }
  const native = read(NATIVE, !required)
  const plugin = read(CLAUDE, withoutCard && !native && !required)
  if (native && plugin && !isDeepStrictEqual(native, plugin)) problems.push(`${base}/${NATIVE}: differs from ${CLAUDE}`)
  return { plugin, native }
}

// An immutable tag has no live card to compare against. The plugin's
// identity and the primary description come from the release itself.
export function checkRelease(root, base, prov, primaryDescription, problems) {
  const { native } = manifests(root, base, dualWriter(prov.publisher, 7), problems, true)
  if (!native) return false
  if (native.name !== prov.tool || native.version !== prov.version || native.description !== primaryDescription()) {
    problems.push(`${base}/${NATIVE}: name, version or primary description differs from the release`)
  }
  return true
}
