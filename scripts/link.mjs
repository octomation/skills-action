#!/usr/bin/env node
// link: what a channel of skills tells the other channels of the same
// release (docs/content/link.md): #SkillsRef of the contract of Hugs, the
// type, the showcase it publishes into, the name of the tool there, the tag
// and the names of its skills. Facts only: Hugs makes the page and the
// commands from them and from the site of the showcase in the lock of its
// family.
//
//   link        one tool, from the inputs of publish and the tag: one JSON
//               object #SkillsRef on stdout, in the file link-file and in
//               the output link; no link, no file
//   link --hub  every tool of a showcase checkout, from its cards: a JSON
//               object { "<repository_id>": { repository, ...#SkillsRef } };
//               several tools of one repository give the link of the main
//               one (see linksOfHub), with a notice
//
// link reads no showcase. Its network is the publisher's own repository
// through the API: is it public, is the tag there and released, are the
// skills at the tag.
//
// Environment of the action:
//   TOOL, SKILLS                     inputs of the channel
//   SOURCE_TAG                             the tag (input tag); empty: the newest stable release
//   CATALOG_REPOSITORY                     the showcase, owner/name
//   CALLER_REPOSITORY_ID, CALLER_REPOSITORY, SOURCE_TOKEN
//   LINK_FILE                              where to write the link
//
// The output decision is link (the file is written) or none (no link).

import { mkdirSync, readdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { CONTRACT, TYPE } from './contract.mjs'
import { client } from './github.mjs'
import { compareVersions, isMain, isRepository, isSkillName, parseFrontmatter, parseVersion } from './lib.mjs'
import { PublishError, escape, latestTag, writeOutputs } from './publish.mjs'
import { channelEnv, parseInputs } from './record.mjs'
import { githubSource } from './source.mjs'

// refOf is #SkillsRef: the link of a tool in a showcase, the names of its
// skills the main one first.
export const refOf = ({ showcase, tool, tag, skills }) => ({ type: TYPE, showcase, name: tool, tag, skills })

// link computes the link of one tool, or null when there is none to give:
// a private repository, a tag that is not a release of this channel
// (vX.Y.Z, no pre-release, with a GitHub release that is neither a draft nor
// marked a pre-release). A showcase that is not owner/name, a tag or a skill
// that is not there is an error: the inputs are wrong.
export async function link(inputs, { source, hub, log = console.log }) {
  const { tool } = inputs
  let { tag } = inputs
  if (!tool) throw new PublishError('link: tool is required')
  if (!isRepository(hub)) throw new PublishError(`link: catalog-repository ${hub || '(none)'} is not owner/name; it names the showcase the channel publishes into`)
  if (!tag) {
    // An empty tag is the newest stable release, as for publish.
    tag = await latestTag(source)
    if (!tag) {
      log('no link: the repository has no stable vX.Y.Z release')
      return null
    }
    log(`tag: ${tag}, the newest stable release`)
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
  // or a pre-release is a tag the showcase does not publish, so no link
  // either.
  const rel = await source.release(tag)
  if (!rel || rel.draft || rel.prerelease) {
    log(`no link: ${tag} has ${!rel ? 'no GitHub release' : rel.draft ? 'a draft release' : 'a release marked a pre-release'}; the skills showcase publishes releases only`)
    return null
  }
  const names = ch.names
  for (const name of names) {
    const there = (await source.file(`skills/${name}/SKILL.md`, resolved.commit)) || (await source.dir(`skills/${name}`, resolved.commit)).get('SKILL.md')
    if (!there) {
      throw new PublishError(`link: ${repo.full_name}@${tag} has no skills/${name}/SKILL.md`)
    }
    const { data } = parseFrontmatter(there.toString('utf8'))
    if (data.name !== name || data.metadata?.tool !== tool) {
      throw new PublishError(`link: skills/${name}/SKILL.md must have name ${name} and metadata.tool ${tool}`)
    }
  }
  return refOf({ showcase: hub, tool, tag, skills: names })
}

// mainOf picks the main entity of a repository with several tools: the one
// whose name equals the repository's name (case aside), else the one of the
// newest tag, a tie by name order.
export function mainOf(entries) {
  const named = entries.filter((e) => e.tool.toLowerCase() === (e.repository || '').split('/')[1]?.toLowerCase())
  if (named.length) return [...named].sort((a, b) => (a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0))[0]
  const version = (e) => (typeof e.tag === 'string' && /^v/.test(e.tag) ? parseVersion(e.tag.slice(1)) : null)
  return [...entries].sort((a, b) => {
    const va = version(a)
    const vb = version(b)
    if (va && vb) {
      const c = compareVersions(b.tag.slice(1), a.tag.slice(1))
      if (c) return c
    } else if (va || vb) return va ? -1 : 1
    return a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0
  })[0]
}

// linksOfHub reads every card of a showcase checkout and gives the links
// file of `link --hub`. Anything but a card of contract 1 of its folder's
// tool gives none; it is named in skipped. Several tools of one repository
// give the link of the main one (mainOf); notes name the others.
export function linksOfHub(root, hub) {
  if (!isRepository(hub)) throw new PublishError(`link --hub: ${hub || '(none)'} is not owner/name; name the showcase with --repository`)
  const dir = join(root, 'catalog')
  if (!existsSync(dir)) throw new PublishError(`link --hub: ${root} has no catalog/`)
  const by = new Map()
  const skipped = []
  for (const tool of readdirSync(dir).sort()) {
    const path = join(dir, tool, 'index.json')
    if (!existsSync(path)) {
      skipped.push({ tool, reason: 'no card' })
      continue
    }
    const record = JSON.parse(readFileSync(path, 'utf8'))
    const skills = Array.isArray(record.skills) ? record.skills.map((s) => s?.name) : []
    if (record.schema !== CONTRACT || record.type !== TYPE || !Number.isSafeInteger(record.repository_id) || record.project?.name !== tool || !isSkillName(tool) || !skills.length || !skills.every(isSkillName) || new Set(skills).size !== skills.length) {
      skipped.push({ tool, reason: `not a card of contract ${CONTRACT} of ${tool}` })
      continue
    }
    const id = String(record.repository_id)
    if (!by.has(id)) by.set(id, [])
    by.get(id).push({ tool, tag: record.tag, repository: record.repository, link: { repository: record.repository, ...refOf({ showcase: hub, tool, tag: record.tag, skills }) } })
  }
  const links = {}
  const notes = []
  for (const [id, entries] of [...by].sort(([a], [b]) => Number(a) - Number(b))) {
    const main = mainOf(entries)
    links[id] = main.link
    const others = entries.filter((e) => e !== main).map((e) => e.tool)
    if (others.length) notes.push(`${main.repository}: ${[main.tool, ...others].join(', ')} share the repository; the link is ${main.tool}'s`)
  }
  return { links, skipped, notes }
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

export async function main() {
  const args = process.argv.slice(2)
  try {
    const at = args.indexOf('--hub')
    if (at >= 0) {
      const env = process.env
      if (args.some((arg) => /^--(?:extra-skills|extraSkills|skills)(?:=|$)/.test(arg))) throw new Error('link --hub reads skill names from the catalog')
      const root = resolve(args[at + 1] || env.HUB_PATH || '.')
      const named = args.indexOf('--repository')
      const hub = named >= 0 ? args[named + 1] : env.CATALOG_REPOSITORY || hubOf(root)
      const { links, skipped, notes } = linksOfHub(root, hub)
      for (const s of skipped) console.error(`skipped: ${s.tool}: ${s.reason}`)
      for (const n of notes) console.error(`::notice::${escape(n)}`)
      process.stdout.write(JSON.stringify(links, null, 2) + '\n')
      return
    }
    const env = channelEnv(process.env, args)
    const api = client(env.SOURCE_TOKEN || env.GITHUB_TOKEN)
    const source = githubSource(api.rest, env.CALLER_REPOSITORY_ID || env.CALLER_REPOSITORY, api.raw)
    const result = await link(
      { tool: env.TOOL, skills: env.SKILLS, tag: env.SOURCE_TAG },
      { source, hub: env.CATALOG_REPOSITORY, log: (s) => console.error(s) },
    )
    if (!result) {
      writeOutputs({ decision: 'none', changed: false, link: '' })
      return
    }
    const text = JSON.stringify(result)
    if (env.LINK_FILE) {
      mkdirSync(dirname(env.LINK_FILE), { recursive: true })
      writeFileSync(env.LINK_FILE, text + '\n')
    }
    process.stdout.write(text + '\n')
    writeOutputs({ decision: 'link', changed: false, link: text })
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(1)
  }
}

if (isMain(import.meta.url)) main()
