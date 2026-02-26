// The contract of Hugs as this action holds it: the number of the package
// copied into dist/schema/hugs/, the type of the showcases it writes to, the cue
// vet of a record with that package, and the gate of hugs.json, the
// configuration of a showcase. The standalone validator runs from the
// bundle via schema/vet.mjs.
//
// dist/schema/hugs/*.cue is the package of octolab/hugs, copied without a change:
// a record is checked with the definitions of its type there, #SkillsRecord,
// #SkillsVersion, #SkillsRef and #Neighbor, never with a port of their
// rules.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { CONTRACT } from '@octolab/hugs/contract'
import { CueError, schemaDirectory, schemaFiles, vetFiles as vetSchemaFiles } from '@octolab/hugs/cue'

export { CONTRACT }
// The type of the showcases this action writes to.
export const TYPE = 'skills'

export const PACKAGE = schemaFiles(schemaDirectory(import.meta.url))
// The formats of the inventory, which the package does not hold.
export const INVENTORY = fileURLToPath(new URL('../schema/inventory.cue', import.meta.url))

// CueRunError: cue could not run; not a problem of the files.
export class CueRunError extends Error {}

// vetFiles runs cue vet of a definition over files, with the package (or
// the schema files given), and returns the lines cue reports, empty when the
// files pass. cue is the path of the binary, or "cue" on PATH.
export function vetFiles(cue, definition, files, schema = PACKAGE) {
  try {
    return vetSchemaFiles(cue, definition, schema, files)
  } catch (err) {
    if (err instanceof CueError) throw new CueRunError(err.message)
    throw err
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
