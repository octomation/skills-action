#!/usr/bin/env node
// check: before the tag, on the publisher's working copy
// (docs/content/check.md). It prints the preview of the card — repository_id,
// repository, project.*, thumb, the fields of the channel known before a
// release and the digest of the main skill as it is now; no schema, type,
// profile, written_by, neighbors, tag, sha, published_at, slogan,
// links.release — and the warnings of its fields. It refuses where publish
// would write null or refuse: an error of form, a bad input, the skill
// contract, the identity of the repository and, when the showcase can be
// read, the gate (does it admit this repository?); and where the plugin
// name stands in ownership.yml of the showcase: yours, free (the first
// publication claims it) or held by another repository, a refusal. The
// contract does not apply to the preview.
//
// Environment of the action:
//   HUB_PATH                the working copy (input path, default .)
//   TOOL, EXTRA_SKILLS, PLATFORMS, EMBEDDED, BINARY, MCP, GUIDE
//   SOURCE_TAG              optional: the tag to come; metadata.version must match it
//   CALLER_REPOSITORY_ID    github.repository_id
//   CALLER_REPOSITORY       github.repository
//   SOURCE_TOKEN            reads the repository (github.token)
//   CATALOG_REPOSITORY      optional: the showcase, owner/name; its
//                           ownership.yml is read without a token when it
//                           is public
//   CATALOG_TOKEN           optional, with CATALOG_REPOSITORY: check the gate
//                           too, and read ownership.yml of a private showcase
//   GITHUB_OUTPUT           step outputs: decision (pass or refuse), changed
//                           (false), record (the preview); the warnings go
//                           to the log as ::warning title=skills-action::
//                           lines

import { execFileSync } from 'node:child_process'

import { showcaseProblem } from '../schema/contract.mjs'
import { warning } from './attention.mjs'
import { DICTIONARIES, buildCore, outsideDictionary } from './core.mjs'
import { client } from './github.mjs'
import { githubHub } from './hub.mjs'
import { checkSkill, digestFiles, isMain, parseVersion } from './lib.mjs'
import { FILE as OWNERSHIP, MISSING, earlyCheck, readShowcaseFile } from './ownership.mjs'
import { GATE, PublishError, admits, gateRefusal, parseGate, renamedWarning, writeOutputs } from './publish.mjs'
import { parseInputs, skillMeta } from './record.mjs'
import { dirSource, githubSource } from './source.mjs'

export const TOPICS_MAX = 20
const AXES = ['kind', 'theme', 'family', 'status']
const RELEASE_FIELDS = new Set(['tag', 'sha', 'published_at', 'slogan', 'links.release'])

// occupancy of topics: how many of the 20 places are taken and how many are
// missing to declare the axes kind, theme and family that have no topic yet.
export function occupancy(topics) {
  const used = topics.length
  const need = ['kind', 'theme', 'family'].filter((a) => !topics.some((t) => t.startsWith(`${a}--`))).length
  return { used, max: TOPICS_MAX, missing: Math.max(0, used + need - TOPICS_MAX), need }
}

// check returns { ok, preview, warnings, refusals, occupancy }. inputs as for
// publish (tag optional); source reads the working copy and the API; hub,
// when given, answers the gate and holds the records of the showcase;
// ownership, when given, reads ownership.yml of the showcase: { text } or
// { unreadable } (readShowcaseFile); without it the hub's file is read.
export async function check(inputs, { source, hub = null, ownership = null, log = console.log }) {
  const { tool } = inputs
  const refusals = []
  if (!tool) throw new PublishError('tool is required')
  const ch = parseInputs(tool, inputs)
  refusals.push(...ch.errors)
  refusals.push(...ch.warnings.map((w) => `${w.field}: ${w.detail}`))
  const names = [tool, ...ch.extra]

  let version = null
  if (inputs.tag) {
    const v = inputs.tag.replace(/^v/, '')
    const parsed = parseVersion(v)
    if (!inputs.tag.startsWith('v') || !parsed) refusals.push(`${inputs.tag}: release tags look like vX.Y.Z`)
    else if (parsed.pre.length) refusals.push(`${inputs.tag}: prereleases are not published to the hub`)
    else version = v
  }

  const repo = await source.repo()
  if (inputs.callerId && String(repo.id) !== String(inputs.callerId)) {
    refusals.push(`the workflow runs in repository ${inputs.callerId}, but the source is ${repo.full_name} (${repo.id})`)
  }
  if (hub) {
    try {
      // The showcase takes the card only with its hugs.json, as publish reads it.
      const showcase = showcaseProblem(await hub.read('hugs.json'), hub.repository || 'the showcase')
      if (showcase) refusals.push(showcase)
      const raw = await hub.variable(GATE)
      const { admitted, renamed } = raw === null || raw === undefined || raw === '' ? { admitted: false } : admits(parseGate(raw), repo)
      if (!admitted) refusals.push(gateRefusal(hub.repository, repo, raw))
      else if (renamed) log(renamedWarning(hub.repository, repo))
    } catch (err) {
      refusals.push(err.message)
    }
  } else {
    log(`note: the gate ${GATE} is not checked: no showcase token (inputs catalog-repository and token)`)
  }
  // Where the plugin name stands in ownership.yml of the showcase.
  const showcase = inputs.catalog || hub?.repository
  let read = null
  if (ownership) read = await ownership()
  else if (hub) {
    // the hub read hugs.json already: no file of the name is a missing one
    const bytes = await hub.read(OWNERSHIP).then(
      (b) => b ?? false,
      () => null,
    )
    read = bytes ? { text: bytes.toString('utf8') } : bytes === false ? { missing: `${showcase || 'the showcase'}: ${MISSING}` } : { unreadable: `not checked: ${OWNERSHIP} of ${showcase || 'the showcase'} is not readable` }
  }
  if (read) {
    const early = earlyCheck(read, tool, repo.id)
    if (early.refusal) refusals.push(early.refusal)
    // no file, or one that cannot be read: a warning of its own, in Needs attention
    else if (early.warning) log(warning(early.warning, { title: OWNERSHIP }))
    else log(`${OWNERSHIP}: ${early.note}`)
  } else log(`${OWNERSHIP} is not checked: no catalog-repository`)

  const skills = []
  const skillWarnings = []
  let range = null
  for (const [i, name] of names.entries()) {
    const path = `skills/${name}`
    const files = await source.dir(path, null)
    if (!files.size) {
      refusals.push(`${path}: no files`)
      continue
    }
    const { errors, frontmatter } = checkSkill(tool, files, name)
    refusals.push(...errors.map((e) => `${path}/${e}`))
    if (errors.length) continue
    // The tag to come carries metadata.version: a prerelease is never published.
    if (parseVersion(frontmatter.metadata.version)?.pre.length) {
      refusals.push(`${path}/SKILL.md metadata.version ${frontmatter.metadata.version}: prereleases are not published to the hub`)
    }
    if (version && frontmatter.metadata.version !== version) {
      refusals.push(`${path}/SKILL.md metadata.version ${frontmatter.metadata.version} does not match ${inputs.tag}`)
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
  const digest = skills[0]?.name === tool ? skills[0].digest : null
  for (const s of skills) {
    delete s.version
    delete s.digest
  }

  const readme = await source.file('README.md', null)
  const thumbBytes = await source.file('docs/public/thumb.png', null)
  const { core, diagnostics } = buildCore({ repo, previewGuide: source.previewGuide ?? (() => undefined), release: null, readme, thumb: thumbBytes }, { channel: 'skills' })
  const own = diagnostics.filter((d) => !RELEASE_FIELDS.has(d.field))
  const warnings = [...own.filter((d) => d.class !== 'form-error'), ...skillWarnings]
  const formErrors = own.filter((d) => d.class === 'form-error')
  refusals.push(...formErrors.map((d) => `${d.field}: error of form (${d.code}${d.detail ? `: ${d.detail}` : ''})`))
  const topics = repo.topics || []
  const occ = formErrors.some((d) => d.field === 'project.series' || AXES.some((a) => d.field === `project.${a}`)) ? occupancy(topics) : null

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
  return { ok: refusals.length === 0, preview, warnings, refusals, occupancy: occ, axes: axesRead, outside: outsideDictionary(axesRead) }
}

// print writes the result the way the action logs it.
export function print(res, write = (s) => process.stdout.write(s)) {
  write(`preview:\n${JSON.stringify(res.preview, null, 2)}\n`)
  if (res.axes) write(`axes: ${AXES.map((a) => `${a}=${res.axes[a] ?? '-'}`).join(' ')}\n`)
  for (const o of res.outside || []) write(`info: project.${o.axis}: ${o.axis}--${o.value} is not in the values in use today (${DICTIONARIES[o.axis].join(', ')}); the hubs show it as is\n`)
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
  '--extra-skills': 'EXTRA_SKILLS',
  '--platforms': 'PLATFORMS',
  '--embedded': 'EMBEDDED',
  '--binary': 'BINARY',
  '--mcp': 'MCP',
  '--guide': 'GUIDE',
  '--tag': 'SOURCE_TAG',
  '--repository': 'CALLER_REPOSITORY',
  '--hub': 'CATALOG_REPOSITORY',
}

export function envFromArgs(args, env) {
  const out = { ...env }
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s)
    if (!FLAGS[flag]) throw new PublishError(`check: unknown option ${flag}; options: ${Object.keys(FLAGS).join(' ')}`)
    out[FLAGS[flag]] = inline ?? args[++i] ?? ''
  }
  return out
}

// originOf reads owner/name from the remote origin of a working copy.
function originOf(path) {
  try {
    const url = execFileSync('git', ['-C', path, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url)?.[1] || null
  } catch {
    return null
  }
}

export async function main() {
  let env = process.env
  try {
    env = envFromArgs(process.argv.slice(2), env)
    if (!env.CALLER_REPOSITORY_ID && !env.CALLER_REPOSITORY) env.CALLER_REPOSITORY = originOf(env.HUB_PATH || '.')
    if (!env.CALLER_REPOSITORY_ID && !env.CALLER_REPOSITORY) throw new PublishError('check: name the repository with --repository owner/name')
    if (!env.SOURCE_TOKEN && env.GITHUB_TOKEN) env.SOURCE_TOKEN = env.GITHUB_TOKEN
    const api = client(env.SOURCE_TOKEN)
    const source = dirSource(env.HUB_PATH || '.', githubSource(api.rest, env.CALLER_REPOSITORY_ID || env.CALLER_REPOSITORY, api.raw))
    const hub = env.CATALOG_REPOSITORY && env.CATALOG_TOKEN ? githubHub(client(env.CATALOG_TOKEN), env.CATALOG_REPOSITORY) : null
    // ownership.yml: the public file without a token, else the API with the
    // showcase token, else with the token that reads the repository.
    const ownership = env.CATALOG_REPOSITORY ? () => readShowcaseFile(env.CATALOG_REPOSITORY, { rest: env.CATALOG_TOKEN ? client(env.CATALOG_TOKEN).rest : api.rest }) : null
    const res = await check(
      {
        tool: env.TOOL,
        extraSkills: env.EXTRA_SKILLS,
        platforms: env.PLATFORMS,
        embedded: env.EMBEDDED,
        binary: env.BINARY,
        mcp: env.MCP,
        guide: env.GUIDE,
        tag: env.SOURCE_TAG,
        callerId: env.CALLER_REPOSITORY_ID,
        catalog: env.CATALOG_REPOSITORY,
      },
      { source, hub, ownership },
    )
    print(res)
    writeOutputs({ decision: res.ok ? 'pass' : 'refuse', changed: false, record: JSON.stringify(res.preview) })
    if (!res.ok) process.exit(1)
  } catch (err) {
    console.error(`::error::${err.message}`)
    writeOutputs({ decision: 'refuse', changed: false })
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
