// Takes tools off the OctoLab skills hub. Not a workflow: an owner of the
// hub's organization asks an agent, and this script works through gh and
// git under the owner's account.
//
//   node revoke.mjs <name>... --reason <text> [--hub <dir>] [--dry-run] [--no-push]
//     [--extra-skills "a b"] [--repository owner/name] [--hub-repository owner/name]
//     [--action <skills-action checkout>]
//
//   1. the names of each tool (the main skill and its extra skills) leave the
//      gate PUB_SKILLS of the hub's organization; only names given to that
//      tool's repository are removed;
//   2. one commit of the hub removes catalog/<tool>/, plugins/<tool>/,
//      history/<tool>/, the tool's entry of .claude-plugin/marketplace.json
//      and of catalog.json `tools`; the hub is checked with the command of
//      its CI (vet) before the push; the message names what is revoked and
//      why.
//
// --hub is a local clone of the hub (on main, its origin the hub); without
// it the script clones the hub into a temporary folder. --dry-run prints the
// plan (the change of the variable, the files removed, the commit message)
// and writes nothing: no fetch, no merge, no commit, no variable. Without it
// the script acts. --no-push commits locally and does not push; a run
// without it pushes that commit.
//
// Channel options: --extra-skills names extra skills the hub no longer
// records, --repository the tool's repository when the hub holds no record
// of it any more (its names are then taken off for that id); both go with
// one name only. --hub-repository is the hub, owner/name (octolab/skills by
// default). The hub's check runs the vet of this skill's version, pinned to
// the commit of its tag (npx github:octomation/skills-action#<sha>), or of
// a local checkout given by --action.
//
// Idempotent: a second run finishes an interrupted one (the names already
// gone, the commit made but not pushed) and does nothing when all is done.
// The value of PUB_SKILLS is never printed or written to a file. The hub
// tags <tool>--v* stay: a release of the hub is a record of what was
// published.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { VERSION as ACTION_VERSION, commitOf, isRepository, isSkillName, lsRemote } from './connect.mjs'

export const HUB = 'octolab/skills'

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...opts })

// The real gh and git; the trial run passes fakes of the same shape.
export const realGH = {
  // getGate returns the parsed gate, or null when the variable is not there.
  getGate(org) {
    let raw
    try {
      raw = sh('gh', ['variable', 'get', 'PUB_SKILLS', '--org', org])
    } catch (err) {
      if (/not found|HTTP 404/i.test(String(err.stderr || err.message))) return null
      throw new Error(`gh variable get PUB_SKILLS --org ${org} failed (exit ${err.status ?? '?'})`)
    }
    // The value is never part of a message, not even of a parse error.
    let gate
    try {
      gate = JSON.parse(raw)
    } catch {
      throw new Error(`PUB_SKILLS of ${org} is not JSON; fix it by hand, revoke does not touch it`)
    }
    if (!gate || typeof gate !== 'object' || Array.isArray(gate)) throw new Error(`PUB_SKILLS of ${org} is not a JSON object; fix it by hand, revoke does not touch it`)
    return gate
  },
  repoId(repository) {
    return Number(sh('gh', ['api', `repos/${repository}`, '--jq', '.id']).trim())
  },
  // setGate writes the value through stdin, never through an argument.
  setGate(org, repo, gate) {
    sh('gh', ['variable', 'set', 'PUB_SKILLS', '--org', org, '--visibility', 'selected', '--repos', repo], { input: JSON.stringify(gate) })
  },
}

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
// there, the gate is changed in the organization of that repository.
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

// namesOf: the names the hub holds for the tool (its record's skills) and
// the names given; the record also gives the repository id.
export function namesOf(dir, tool, extra) {
  const record = readJSON(join(dir, 'catalog', tool, 'index.json'))
  const fromRecord = (record?.skills || []).map((s) => (typeof s === 'string' ? s : s.name)).filter(Boolean)
  const names = [...new Set([tool, ...extra, ...fromRecord])]
  return { names, id: Number.isSafeInteger(record?.repository_id) ? record.repository_id : null, repository: record?.repository || null }
}

// paths are what the commit removes, of those that are there.
export function hubChanges(dir, tool) {
  const remove = ['catalog', 'plugins', 'history'].map((d) => `${d}/${tool}`).filter((p) => existsSync(join(dir, p)))
  const market = readJSON(join(dir, '.claude-plugin', 'marketplace.json'))
  const inMarket = !!market?.plugins?.some((p) => p.name === tool)
  const catalog = readJSON(join(dir, 'catalog.json'))
  const inCatalog = !!catalog?.tools && Object.hasOwn(catalog.tools, tool)
  return { remove, inMarket, inCatalog, any: remove.length > 0 || inMarket || inCatalog }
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
  if (c.inCatalog) {
    // catalog.json is the old generator's source; its two-space form with
    // inline arrays is kept by removing the entry's lines only.
    const path = join(dir, 'catalog.json')
    const text = readFileSync(path, 'utf8')
    const re = new RegExp(`(,?)\\n    ${JSON.stringify(tool).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: \\{[\\s\\S]*?\\n    \\}(,?)`)
    const next = text.replace(re, (m, before, after) => (before && after ? ',' : ''))
    JSON.parse(next)
    if (Object.hasOwn(JSON.parse(next).tools, tool)) throw new Error('catalog.json: the entry could not be removed')
    writeFileSync(path, next)
    git('add', '--', 'catalog.json')
  }
  return c
}

export function message(tools, reason, names, changes) {
  const what = changes.flatMap(({ tool, c }) => [
    ...c.remove.map((p) => `${p}/`),
    ...(c.inMarket ? [`the entry ${tool} of .claude-plugin/marketplace.json`] : []),
    ...(c.inCatalog ? [`the entry ${tool} of catalog.json`] : []),
  ])
  return `${subject(tools)}\n\nReason: ${reason}\nRemoved: ${what.join(', ')}\nNames off PUB_SKILLS: ${names.join(', ')}\nRevoked-by: skills-action skill revoke.mjs`
}

const subject = (tools) => `chore(${tools.join(', ')}): revoke`

// revoke runs the steps; with dryRun it only prints the plan.
export function revoke(opts, { gh = realGH, gitFor = realGit, vetHub, log = console.log, find = findHub } = {}) {
  const { reason, hub = HUB, dryRun = false, noPush = false } = opts
  const tools = [...new Set(opts.names || [])]
  const extra = (opts.extra || '').split(/[\s,]+/).filter(Boolean)
  if (!tools.length) throw new Error('name at least one tool to revoke')
  for (const t of tools) if (!isSkillName(t)) throw new Error(`${t} is not a skill name`)
  for (const n of extra) if (!isSkillName(n)) throw new Error(`--extra-skills: ${n} is not a skill name`)
  if ((extra.length || opts.repository) && tools.length > 1) throw new Error('--extra-skills and --repository go with one tool only')
  if (!isRepository(hub)) throw new Error(`--hub-repository: ${hub} is not owner/name`)
  if (!reason || !reason.trim() || /\n/.test(reason)) throw new Error('--reason: one line that says why the tools are taken off; it goes into the commit')
  const [org, repo] = hub.split('/')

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

  const gate = gh.getGate(org)
  const names = []
  const off = []
  const changes = []
  for (const tool of tools) {
    const held = namesOf(dir, tool, extra)
    let { id, repository } = held
    // No record left (a run after the hub commit, or a tool never described):
    // the names are taken off only for the repository named by --repository,
    // never whatever they name now — the name may be another tool's since.
    if (id === null && opts.repository) {
      if (!isRepository(opts.repository)) throw new Error(`--repository: ${opts.repository} is not owner/name`)
      repository = opts.repository
      id = gh.repoId(repository)
    }
    const mine = (n) => gate && id !== null && Object.hasOwn(gate, n) && Number(gate[n]) === id
    const others = gate && id !== null ? held.names.filter((n) => Object.hasOwn(gate, n) && Number(gate[n]) !== id) : []
    const unknown = gate && id === null ? held.names.filter((n) => Object.hasOwn(gate, n)) : []
    log(`tool: ${tool}${repository ? ` (${repository}, ${id})` : ' (no record in the hub)'}; names: ${held.names.join(', ')}`)
    for (const n of others) log(`PUB_SKILLS: ${n} belongs to another repository; left as it is`)
    if (unknown.length) log(`PUB_SKILLS: ${unknown.join(', ')} left as they are: the hub has no record of ${tool}, so its repository is not known; rerun with --repository <owner>/<name> to take them off`)
    for (const n of held.names) if (!names.includes(n)) names.push(n)
    for (const n of held.names.filter(mine)) if (!off.includes(n)) off.push(n)
    const c = hubChanges(dir, tool)
    if (c.any) changes.push({ tool, c })
  }
  const text = message(tools, reason, names, changes)
  log(`PUB_SKILLS of ${org}: ${gate === null ? 'not readable or not there' : off.length ? `remove ${off.join(', ')}` : 'none of the names; nothing to remove'}`)
  if (ours) log('hub commit: made, not pushed yet')
  else if (changes.length) log(`hub commit:\n${text.replace(/^/gm, '  | ')}`)
  else log('hub commit: nothing to remove')
  if (dryRun) {
    if (behind) log(`${dir} is ${behind} commit(s) behind origin/main; the plan reads the checkout as it is`)
    log('dry run: nothing written')
    return { done: false, off, changes, dir }
  }

  // The hub's change is made and checked first, so that a refused check
  // leaves the gate as it was; then the gate, then the commit.
  // Any failure before the commit takes back the hub's change, so that the
  // next run starts from a clean checkout and finishes the revoke.
  const commit = !ours && changes.length > 0
  try {
    if (commit) {
      for (const { tool } of changes) applyHub(dir, tool, git)
      const v = vetHub(dir)
      if (!v.ok) throw new Error(`the hub's check refuses the result; nothing changed:\n${v.output}`)
    }
    if (off.length) {
      const next = Object.fromEntries(Object.entries(gate).filter(([n]) => !off.includes(n)))
      gh.setGate(org, repo, next)
      log(`PUB_SKILLS: ${off.join(', ')} removed`)
    }
    if (commit) {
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
  return { done: true, off, changes, dir }
}

// vetWith runs the hub's check of its CI (vet, transition): from a local
// checkout of skills-action when one is given, else the version of this
// skill through npx, pinned to the commit of its tag. It needs cue on PATH
// or in CUE_BIN, as vet does.
export function vetWith(action, { list = lsRemote } = {}) {
  return (dir) => {
    let cmd
    if (action) cmd = ['node', [join(action, 'bin', 'octolab-skills.mjs'), 'vet', dir, '--mode', 'transition']]
    else {
      const sha = commitOf(list(ACTION_VERSION), ACTION_VERSION)
      if (!sha) throw new Error(`the commit of octomation/skills-action v${ACTION_VERSION} is not known (no network, or no such tag); the hub's check runs at that commit only: give a checkout with --action`)
      cmd = ['npx', ['--yes', `github:octomation/skills-action#${sha}`, 'vet', dir, '--mode', 'transition']]
    }
    try {
      const output = sh(...cmd)
      return { ok: true, output }
    } catch (err) {
      return { ok: false, output: `${err.stdout || ''}${err.stderr || ''}`.trim() || err.message }
    }
  }
}

const FLAGS = { '--reason': 'reason', '--hub': 'dir', '--extra-skills': 'extra', '--repository': 'repository', '--hub-repository': 'hub', '--action': 'action' }
const SWITCHES = { '--dry-run': 'dryRun', '--no-push': 'noPush' }
const USAGE = 'usage: revoke.mjs <name>... --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--extra-skills "a b"] [--repository owner/name] [--hub-repository owner/name] [--action <dir>]'

export function parseArgs(argv) {
  const opts = { hub: HUB, dryRun: false, noPush: false, names: [] }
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
  if (!opts.names.length || !opts.reason) throw new Error(USAGE)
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
