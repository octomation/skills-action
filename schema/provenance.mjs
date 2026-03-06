const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/

// isRelativePath reports whether path stays inside the repository.
export function isRelativePath(path) {
  return typeof path === 'string' && path !== '' && !path.startsWith('/') && !path.split('/').includes('..')
}

// isSkillName reports whether name may name a skill: kebab-case, at most 64
// characters, not only digits (an integer-like key would move to the front
// of a JSON object and break the main-first order of provenance.json).
export function isSkillName(name) {
  return typeof name === 'string' && NAME.test(name) && name.length <= 64 && !/^\d+$/.test(name)
}

// provenanceSkills reads the skills a provenance record published, as a map
// from name to { path, digest } in recorded order. A record without `skills`,
// written by v0.1 or for a single same-name skill, holds the main skill only.
export function provenanceSkills(record) {
  if (record.skills !== undefined) {
    if (!record.skills || typeof record.skills !== 'object' || Array.isArray(record.skills)) {
      throw new Error('provenance.json: skills must be a map from skill name to { path, digest }')
    }
    return new Map(Object.entries(record.skills).map(([n, s]) => [n, { path: s?.path, digest: s?.digest }]))
  }
  return new Map([[record.tool, { path: record.source?.path, digest: record.digest?.value }]])
}

// recordedSkills reads the skills that the provenance record of tool lists, as
// [name, { path, digest }] in recorded order, and refuses what a publisher
// never writes: a name that can't name a skill, a path that leaves the tool's
// repository, a record without the main skill. Messages name the file in the
// catalog. Digests are not checked here: their readers hash the files.
export function recordedSkills(record, tool) {
  const at = `plugins/${tool}/provenance.json`
  if (record === null || record === undefined) throw new Error(`${at}: must be a JSON object`)
  let list
  try {
    list = [...provenanceSkills(record)]
  } catch (err) {
    throw new Error(`plugins/${tool}/${err.message}`)
  }
  for (const [n, { path }] of list) {
    if (!isSkillName(n)) throw new Error(`${at}: ${JSON.stringify(n)} is not a skill name`)
    if (!isRelativePath(path)) throw new Error(`${at}: skill ${n} has a path outside the repository`)
    if (path !== `skills/${n}`) throw new Error(`${at}: skill ${n} must have path skills/${n}`)
  }
  if (record.tool !== tool) throw new Error(`${at}: tool must be ${tool}`)
  if (!list.length) throw new Error(`${at}: skills must not be empty`)
  const [primary, first] = list[0]
  if (first.path !== record.source?.path || first.digest !== record.digest?.value) {
    throw new Error(`${at}: skills.${primary} must match source.path and digest`)
  }
  return list
}
