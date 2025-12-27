// Takes tools off a skills hub, the showcase named by --hub-repository. Not
// a workflow: an owner of the hub's organization asks an agent, and this
// script works through gh and git under the owner's account.
//
//   node revoke.mjs <name>... --reason <text> --hub-repository owner/name [--hub <dir>]
//     [--dry-run] [--no-push] [--repository owner/name]
//     [--action <skills-action checkout>]
//
//   1. one commit of the hub removes catalog/<tool>/, plugins/<tool>/,
//      history/<tool>/ and the tool's entry of
//      .claude-plugin/marketplace.json; the hub is checked with the command
//      of its CI (vet) before the push; the message names what is revoked
//      and why;
//      ownership.yml stays as it is: a revoke does not free a name; its
//      line holds it until a maintainer removes the line, in a commit of
//      its own;
//   2. the gate PUB_SKILLS is not touched: it admits publishers, not names,
//      and whether the tool's repository stays admitted is the owner's
//      separate decision. The script prints, and never runs, the command
//      that removes the repository's key, and says that it stops every
//      product of that repository, not only the revoked tool.
//
// --hub is a local clone of the hub (on main, its origin the hub); without
// it the script clones the hub into a temporary folder. --dry-run prints the
// plan (the files removed, the commit message, the command of the gate)
// and writes nothing: no fetch, no merge, no commit. Without it the script
// acts. --no-push commits locally and does not push; a run without it
// pushes that commit.
//
// --repository names the tool's repository when the hub holds no record of
// it any more, for the command of the gate; it goes with one name only.
// --hub-repository is the hub, owner/name: required, the skill names no hub
// of its own. The hub's check runs the vet of this
// skill's version, pinned to
// the commit of its tag (npx github:octomation/skills-action#<sha>), or of
// a local checkout given by --action.
//
// Idempotent: a second run finishes an interrupted one (the commit made but
// not pushed) and does nothing when all is done. The value of PUB_SKILLS is
// never read. The hub tags <tool>--v* stay: a release of the hub is a
// record of what was published.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { VERSION as ACTION_VERSION, commitOf, isRepository, isSkillName, lsRemote } from './connect.mjs'

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...opts })

// The real git; the trial run passes a fake of the same shape.
export const realGit = (dir) => (...args) => sh('git', ['-C', dir, ...args]).trim()

// isHub tells whether the remote origin of the checkout dir is the hub
// owner/name on GitHub, as its config names it.
export function isHub(dir, hub) {
  try {
    const url = sh('git', ['-C', dir, 'config', '--get', 'remote.origin.url']).trim()
    return new RegExp(`github\\.com[:/]${hub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.git)?/?$`, 'i').test(url)
  } catch {
    return false
  }
}

// findHub: the clone given by --hub, or a clone into a temporary folder. A
// clone given by --hub must be one of the hub repository: the removal goes
// there.
export function findHub(hub, { dir, clone = (url, to) => sh('git', ['clone', '--quiet', url, to]) } = {}) {
  if (dir) {
    if (!existsSync(join(dir, '.git'))) throw new Error(`--hub ${dir} is not a git checkout`)
    if (!isHub(dir, hub)) throw new Error(`--hub ${dir} is not a clone of ${hub}: its origin is not github.com/${hub}; give a clone of ${hub}, or --hub-repository with the hub it is a clone of`)
    return { dir: resolve(dir), cloned: false }
  }
  const to = join(mkdtempSync(join(tmpdir(), 'revoke-')), hub.split('/')[1])
  clone(`https://github.com/${hub}.git`, to)
  return { dir: to, cloned: true }
}

const readJSON = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null)

// ownerOf: the repository of a tool in the hub, { id, repository }, by the
// repository_id of its card, else of a file of its versions; nulls when the
// hub holds neither.
export function ownerOf(dir, tool) {
  const card = readJSON(join(dir, 'catalog', tool, 'index.json'))
  if (Number.isSafeInteger(card?.repository_id)) return { id: card.repository_id, repository: card.repository || null }
  const hdir = join(dir, 'history', tool)
  for (const f of existsSync(hdir) ? readdirSync(hdir).filter((n) => n.endsWith('.json')).sort() : []) {
    let file = null
    try {
      file = readJSON(join(hdir, f))
    } catch {}
    if (Number.isSafeInteger(file?.repository_id)) return { id: file.repository_id, repository: file.repository || null }
  }
  return { id: null, repository: null }
}

// othersOf: the other tools of the hub whose card names the repository id.
export function othersOf(dir, id, tools) {
  const root = join(dir, 'catalog')
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !tools.includes(e.name))
    .map((e) => e.name)
    .filter((t) => {
      try {
        return readJSON(join(root, t, 'index.json'))?.repository_id === id
      } catch {
        return false
      }
    })
    .sort()
}

// FORM is the jq test of the form of the gate: an object whose keys are all
// repository ids and whose values are all strings. The commands write
// nothing to a variable of another form, so a gate of both forms is never
// made.
const FORM = 'type == "object" and all(to_entries[]; (.key | test("^[1-9][0-9]*$")) and (.value | type == "string"))'
const NOT_FORM = 'error("PUB_SKILLS is not in the form {\\"<repository id>\\": \\"owner/repo\\"}")'

// withdrawal is the command an owner of the organization runs to take a
// repository off the gate: it removes the key of its id, keeps the rest and
// the sharing (PATCH), and reads the value back. The value stays in shell
// variables. idOrRepository is the id, or owner/name read by gh.
export function withdrawal(org, idOrRepository) {
  const id = Number.isSafeInteger(idOrRepository) ? `id=${idOrRepository}` : `id=$(gh api repos/${idOrRepository} -q .id)`
  return (
    `${id} && cur=$(gh variable get PUB_SKILLS --org ${org}) && ` +
    `v=$(printf '%s' "$cur" | jq -ce --arg id "$id" 'if ${FORM} then del(.[$id]) else ${NOT_FORM} end') && ` +
    `gh api -X PATCH orgs/${org}/actions/variables/PUB_SKILLS -f value="$v" >/dev/null && ` +
    `gh variable get PUB_SKILLS --org ${org} | jq -e --arg id "$id" '.[$id] == null' >/dev/null`
  )
}

// paths are what the commit removes, of those that are there.
export function hubChanges(dir, tool) {
  const remove = ['catalog', 'plugins', 'history'].map((d) => `${d}/${tool}`).filter((p) => existsSync(join(dir, p)))
  const market = readJSON(join(dir, '.claude-plugin', 'marketplace.json'))
  const inMarket = !!market?.plugins?.some((p) => p.name === tool)
  return { remove, inMarket, any: remove.length > 0 || inMarket }
}

// The JSON files keep their form: two spaces, one line feed at the end.
const writeJSON = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')

export function applyHub(dir, tool, git) {
  const c = hubChanges(dir, tool)
  for (const p of c.remove) git('rm', '-r', '--quiet', '--', p)
  if (c.inMarket) {
    const path = join(dir, '.claude-plugin', 'marketplace.json')
    const m = readJSON(path)
    m.plugins = m.plugins.filter((p) => p.name !== tool)
    writeJSON(path, m)
    git('add', '--', '.claude-plugin/marketplace.json')
  }
  return c
}

export function message(tools, reason, changes) {
  const what = changes.flatMap(({ tool, c }) => [
    ...c.remove.map((p) => `${p}/`),
    ...(c.inMarket ? [`the entry ${tool} of .claude-plugin/marketplace.json`] : []),
  ])
  return `${subject(tools)}\n\nReason: ${reason}\nRemoved: ${what.join(', ')}\nRevoked-by: skills-action skill revoke.mjs`
}

const subject = (tools) => `chore(${tools.join(', ')}): revoke`

// revoke runs the steps; with dryRun it only prints the plan.
export function revoke(opts, { gitFor = realGit, vetHub, log = console.log, find = findHub } = {}) {
  const { reason, hub, dryRun = false, noPush = false } = opts
  const tools = [...new Set(opts.names || [])]
  if (!tools.length) throw new Error('name at least one tool to revoke')
  for (const t of tools) if (!isSkillName(t)) throw new Error(`${t} is not a skill name`)
  if (opts.repository && tools.length > 1) throw new Error('--repository goes with one tool only')
  if (opts.repository && !isRepository(opts.repository)) throw new Error(`--repository: ${opts.repository} is not owner/name`)
  if (!hub) throw new Error('--hub-repository: name the hub, owner/name of the showcase repository')
  if (!isRepository(hub)) throw new Error(`--hub-repository: ${hub} is not owner/name`)
  if (!reason || !reason.trim() || /\n/.test(reason)) throw new Error('--reason: one line that says why the tools are taken off; it goes into the commit')
  const [org] = hub.split('/')

  const { dir, cloned } = find(hub, { dir: opts.dir })
  const git = gitFor(dir)
  log(`hub checkout: ${dir}${cloned ? ' (cloned)' : ''}`)
  if (git('status', '--porcelain')) throw new Error(`${dir} has uncommitted changes; revoke commits only its own`)
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch !== 'main') throw new Error(`${dir} is on ${branch}, not main`)
  // A dry run reads the checkout as it is: no fetch, no merge.
  if (!dryRun) git('fetch', '--quiet', 'origin', 'main')
  const ahead = Number(git('rev-list', '--count', 'origin/main..HEAD'))
  const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'))
  const last = ahead ? git('log', '-1', '--format=%s') : ''
  const ours = ahead === 1 && last === subject(tools)
  if (ahead && !ours) throw new Error(`${dir} has ${ahead} commit(s) not on origin/main that are not this revoke; push or drop them first`)
  if (behind && ours) throw new Error(`${dir}: the revoke commit is behind origin/main; rebase it (git pull --rebase) and run again`)
  if (behind && !dryRun) git('merge', '--quiet', '--ff-only', 'origin/main')

  const changes = []
  // The repositories of the tools, for the command of the gate: by id,
  // else by the name --repository gives.
  const owners = new Map()
  for (const tool of tools) {
    let { id, repository } = ownerOf(dir, tool)
    if (id === null && opts.repository) repository = opts.repository
    log(`tool: ${tool}${id !== null ? ` (${repository ?? 'repository'} ${id})` : repository ? ` (${repository}, no record in the hub)` : ' (no record in the hub)'}`)
    const key = id ?? repository
    if (key !== null) owners.set(key, { id, repository, tools: [...(owners.get(key)?.tools || []), tool] })
    else log(`PUB_SKILLS: the hub has no record of ${tool}, so its repository is not known; rerun with --repository <owner>/<name> for the command that withdraws its admission`)
    const c = hubChanges(dir, tool)
    if (c.any) changes.push({ tool, c })
  }
  const text = message(tools, reason, changes)
  if (ours) log('hub commit: made, not pushed yet')
  else if (changes.length) log(`hub commit:\n${text.replace(/^/gm, '  | ')}`)
  else log('hub commit: nothing to remove')
  // The gate is the owner's separate decision: the command, never run.
  const withdrawals = []
  for (const { id, repository, tools: of } of owners.values()) {
    const cmd = withdrawal(org, id ?? repository)
    const others = id !== null ? othersOf(dir, id, tools) : []
    withdrawals.push(cmd)
    log(
      `PUB_SKILLS of ${org}: revoke neither reads nor changes it. Whether ${repository ?? `the repository ${id}`} stays admitted to publish is a separate decision of the owner. ` +
        `While it is admitted, ${of.join(', ')} return${of.length > 1 ? '' : 's'} with its next publish, unless its key is withdrawn or its workflow is disconnected from the hub. The line${of.length > 1 ? 's' : ''} of ${of.join(', ')} in ownership.yml stay${of.length > 1 ? '' : 's'}: revoke does not free a name; removing its line does, a maintainer's commit. ` +
        `Withdrawing its admission stops every product of that repository in the showcases that read PUB_SKILLS of ${org}, not only ${of.join(', ')}` +
        `${others.length ? ` (in this hub also ${others.join(', ')})` : ''}. If so, an owner of ${org} runs:\n  ${cmd}`,
    )
  }
  if (dryRun) {
    if (behind) log(`${dir} is ${behind} commit(s) behind origin/main; the plan reads the checkout as it is`)
    log('dry run: nothing written')
    return { done: false, withdrawals, changes, dir }
  }

  // The hub's change is made and checked first, then committed. Any failure
  // before the commit takes back the hub's change, so that the next run
  // starts from a clean checkout and finishes the revoke.
  const commit = !ours && changes.length > 0
  try {
    if (commit) {
      for (const { tool } of changes) applyHub(dir, tool, git)
      const v = vetHub(dir)
      if (!v.ok) throw new Error(`the hub's check refuses the result; nothing changed:\n${v.output}`)
      git('commit', '--quiet', '-m', text)
      log(`committed: ${git('rev-parse', 'HEAD')}`)
    }
  } catch (err) {
    if (commit) git('reset', '--quiet', '--hard', 'HEAD')
    throw err
  }
  if (!ours && !commit) log('the hub holds nothing of the tools; nothing to push')
  else if (noPush) log(`not pushed (--no-push): ${dir} holds the commit; run again without --no-push to push it`)
  else {
    git('push', '--quiet', 'origin', 'HEAD:main')
    log(`pushed to ${hub} main`)
  }
  return { done: true, withdrawals, changes, dir }
}

// vetWith runs the hub's check of its CI (vet): from a local
// checkout of skills-action when one is given, else the version of this
// skill through npx, pinned to the commit of its tag. It needs cue on PATH
// or in CUE_BIN, as vet does.
export function vetWith(action, { list = lsRemote } = {}) {
  return (dir) => {
    let cmd
    if (action) cmd = ['node', [join(action, 'bin', 'octolab-skills.mjs'), 'vet', dir]]
    else {
      const sha = commitOf(list(ACTION_VERSION), ACTION_VERSION)
      if (!sha) throw new Error(`the commit of octomation/skills-action v${ACTION_VERSION} is not known (no network, or no such tag); the hub's check runs at that commit only: give a checkout with --action`)
      cmd = ['npx', ['--yes', `github:octomation/skills-action#${sha}`, 'vet', dir]]
    }
    try {
      const output = sh(...cmd)
      return { ok: true, output }
    } catch (err) {
      return { ok: false, output: `${err.stdout || ''}${err.stderr || ''}`.trim() || err.message }
    }
  }
}

const FLAGS = { '--reason': 'reason', '--hub': 'dir', '--repository': 'repository', '--hub-repository': 'hub', '--action': 'action' }
const SWITCHES = { '--dry-run': 'dryRun', '--no-push': 'noPush' }
const USAGE = 'usage: revoke.mjs <name>... --reason <text> --hub-repository owner/name [--hub <dir>] [--dry-run] [--no-push] [--repository owner/name] [--action <dir>]'

export function parseArgs(argv) {
  const opts = { hub: null, dryRun: false, noPush: false, names: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (SWITCHES[a]) {
      opts[SWITCHES[a]] = true
      continue
    }
    if (!a.startsWith('--')) {
      opts.names.push(a)
      continue
    }
    const [flag, inline] = a.split(/=(.*)/s)
    if (!FLAGS[flag]) throw new Error(`unknown option ${flag}; ${USAGE}`)
    const value = inline ?? argv[++i]
    if (value === undefined) throw new Error(`${flag} needs a value; ${USAGE}`)
    opts[FLAGS[flag]] = value
  }
  if (!opts.names.length || !opts.reason || !opts.hub) throw new Error(USAGE)
  return opts
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(`revoke: ${err.message}`)
    process.exit(2)
  }
  try {
    revoke(opts, { vetHub: vetWith(opts.action) })
  } catch (err) {
    console.error(`revoke: ${err.message}`)
    process.exit(1)
  }
}
