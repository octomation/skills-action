#!/usr/bin/env node
// check: before the tag, on the publisher's working copy, with zero network
// calls (docs/content/docs/check.md). It reads repository metadata from an
// explicit local JSON input (event-file or repository-file), reads
// skills/<name>, README.md, docs/public/thumb.png and .github/hugs.json from
// the working copy, and prints the preview of the card — repository_id,
// repository, project.*, thumb, the fields of the channel known before a
// release and the digest of the main skill as it is now; no schema, type,
// profile, written_by, neighbors, tag, sha, published_at, slogan,
// links.release — and the warnings of its fields. It refuses where publish
// would write null or refuse: an error of form, a bad input, the skill
// contract, and a repository identity mismatch against GITHUB_REPOSITORY or
// GITHUB_REPOSITORY_ID. The contract does not apply to the preview.
//
// Environment of the action:
//   HUB_PATH                the working copy (input path, default .)
//   EVENT_FILE              path to a GitHub Actions event payload JSON file
//   REPOSITORY_FILE         path to a bare GitHub repository JSON object file
//   TOOL, SKILLS, PLATFORMS, EMBEDDED, BINARY, BINARY_AGENTS, MCP, GUIDE
//   SOURCE_TAG              optional: the tag to come; metadata.version must match it
//   CALLER_REPOSITORY       optional: github.repository (cross-checked against repo.full_name)
//   CALLER_REPOSITORY_ID    optional: github.repository_id (cross-checked against repo.id)
//   GITHUB_OUTPUT           step outputs: decision (pass or refuse), changed
//                           (false), record (the preview); the warnings go
//                           to the log as ::warning title=skills-action::
//                           lines

import { workingGuide } from '@octolab/hugs/project'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { warning } from './attention.mjs'
import { DICTIONARIES, buildCore, outsideDictionary } from './core.mjs'
import { EventInputError, REPOSITORY, checkRepositoryIdentity, loadRepository, validateRepository } from './event.mjs'
import { checkSkill, digestFiles, isMain, parseVersion } from './lib.mjs'
import { writeOutputs } from './publish.mjs'
import { parseInputs, skillMeta } from './record.mjs'
import { SourceError, readTree } from './source.mjs'

export const TOPICS_MAX = 20
const AXES = ['kind', 'theme', 'family', 'status']
const RELEASE_FIELDS = new Set(['tag', 'sha', 'published_at', 'slogan', 'links.release'])

export class UsageError extends Error {
  constructor(message) {
    super(message)
    this.name = 'UsageError'
  }
}

const readLocal = (root, rel) => {
  const p = join(root, ...rel.split('/'))
  return existsSync(p) && statSync(p).isFile() ? readFileSync(p) : null
}

// occupancy of topics: how many of the 20 places are taken and how many are
// missing to declare the axes kind, theme and family that have no topic yet.
export function occupancy(topics) {
  const used = topics.length
  const need = ['kind', 'theme', 'family'].filter((a) => !topics.some((t) => t.startsWith(`${a}--`))).length
  return { used, max: TOPICS_MAX, missing: Math.max(0, used + need - TOPICS_MAX), need }
}

// check runs one pure, zero-network check and returns
// { ok, preview, warnings, refusals, notes, occupancy, axes, outside }.
// inputs: { path, eventFile, repositoryFile, repo, tool, skills,
// platforms, embedded, binary, binaryAgents, mcp, guide, tag, callerRepository, callerId }.
// opts: { cwd, allowStdin, stdin, readFile, readDir, previewGuide }.
export function check(inputs = {}, opts = {}) {
  const { tool } = inputs
  if (!tool) throw new UsageError('tool is required')
  const path = inputs.path || opts.cwd || process.cwd()
  if (inputs.callerRepository && !REPOSITORY.test(inputs.callerRepository)) {
    throw new UsageError(`the repository ${inputs.callerRepository} is not owner/name`)
  }

  let repo
  try {
    if (inputs.repo !== undefined) {
      if (inputs.eventFile || inputs.repositoryFile) {
        throw new UsageError('repo cannot be combined with event-file or repository-file')
      }
      repo = validateRepository(inputs.repo, 'repository')
    } else {
      repo = loadRepository({
        eventFile: inputs.eventFile,
        repositoryFile: inputs.repositoryFile,
        cwd: path,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin,
      })
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message)
    throw err
  }

  const refusals = []
  refusals.push(...checkRepositoryIdentity(repo, { repository: inputs.callerRepository, repositoryId: inputs.callerId }))

  const ch = parseInputs(tool, inputs)
  refusals.push(...ch.errors)
  refusals.push(...ch.warnings.map((w) => `${w.field}: ${w.detail}`))
  const names = ch.errors.length ? [] : ch.names

  let version = null
  if (inputs.tag) {
    const v = inputs.tag.replace(/^v/, '')
    const parsed = parseVersion(v)
    if (!inputs.tag.startsWith('v') || !parsed) refusals.push(`${inputs.tag}: release tags look like vX.Y.Z`)
    else if (parsed.pre.length) refusals.push(`${inputs.tag}: prereleases are not published to the hub`)
    else version = v
  }

  const readFile = opts.readFile || ((rel) => readLocal(path, rel))
  const readDir = opts.readDir || ((rel) => readTree(join(path, ...rel.split('/'))))
  const previewGuide = opts.previewGuide || (() => workingGuide(path))

  const skills = []
  const skillWarnings = []
  let range = null
  for (const [i, name] of names.entries()) {
    const dir = `skills/${name}`
    let files
    try {
      files = readDir(dir)
    } catch (err) {
      if (err instanceof SourceError) {
        refusals.push(err.message)
        continue
      }
      throw err
    }
    if (!files.size) {
      refusals.push(`${dir}: no files`)
      continue
    }
    const { errors, frontmatter } = checkSkill(tool, files, name)
    refusals.push(...errors.map((e) => `${dir}/${e}`))
    if (errors.length) continue
    // The tag to come carries metadata.version: a prerelease is never published.
    if (parseVersion(frontmatter.metadata.version)?.pre.length) {
      refusals.push(`${dir}/SKILL.md metadata.version ${frontmatter.metadata.version}: prereleases are not published to the hub`)
    }
    if (version && frontmatter.metadata.version !== version) {
      refusals.push(`${dir}/SKILL.md metadata.version ${frontmatter.metadata.version} does not match ${inputs.tag}`)
    }
    const meta = skillMeta(files, i)
    for (const w of meta.warnings) (w.class === 'form-error' ? refusals.push(`${w.field}: ${w.detail}`) : skillWarnings.push(w))
    skills.push({ name, summary: meta.summary, platforms: meta.platforms, version: frontmatter.metadata.version, digest: digestFiles(files) })
    if (i === 0) range = meta.range
  }
  // One release carries every skill: publish refuses differing versions at any tag.
  const versions = [...new Set(skills.map((s) => s.version))]
  if (versions.length > 1) refusals.push(`skills: metadata.version differs between the skills (${skills.map((s) => `${s.name} ${s.version}`).join(', ')}); one release carries them all`)
  // The platforms of the skills against the tool's: warnings, publish writes them as they are.
  const toolPlatforms = ch.platforms
  for (const [i, s] of skills.entries()) {
    const ref = i === 0 ? toolPlatforms : skills[0].platforms || toolPlatforms
    if (!s.platforms || !ref) continue
    const same = s.platforms.length === ref.length && s.platforms.every((p) => ref.includes(p))
    if (i === 0 && !same) skillWarnings.push({ field: 'skills[0].platforms', class: 'warning', code: 'platforms-main', detail: `the main skill names ${s.platforms.join(' ')}, the tool ${ref.join(' ')}` })
    if (i > 0 && !s.platforms.every((p) => ref.includes(p))) skillWarnings.push({ field: `skills[${i}].platforms`, class: 'warning', code: 'platforms-extra', detail: `${s.name} names ${s.platforms.join(' ')}, more than ${ref.join(' ')}` })
  }
  const digest = skills.length && skills[0].name === names[0] ? skills[0].digest : null
  for (const s of skills) {
    delete s.version
    delete s.digest
  }

  const readme = readFile('README.md')
  const thumbBytes = readFile('docs/public/thumb.png')
  const { core, diagnostics } = buildCore({ repo, previewGuide, release: null, readme, thumb: thumbBytes })
  const own = diagnostics.filter((d) => !RELEASE_FIELDS.has(d.field))
  const warnings = [...own.filter((d) => d.class !== 'form-error'), ...skillWarnings]
  const formErrors = own.filter((d) => d.class === 'form-error')
  refusals.push(...formErrors.map((d) => `${d.field}: error of form (${d.code}${d.detail ? `: ${d.detail}` : ''})`))
  const topics = repo.topics || []
  const occ = formErrors.some((d) => d.field === 'project.series' || AXES.some((a) => d.field === `project.${a}`)) ? occupancy(topics) : null

  const notes = []
  if (repo.fork && !core.project.upstream) {
    notes.push('project.upstream is null: repository is a fork, but parent.full_name is not in the input; publish reads it from the GitHub API')
  }

  const preview = {
    repository_id: core.repository_id,
    repository: core.repository,
    project: { name: tool, ...core.project },
    thumb: core.thumb,
    skills,
    tool_version_range: range,
    platforms: ch.platforms,
    surface: ch.surface,
    guide: ch.guide,
    digest,
  }
  // The axes as read: a value outside today's dictionary is shown,
  // neither a warning nor a refusal, so a typo like kind--clii is visible.
  const axesRead = Object.fromEntries(AXES.map((a) => [a, core.project[a]]))
  return { ok: refusals.length === 0, preview, warnings, refusals, notes, occupancy: occ, axes: axesRead, outside: outsideDictionary(axesRead) }
}

// print writes the result the way the action logs it.
export function print(res, write = (s) => process.stdout.write(s)) {
  write(`preview:\n${JSON.stringify(res.preview, null, 2)}\n`)
  if (res.axes) write(`axes: ${AXES.map((a) => `${a}=${res.axes[a] ?? '-'}`).join(' ')}\n`)
  for (const o of res.outside || []) write(`info: project.${o.axis}: ${o.axis}--${o.value} is not in the values in use today (${DICTIONARIES[o.axis].join(', ')}); the hubs show it as is\n`)
  for (const n of res.notes || []) write(`note: ${n}\n`)
  for (const w of res.warnings) write(`${warning(`${w.field}: ${w.class} (${w.code})${w.detail ? `: ${w.detail}` : ''}`)}\n`)
  if (res.occupancy) {
    const o = res.occupancy
    write(`topics: ${o.used} of ${o.max} places taken; ${o.missing ? `${o.missing} missing to declare ${o.need} more ax${o.need === 1 ? 'is' : 'es'}` : 'room enough'}\n`)
  }
  for (const r of res.refusals) write(`refused: ${r}\n`)
  write(res.ok ? 'check: OK\n' : `check: ${res.refusals.length} refusal(s)\n`)
}

// FLAGS are the options of `octolab-skills check` at a terminal; each sets
// the variable of the action's environment it names.
const FLAGS = {
  '--path': 'HUB_PATH',
  '--tool': 'TOOL',
  '--skills': 'SKILLS',
  '--platforms': 'PLATFORMS',
  '--embedded': 'EMBEDDED',
  '--binary': 'BINARY',
  '--binary-agents': 'BINARY_AGENTS',
  '--mcp': 'MCP',
  '--guide': 'GUIDE',
  '--tag': 'SOURCE_TAG',
  '--repository': 'CALLER_REPOSITORY',
  '--event-file': 'EVENT_FILE',
  '--repository-file': 'REPOSITORY_FILE',
}

const REJECTED_FLAGS = new Set(['--hub', '--catalog', '--catalog-repository', '--token'])

export function envFromArgs(args, env) {
  if (Object.hasOwn(env, 'EXTRA_SKILLS')) throw new UsageError('EXTRA_SKILLS was removed; set SKILLS instead')
  const out = { ...env }
  let listed = false
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s)
    if (REJECTED_FLAGS.has(flag)) {
      throw new UsageError(`check does not take ${flag}: check is pure and makes zero network calls`)
    }
    if (!FLAGS[flag]) throw new UsageError(`check: unknown option ${flag}; options: ${Object.keys(FLAGS).join(' ')}`)
    if (inline === undefined && i + 1 >= args.length) throw new UsageError(`check: ${flag} requires a value`)
    const value = inline ?? args[++i]
    if (flag === '--skills') {
      if (listed || !value.trim()) throw new UsageError('pass --skills once with the complete ordered list')
      listed = true
    }
    out[FLAGS[flag]] = value
  }
  return out
}

export function main() {
  let env = process.env
  try {
    env = envFromArgs(process.argv.slice(2), env)
    const res = check(
      {
        path: env.HUB_PATH || '.',
        eventFile: env.EVENT_FILE || '',
        repositoryFile: env.REPOSITORY_FILE || '',
        tool: env.TOOL,
        skills: env.SKILLS,
        platforms: env.PLATFORMS,
        embedded: env.EMBEDDED,
        binary: env.BINARY,
        binaryAgents: env.BINARY_AGENTS,
        mcp: env.MCP,
        guide: env.GUIDE,
        tag: env.SOURCE_TAG,
        callerRepository: env.CALLER_REPOSITORY || env.GITHUB_REPOSITORY || '',
        callerId: env.CALLER_REPOSITORY_ID || env.GITHUB_REPOSITORY_ID || '',
      },
      { allowStdin: env.SKILLS_ACTION_STDIN !== '0' },
    )
    print(res)
    writeOutputs({ decision: res.ok ? 'pass' : 'refuse', changed: false, record: JSON.stringify(res.preview) })
    if (!res.ok) process.exit(1)
  } catch (err) {
    console.error(`::error::${err.message}`)
    if (err instanceof UsageError || err instanceof EventInputError) process.exit(2)
    writeOutputs({ decision: 'refuse', changed: false })
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
