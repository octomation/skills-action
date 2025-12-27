// Shared test fixtures. Kept in code, not as SKILL.md files on disk, so the
// skills CLI never discovers them in this repository.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const SKILL = `---
name: indexit
description: >-
  Export Telegram data with the indexit CLI.
  Use when the user wants to export chats.
license: MIT
compatibility: Requires the indexit binary.
metadata:
  author: octopot
  version: "0.2.0"
  tool: indexit
  tool-version-range: ">=0.2.0 <0.3.0"
---

# indexit

See [the CLI reference](references/cli.md).
`

export function skillFiles(skill = SKILL) {
  return new Map([
    ['SKILL.md', Buffer.from(skill)],
    ['references/cli.md', Buffer.from('# CLI\n')],
  ])
}

export const REGISTRY = {
  marketplace: { name: 'octolab', description: 'Agent skills', owner: { name: 'OctoLab' } },
  tools: {
    indexit: {
      repository: 'octopot/indexit',
      skill: 'skills/indexit',
      description: 'Export Telegram data with the indexit CLI',
      homepage: 'https://indexit.octolab.org/',
      license: 'MIT',
      keywords: ['telegram'],
    },
    zeta: {
      repository: 'octolab/zeta',
      skill: 'skills/zeta',
      description: 'Zeta',
      homepage: 'https://zeta.octolab.org/',
      license: 'MIT',
    },
  },
}

// An extra skill of indexit: the sibling folder skills/review.
export const REVIEW = `---
name: review
description: Review Telegram exports made with indexit.
metadata:
  version: "0.2.0"
  tool: indexit
  tool-version-range: ">=0.2.0 <0.3.0"
---

# review
`

// registryWith returns REGISTRY with extra skills registered for indexit.
export function registryWith(extra) {
  const registry = structuredClone(REGISTRY)
  registry.tools.indexit['extra-skills'] = extra
  return registry
}

// withFakeGh runs a printed command of the gate in bash with the real jq and
// a fake gh on PATH: the variable PUB_SKILLS lives in a file (none: the
// organization has no such variable), and gh api repos/<r> -q .id answers
// ids[r]. Returns { status, value } with the value after the run, or null
// when jq or bash is not on PATH.
export function withFakeGh(command, value, ids = {}) {
  const has = (bin) => spawnSync('sh', ['-c', `command -v ${bin}`]).status === 0
  if (!has('jq') || !has('bash')) return null
  const dir = mkdtempSync(join(tmpdir(), 'fake-gh-'))
  const store = join(dir, 'PUB_SKILLS')
  if (value !== null) writeFileSync(store, value)
  const repos = Object.entries(ids).map(([r, id]) => `  "api repos/${r}") echo ${id} ;;`).join('\n')
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
case "$1 $2" in
${repos}
  "api orgs/"*) if [ -f "${store}" ]; then echo '{}'; else echo "gh: Not Found (HTTP 404)" >&2; exit 1; fi ;;
  "variable get") if [ -f "${store}" ]; then cat "${store}"; else echo "variable PUB_SKILLS was not found" >&2; exit 1; fi ;;
  "variable set") while [ "$1" != "--body" ]; do shift; done; printf '%s' "$2" > "${store}" ;;
  "api -X") v="$6"; printf '%s' "\${v#value=}" > "${store}" ;;
  *) echo "fake gh: $*" >&2; exit 2 ;;
esac
`,
    { mode: 0o755 },
  )
  const res = spawnSync('bash', ['-c', command], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' })
  return { status: res.status, value: existsSync(store) ? readFileSync(store, 'utf8') : null, stderr: res.stderr }
}
