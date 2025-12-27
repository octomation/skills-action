#!/usr/bin/env node
// The commands of the skills channel in one CLI, for the action and for
// people at a terminal. Each reads its environment as the script it runs
// documents.
//
//   octolab-skills check                 the working copy before the tag: preview, warnings, refusals
//   octolab-skills publish               a released tag into the showcase
//   octolab-skills link [--hub <dir>]    the link of a tool for the other channels, or of every tool of a showcase checkout
//   octolab-skills describe              once, locally: derived cards and files of versions of a showcase checkout
//   octolab-skills vet <showcase> [--mode transition|strict]  the showcase checkout against the contract and its inventory (needs cue)
//   octolab-skills claude-validate       claude plugin validate on the showcase checkout (needs claude)
//   octolab-skills inspect <tool>        the published plugin of a tool, offline, in the showcase checkout
//   octolab-skills discovery <showcase> <listing.json>   what the skills CLI finds against what the showcase publishes

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const run = (path, ...args) => execFileSync(process.execPath, [script(path), ...args], { stdio: 'inherit' })

const COMMANDS = {
  check: 'scripts/check.mjs',
  publish: 'scripts/publish.mjs',
  link: 'scripts/link.mjs',
  describe: 'scripts/describe.mjs',
  vet: 'schema/vet.mjs',
  'claude-validate': 'scripts/claude-validate.mjs',
  inspect: 'scripts/inspect.mjs',
  discovery: 'scripts/discovery.mjs',
}

const [command, ...args] = process.argv.slice(2)
if (!COMMANDS[command]) {
  console.error(`usage: octolab-skills ${Object.keys(COMMANDS).join(' | ')}`)
  process.exit(2)
}
try {
  run(COMMANDS[command], ...args)
} catch (err) {
  // the script has already reported the problem
  process.exit(err.status || 1)
}
