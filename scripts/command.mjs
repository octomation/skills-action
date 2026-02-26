#!/usr/bin/env node
// The commands of the skills channel in one CLI, for the action and for
// people at a terminal. Only the selected command runs.
//
//   octolab-skills check                 the working copy before the tag: preview, warnings, refusals
//   octolab-skills publish               a released tag into the showcase
//   octolab-skills link [--hub <dir>]    the link of a tool for the other channels, or of every tool of a showcase checkout
//   octolab-skills describe              once, locally: derived cards and files of versions of a showcase checkout
//   octolab-skills vet <showcase> [--mode transition|strict]  the showcase checkout against the contract and its inventory (needs cue)
//   octolab-skills claude-validate       claude plugin validate on the showcase checkout (needs claude)
//   octolab-skills inspect <tool>        the published plugin of a tool, offline, in the showcase checkout
//   octolab-skills discovery <showcase> <listing.json>   what the skills CLI finds against what the showcase publishes

import { main as check } from './check.mjs'
import { main as publish } from './publish.mjs'
import { main as link } from './link.mjs'
import { main as describe } from './describe.mjs'
import { main as vet } from '../schema/vet.mjs'
import { main as claude_validate } from './claude-validate.mjs'
import { main as inspect } from './inspect.mjs'
import { main as discovery } from './discovery.mjs'

const commands = { check, publish, link, describe, vet, 'claude-validate': claude_validate, inspect, discovery }
// Each command expects its first argument at argv[2].
const [command] = process.argv.splice(2, 1)
if (!Object.hasOwn(commands, command)) {
  console.error(`usage: octolab-skills ${Object.keys(commands).join(' | ')}`)
  process.exit(2)
}
await commands[command]()
