#!/usr/bin/env node
// The action's entry point: maps the inputs from action.yml to the commands
// of bin/octolab-skills.mjs and the environment they read. Every command
// sets the outputs decision and changed: publish, link and check write
// their own; vet, inspect and discovery pass or refuse and change nothing.

import { appendFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { delimiter, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cueDir, ensureCue } from './cue.mjs'

// input reads an action input the way @actions/core does.
const input = (name) => (process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

const cli = fileURLToPath(new URL('../bin/octolab-skills.mjs', import.meta.url))

// verdict writes the outputs of a command that only checks.
const verdict = (ok) => {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `decision=${ok ? 'pass' : 'refuse'}\nchanged=false\n`)
}

// run runs a command of the CLI; checks is set for the commands that write
// no decision of their own.
const run = (args, env, cwd, { checks = false } = {}) => {
  try {
    execFileSync(process.execPath, [cli, ...args], { stdio: 'inherit', env: { ...process.env, ...env }, cwd })
    if (checks) verdict(true)
  } catch (err) {
    // the command has already reported the problem
    if (checks) verdict(false)
    process.exit(err.status || 1)
  }
}

// withCue puts cue v0.18.0 first on PATH for the commands that run vet.
const withCue = async () => {
  try {
    const dir = cueDir(await ensureCue({ env: process.env }))
    return dir ? { PATH: `${dir}${delimiter}${process.env.PATH}` } : {}
  } catch (err) {
    console.error(`::error::${err.message}`)
    process.exit(1)
  }
}

const command = input('command') || 'publish'
const need = (...names) => {
  const missing = names.filter((name) => !input(name))
  if (!missing.length) return
  console.error(`::error::${command} needs the input(s): ${missing.join(', ')}`)
  process.exit(2)
}

// The inputs of the channel, for check and publish.
const channel = () => ({
  TOOL: input('tool'),
  EXTRA_SKILLS: input('extra-skills'),
  PLATFORMS: input('platforms'),
  EMBEDDED: input('embedded'),
  BINARY: input('binary'),
  MCP: input('mcp'),
  GUIDE: input('guide'),
  CALLER_REPOSITORY: process.env.GITHUB_REPOSITORY,
  CALLER_REPOSITORY_ID: process.env.GITHUB_REPOSITORY_ID,
  SOURCE_TOKEN: input('github-token'),
})

switch (command) {
  case 'publish':
    // An empty tag is a publication again of the newest stable release.
    need('tool', 'catalog-repository', 'token')
    run(['publish'], {
      ...channel(),
      SOURCE_TAG: input('tag'),
      LINKS: input('links'),
      CATALOG_REPOSITORY: input('catalog-repository'),
      CATALOG_TOKEN: input('token'),
      DRY_RUN: input('dry-run') === 'true' ? 'true' : '',
    })
    break
  case 'link':
    // An empty tag is the newest stable release, as for publish.
    need('tool', 'catalog-repository')
    run(['link'], {
      ...channel(),
      SOURCE_TAG: input('tag'),
      CATALOG_REPOSITORY: input('catalog-repository'),
      LINK_FILE: input('link-file') ? resolve(input('link-file')) : '',
    })
    break
  case 'check':
    need('tool')
    run(['check'], {
      ...channel(),
      // The tag to come: the input, else the pushed tag on a tag push; off
      // a tag, none.
      SOURCE_TAG: input('tag') || (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME || '' : ''),
      HUB_PATH: resolve(input('path') || '.'),
      CATALOG_REPOSITORY: input('catalog-repository'),
      CATALOG_TOKEN: input('token'),
    })
    break
  case 'discovery':
    if (!input('listing')) {
      console.error('::error::discovery: the input listing names the saved listing of the skills CLI')
      process.exit(1)
    }
    run(['discovery', resolve(input('path') || '.'), resolve(input('listing'))], {}, undefined, { checks: true })
    break
  case 'vet':
    run(['vet', resolve(input('path') || '.'), '--mode', input('mode') || 'transition'], await withCue(), undefined, { checks: true })
    break
  case 'inspect':
    need('tool')
    run(['inspect', input('tool')], {}, resolve(input('path') || '.'), { checks: true })
    break
  default:
    console.error(`::error::command must be check, publish, link, vet, inspect or discovery, not ${command}`)
    process.exit(2)
}
