#!/usr/bin/env node
// The action's entry point: maps the inputs from action.yml to the commands
// of bin/octolab-skills.mjs and the environment they read. Every command
// sets the outputs decision and changed: publish, link and check write
// their own; vet, inspect and discovery pass or refuse and change nothing.
// Every warning of the run, a note that asks the owner or a maintainer to
// do something, is an annotation and a bullet of the block "Needs
// attention", written first in the step summary (scripts/attention.mjs):
// the commands keep their warnings in the file SKILLS_ACTION_ATTENTION
// names, and the action writes the summary when the command ends, whether
// it passes or fails.

import { appendFileSync, readFileSync, rmSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { annotation, ATTENTION, attentionBlock, kept, warning } from './attention.mjs'
import { cueDir, ensureCue } from '@octolab/hugs/cue'

// input reads an action input the way @actions/core does.
const input = (name) => (process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

const cli = fileURLToPath(new URL('../bin/octolab-skills.mjs', import.meta.url))

// verdict writes the outputs of a command that only checks.
const verdict = (ok) => {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `decision=${ok ? 'pass' : 'refuse'}\nchanged=false\n`)
}

// The file of the warnings of this run, empty at the start.
process.env[ATTENTION] = join(process.env.RUNNER_TEMP || tmpdir(), `skills-action-attention-${process.pid}.jsonl`)
rmSync(process.env[ATTENTION], { force: true })

// cell is a value of the summary table on one line.
const cell = (s) => String(s ?? '').replace(/[|\r\n<>`]/g, ' ')

// outputsFrom reads the outputs a command wrote to GITHUB_OUTPUT from the
// offset on, key=value and key<<delimiter alike.
function outputsFrom(offset) {
  const out = {}
  let text = ''
  try {
    text = readFileSync(process.env.GITHUB_OUTPUT, 'utf8').slice(offset)
  } catch {
    return out
  }
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const heredoc = /^([^=<]+)<<(.+)$/.exec(lines[i])
    if (heredoc) {
      const end = lines.indexOf(heredoc[2], i + 1)
      out[heredoc[1]] = lines.slice(i + 1, end < 0 ? lines.length : end).join('\n')
      i = end < 0 ? lines.length : end
    } else if (lines[i].includes('=')) out[lines[i].slice(0, lines[i].indexOf('='))] = lines[i].slice(lines[i].indexOf('=') + 1)
  }
  return out
}

const sizeOf = (path) => {
  try {
    return path ? statSync(path).size : 0
  } catch {
    return 0
  }
}

// writeSummary writes the block of the warnings of the run, then, for a
// publication, the table of the plugin; nothing when both are empty.
function writeSummary(table) {
  const block = attentionBlock(kept(process.env[ATTENTION]))
  rmSync(process.env[ATTENTION], { force: true })
  if (process.env.GITHUB_STEP_SUMMARY && (block || table)) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${block}${table}`)
}

// publication is the table of a publication, from the outputs it wrote.
function publication(out) {
  if (!out.decision) return ''
  let release = input('tag')
  try {
    release = JSON.parse(out.record).tag || release
  } catch {}
  const dry = input('dry-run') === 'true' ? ' (dry run)' : ''
  const rows = ['| Plugin | Release | Decision | Catalog tag |', '|:--|:--|:--|:--|', `| ${cell(input('tool'))} | ${cell(release) || '—'} | ${cell(out.decision)}${dry} | ${cell(out['catalog-tag']) || '—'} |`]
  return `### ${cell(input('catalog-repository') || 'Skills')}\n\n${rows.join('\n')}\n`
}

// relay prints the report of vet or discovery, whose warnings and notices
// are lines "warning: …" and "notice: …": under the action a warning is a
// warning annotation and a bullet of the block, a notice only informs and
// is a ::notice:: (one skill name in two plugins, a known limitation of the
// skills CLI).
const relay = (text) => {
  for (const line of String(text || '').split('\n').filter(Boolean)) {
    const w = /^warning: (.*)$/.exec(line)
    const n = /^notice: (.*)$/.exec(line)
    console.log(w ? warning(w[1]) : n ? annotation('notice', n[1]) : line)
  }
}

// run runs a command of the CLI and writes the summary; checks is set for
// the commands that write no decision of their own, report for vet and
// discovery, whose report goes through relay.
const run = (args, env, cwd, { checks = false, report = false } = {}) => {
  const offset = sizeOf(process.env.GITHUB_OUTPUT)
  const table = () => (args[0] === 'publish' ? publication(outputsFrom(offset)) : '')
  try {
    const out = execFileSync(process.execPath, [cli, ...args], { stdio: ['inherit', report ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8', env: { ...process.env, ...env }, cwd })
    if (report) relay(out)
    if (checks) verdict(true)
    writeSummary(table())
  } catch (err) {
    // the command has already reported the problem
    if (report) relay(err.stdout)
    if (checks) verdict(false)
    writeSummary(table())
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
if (['INPUT_EXTRA-SKILLS', 'INPUT_EXTRASKILLS', 'INPUT_EXTRA_SKILLS'].some((key) => Object.hasOwn(process.env, key))) {
  console.error('::error::extra-skills was removed; pass the complete ordered list in skills')
  process.exit(2)
}
const FOREIGN = {
  check: ['catalog-repository', 'token', 'dry-run', 'links', 'link-file', 'mode', 'listing'],
  publish: ['event-file', 'repository-file'],
  link: ['event-file', 'repository-file'],
  vet: ['event-file', 'repository-file'],
  inspect: ['event-file', 'repository-file'],
  discovery: ['event-file', 'repository-file'],
}
if (Object.hasOwn(FOREIGN, command)) {
  const foreign = FOREIGN[command].filter((name) => {
    const value = input(name)
    if (!value) return false
    if (name === 'dry-run' && value === 'false') return false
    return true
  })
  if (foreign.length) {
    console.error(`::error::${command} does not take the input(s): ${foreign.join(', ')}`)
    process.exit(2)
  }
}

const need = (...names) => {
  const missing = names.filter((name) => !input(name))
  if (!missing.length) return
  console.error(`::error::${command} needs the input(s): ${missing.join(', ')}`)
  process.exit(2)
}

// The inputs of the channel, for publish and link.
const channel = () => ({
  TOOL: input('tool'),
  SKILLS: input('skills'),
  PLATFORMS: input('platforms'),
  EMBEDDED: input('embedded'),
  BINARY: input('binary'),
  BINARY_AGENTS: input('binary-agents'),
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
      TOOL: input('tool'),
      SKILLS: input('skills'),
      PLATFORMS: input('platforms'),
      EMBEDDED: input('embedded'),
      BINARY: input('binary'),
      BINARY_AGENTS: input('binary-agents'),
      MCP: input('mcp'),
      GUIDE: input('guide'),
      CALLER_REPOSITORY: process.env.GITHUB_REPOSITORY || '',
      CALLER_REPOSITORY_ID: process.env.GITHUB_REPOSITORY_ID || '',
      // The tag to come: the input, else the pushed tag on a tag push; off
      // a tag, none.
      SOURCE_TAG: input('tag') || (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME || '' : ''),
      HUB_PATH: resolve(input('path') || '.'),
      EVENT_FILE: input('event-file'),
      REPOSITORY_FILE: input('repository-file'),
      SKILLS_ACTION_STDIN: '0',
    })
    break
  case 'discovery':
    if (!input('listing')) {
      console.error('::error::discovery: the input listing names the saved listing of the skills CLI')
      process.exit(1)
    }
    run(['discovery', resolve(input('path') || '.'), resolve(input('listing'))], {}, undefined, { checks: true, report: true })
    break
  case 'vet':
    run(['vet', resolve(input('path') || '.'), '--mode', input('mode') || 'transition'], await withCue(), undefined, { checks: true, report: true })
    break
  case 'inspect':
    need('tool')
    run(['inspect', input('tool')], {}, resolve(input('path') || '.'), { checks: true })
    break
  default:
    console.error(`::error::command must be check, publish, link, vet, inspect or discovery, not ${command}`)
    process.exit(2)
}
