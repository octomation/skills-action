#!/usr/bin/env node
// The action's entry point: maps the inputs from action.yml to the commands
// of bin/octolab-skills.mjs and the environment they read.

import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { delimiter, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { ensureCue } from './cue.mjs'

// input reads an action input the way @actions/core does.
const input = (name) => (process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

const cli = fileURLToPath(new URL('../bin/octolab-skills.mjs', import.meta.url))

const run = (args, env, cwd) => {
  try {
    execFileSync(process.execPath, [cli, ...args], { stdio: 'inherit', env: { ...process.env, ...env }, cwd })
  } catch (err) {
    // the command has already reported the problem
    process.exit(err.status || 1)
  }
}

// withCue puts cue on PATH for the commands that run vet.
const withCue = async () => {
  try {
    const dir = await ensureCue(process.env.RUNNER_TEMP || tmpdir())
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
    // An empty tag is a publication again of the newest stable tag (Д3).
    need('tool', 'catalog-repository', 'token')
    run(['publish'], {
      ...channel(),
      SOURCE_TAG: input('tag'),
      LINKS: input('links'),
      CATALOG_REPOSITORY: input('catalog-repository'),
      CATALOG_TOKEN: input('token'),
    })
    break
  case 'link':
    need('tool', 'catalog-repository', 'tag')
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
      // Off a tag, github.ref_name is a branch, not the tag to come: only a
      // tag push or an explicit input that differs from the branch counts.
      SOURCE_TAG: process.env.GITHUB_REF_TYPE === 'tag' || input('tag') !== process.env.GITHUB_REF_NAME ? input('tag') : '',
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
    run(['discovery', resolve(input('path') || '.'), resolve(input('listing'))])
    break
  case 'vet':
    run(['vet', resolve(input('path') || '.'), '--mode', input('mode') || 'transition'], await withCue())
    break
  case 'inspect':
    need('tool')
    run(['inspect', input('tool')], {}, resolve(input('path') || '.'))
    break
  default:
    console.error(`::error::command must be check, publish, link, vet, inspect or discovery, not ${command}`)
    process.exit(2)
}
