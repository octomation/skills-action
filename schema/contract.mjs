// The contract of Hugs as this action holds it: the number of the package
// copied into dist/schema/hugs/, the type of the showcases it writes to, the cue
// vet of a record with that package, and the gate of hugs.json, the
// configuration of a showcase. It imports nothing outside node: vet.mjs
// runs from this folder.
//
// dist/schema/hugs/*.cue is the package of octolab/hugs, copied without a change:
// a record is checked with the definitions of its type there, #SkillsRecord,
// #SkillsVersion, #SkillsRef and #Neighbor, never with a port of their
// rules.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The number of the contract the package of dist/schema/hugs/ is.
export const CONTRACT = 1
// The type of the showcases this action writes to.
export const TYPE = 'skills'

const HUGS = fileURLToPath(new URL(
  typeof HUGS_BUNDLED !== 'undefined' && HUGS_BUNDLED ? '../schema/hugs/' : '../dist/schema/hugs/',
  import.meta.url,
))
// The files of the package, in name order.
export const PACKAGE = readdirSync(HUGS)
  .filter((name) => name.endsWith('.cue'))
  .sort()
  .map((name) => join(HUGS, name))
// The formats of the inventory, which the package does not hold.
export const INVENTORY = fileURLToPath(new URL('../schema/inventory.cue', import.meta.url))

// CueRunError: cue could not run; not a problem of the files.
export class CueRunError extends Error {}

// vetFiles runs cue vet of a definition over files, with the package (or
// the schema files given), and returns the lines cue reports, empty when the
// files pass. cue is the path of the binary, or "cue" on PATH.
export function vetFiles(cue, definition, files, schema = PACKAGE) {
  try {
    execFileSync(cue, ['vet', '-c', '-d', definition, ...schema, ...files], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })
    return []
  } catch (err) {
    if (err.status === undefined || err.status === null) throw new CueRunError(`running ${cue} vet: ${err.message}`)
    const text = `${err.stderr || ''}${err.stdout || ''}`.trim()
    return text ? text.split('\n') : [`cue vet exited with ${err.status}`]
  }
}

// vetValue checks one value, written as JSON to a file of its own, against
// a definition of the package.
export function vetValue(cue, definition, value, name = 'value.json') {
  const dir = mkdtempSync(join(tmpdir(), 'skills-contract-'))
  try {
    const file = join(dir, name)
    writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
    return vetFiles(cue, definition, [file]).map((line) => line.replaceAll(dir, '.'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// showcaseProblem judges hugs.json of a showcase, as its bytes or null when
// there is none: the action writes only to a showcase of its type that
// accepts its contract. Returns what is wrong, or null. The showcase names
// the highest number it accepts; a newer one than this action's is fine.
// contract is the number the action writes, CONTRACT.
export function showcaseProblem(bytes, showcase = 'the showcase', contract = CONTRACT) {
  if (bytes === null || bytes === undefined) return `${showcase} has no hugs.json at its root, so it takes no records of contract ${contract}; its owner adds the file, or the publisher names another showcase`
  let config
  try {
    config = JSON.parse(Buffer.from(bytes).toString('utf8'))
  } catch {
    return `hugs.json of ${showcase}: not JSON`
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return `hugs.json of ${showcase}: not a JSON object`
  if (config.type !== TYPE) return `hugs.json of ${showcase}: a showcase of type ${JSON.stringify(config.type ?? null)}; skills-action writes to a showcase of type ${TYPE}`
  if (!Number.isSafeInteger(config.schema) || config.schema < 1) return `hugs.json of ${showcase}: schema ${JSON.stringify(config.schema ?? null)} is not the number of a contract`
  if (config.schema < contract) return `hugs.json of ${showcase}: the showcase accepts contract ${config.schema}, and this action writes contract ${contract}; the showcase moves to a version of Hugs that accepts it first`
  return null
}
