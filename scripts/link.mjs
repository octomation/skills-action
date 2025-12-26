#!/usr/bin/env node
// link: what the neighbour hubs show of a tool published to a skills hub
// (docs/content/link.md).
//
//   link        one tool, from the inputs of publish and the tag: a JSON
//               object { url, install, skills } on stdout, in the file
//               link-file and in the output link; no link, no file
//   link --hub  every tool of a hub checkout, from its records: a JSON
//               object { "<repository_id>": { repository, url, install,
//               skills } }
//
// link reads no hub. Its network is the publisher's own repository through
// the API: is it public, is the tag there and released, are the skills at
// the tag. The url and the commands follow from the inputs by the rules
// below; they are the public part of the contract of this channel.
//
// Environment of the action:
//   TOOL, EXTRA_SKILLS, EMBEDDED, BINARY   inputs of the channel
//   SOURCE_TAG                             the tag (input tag)
//   CATALOG_REPOSITORY                     the hub, owner/name
//   CALLER_REPOSITORY_ID, CALLER_REPOSITORY, SOURCE_TOKEN
//   LINK_FILE                              where to write the link

import { mkdirSync, readdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { client } from './github.mjs'
import { isMain, parseVersion } from './lib.mjs'
import { PublishError, writeOutputs } from './publish.mjs'
import { parseInputs } from './record.mjs'
import { githubSource } from './source.mjs'

// HUBS: the public rule of the addresses of the skills catalogs. The card of
// a tool is <site>/tools/<tool>/; the plugin marketplace of the hub is named
// in .claude-plugin/marketplace.json of the hub, and repeated here so that
// link reads no hub. A hub not in this list gives no link.
export const HUBS = {
  'octolab/skills': { site: 'https://skills.octolab.org', marketplace: 'octolab' },
}

export const hubRule = (hub) => HUBS[(hub || '').toLowerCase()] || null

export const cardURL = (rule, tool) => `${rule.site}/tools/${tool}/`

// commands are the ready commands of a tool for its card's neighbours, the
// main one first (the ids of #Command in schema/record.cue): the plugin of the marketplace for Claude Code
// and for Codex, the skills CLI by name for every skill, and the tool's own
// binary when it installs its skills itself.
export function commands({ hub, rule, tool, skills, surface }) {
  const list = [
    { id: 'claude', command: `claude plugin install ${tool}@${rule.marketplace}` },
    { id: 'codex', command: `codex plugin add ${tool}@${rule.marketplace}` },
    { id: 'skills', command: `npx skills add ${hub} ${skills.map((s) => `--skill ${s}`).join(' ')}` },
  ]
  if (surface?.embedded && surface.binary) list.push({ id: 'binary', command: `${surface.binary} skill install --agent claude-code` })
  return list
}

export function linkOf({ hub, rule, tool, skills, surface }) {
  return { url: cardURL(rule, tool), install: commands({ hub, rule, tool, skills, surface }), skills }
}

// link computes the link of one tool, or null when there is none to give:
// a private repository, a tag that is not a release of this channel
// (vX.Y.Z, no pre-release, with a GitHub release that is neither a draft nor
// marked a pre-release), a hub without an address rule. A tag or a skill
// that is not there is an error: the inputs are wrong.
export async function link(inputs, { source, hub, log = console.log }) {
  const { tool, tag } = inputs
  if (!tool || !tag) throw new PublishError('link: tool and tag are required')
  const rule = hubRule(hub)
  if (!rule) {
    log(`no link: no address rule for the hub ${hub || '(none)'}; known: ${Object.keys(HUBS).join(', ')}`)
    return null
  }
  const parsed = /^v/.test(tag) ? parseVersion(tag.slice(1)) : null
  if (!parsed || parsed.pre.length) {
    log(`no link: ${tag} is not a release vX.Y.Z of the skills channel`)
    return null
  }
  const ch = parseInputs(tool, inputs)
  if (ch.errors.length) throw new PublishError(`link: ${ch.errors.join('; ')}`)
  let repo
  try {
    repo = await source.repo()
  } catch (err) {
    if (/is private$/.test(err.message)) {
      log('no link: the repository is private')
      return null
    }
    throw err
  }
  if (repo.private) {
    log('no link: the repository is private')
    return null
  }
  const resolved = await source.resolveTag(tag)
  if (!resolved) throw new PublishError(`link: ${repo.full_name} has no tag ${tag}`)
  // publish takes the files of a GitHub release only: no release, a draft
  // or a pre-release is a tag the hub does not publish, so no link either.
  const rel = await source.release(tag)
  if (!rel || rel.draft || rel.prerelease) {
    log(`no link: ${tag} has ${!rel ? 'no GitHub release' : rel.draft ? 'a draft release' : 'a release marked a pre-release'}; the skills hub publishes releases only`)
    return null
  }
  const names = [tool, ...ch.extra]
  for (const name of names) {
    const there = (await source.file(`skills/${name}/SKILL.md`, resolved.commit)) || (await source.dir(`skills/${name}`, resolved.commit)).has('SKILL.md')
    if (!there) {
      throw new PublishError(`link: ${repo.full_name}@${tag} has no skills/${name}/SKILL.md`)
    }
  }
  return linkOf({ hub, rule, tool, skills: names, surface: ch.surface })
}

// linksOfHub reads every record of a hub checkout and gives the links file
// of `link --hub`. A record without repository_id (hub-kit, schema 1) gives none:
// the neighbours match by id; it is named in skipped.
export function linksOfHub(root, hub) {
  const rule = hubRule(hub)
  if (!rule) throw new PublishError(`link --hub: no address rule for the hub ${hub}; known: ${Object.keys(HUBS).join(', ')}`)
  const dir = join(root, 'catalog')
  if (!existsSync(dir)) throw new PublishError(`link --hub: ${root} has no catalog/`)
  const links = {}
  const skipped = []
  for (const tool of readdirSync(dir).sort()) {
    const path = join(dir, tool, 'index.json')
    if (!existsSync(path)) {
      skipped.push({ tool, reason: 'no record' })
      continue
    }
    const record = JSON.parse(readFileSync(path, 'utf8'))
    if (record.schema !== 2 || !Number.isSafeInteger(record.repository_id)) {
      skipped.push({ tool, reason: `record of schema ${record.schema} has no repository_id` })
      continue
    }
    const skills = (record.skills || []).map((s) => s.name)
    links[String(record.repository_id)] = {
      repository: record.repository,
      ...linkOf({ hub, rule, tool: record.project.name, skills, surface: record.surface }),
    }
  }
  return { links, skipped }
}

// hubOf reads owner/name of a hub checkout from its remote origin.
function hubOf(root) {
  try {
    const cfg = readFileSync(join(root, '.git', 'config'), 'utf8')
    return /url = .*github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/m.exec(cfg)?.[1] || null
  } catch {
    return null
  }
}

async function main() {
  const env = process.env
  const args = process.argv.slice(2)
  try {
    const at = args.indexOf('--hub')
    if (at >= 0) {
      const root = resolve(args[at + 1] || env.HUB_PATH || '.')
      const named = args.indexOf('--repository')
      const hub = named >= 0 ? args[named + 1] : env.CATALOG_REPOSITORY || hubOf(root) || 'octolab/skills'
      const { links, skipped } = linksOfHub(root, hub)
      for (const s of skipped) console.error(`skipped: ${s.tool}: ${s.reason}`)
      process.stdout.write(JSON.stringify(links, null, 2) + '\n')
      return
    }
    const api = client(env.SOURCE_TOKEN || env.GITHUB_TOKEN)
    const source = githubSource(api.rest, env.CALLER_REPOSITORY_ID || env.CALLER_REPOSITORY, api.raw)
    const result = await link(
      { tool: env.TOOL, extraSkills: env.EXTRA_SKILLS, embedded: env.EMBEDDED, binary: env.BINARY, tag: env.SOURCE_TAG },
      { source, hub: env.CATALOG_REPOSITORY, log: (s) => console.error(s) },
    )
    if (!result) {
      writeOutputs({ link: '' })
      return
    }
    const text = JSON.stringify(result)
    if (env.LINK_FILE) {
      mkdirSync(dirname(env.LINK_FILE), { recursive: true })
      writeFileSync(env.LINK_FILE, text + '\n')
    }
    process.stdout.write(text + '\n')
    writeOutputs({ link: text })
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
