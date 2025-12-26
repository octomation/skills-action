// Takes a tool off the OctoLab skills hub. Not a
// workflow: an owner of the hub's organization asks an agent, and this
// script works through gh and git under the owner's account.
//
//   1. the names of the tool (the main skill and its extra skills) leave the
//      gate PUB_SKILLS of the hub's organization; only names given to this
//      tool's repository are removed;
//   2. one commit of the hub removes catalog/<tool>/, plugins/<tool>/,
//      history/<tool>/, its entry of .claude-plugin/marketplace.json and of
//      catalog.json `tools`; the hub is checked with the command of its CI
//      (vet) before the push; the message names what is revoked and why.
//
// Idempotent: a second run finishes an interrupted one (the names already
// gone, the commit made but not pushed) and does nothing when all is done.
// Without --yes it only prints the plan and leaves the checkout as it is. The value of PUB_SKILLS is never
// printed or written to a file. The hub tags <tool>--v* stay: a release of
// the hub is a record of what was published.
//
//   node revoke.mjs --tool <name> --reason "<why>" [--extra-skills "a b"]
//     [--repository owner/name] [--hub owner/name] [--hub-path <checkout>]
//     [--action <skills-action checkout>] [--yes]
// --repository: the tool's repository, needed only when the hub holds no
// record of the tool any more (its names are then taken off for that id).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { VERSION as ACTION_VERSION, isRepository, isSkillName } from './connect.mjs'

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

// findHub: --hub-path, or a checkout of the hub next to the working
// directory, or a clone into a temporary folder. A checkout given by
// --hub-path must be one of --hub: the removal goes there, the gate is
// changed in the organization of --hub.
export function findHub(hub, { hubPath, cwd = process.cwd(), clone = (url, dir) => sh('git', ['clone', '--quiet', url, dir]) } = {}) {
  if (hubPath) {
    if (!existsSync(join(hubPath, '.git'))) throw new Error(`--hub-path ${hubPath} is not a git checkout`)
    if (!isHub(hubPath, hub)) throw new Error(`--hub-path ${hubPath} is not a checkout of ${hub}: its origin is not github.com/${hub}; give a checkout of ${hub}, or --hub with the hub it is a checkout of`)
    return { dir: resolve(hubPath), cloned: false }
  }
  const name = hub.split('/')[1]
  for (const dir of [cwd, join(cwd, '..', name), join(cwd, name)]) if (existsSync(join(dir, '.git')) && isHub(dir, hub)) return { dir: resolve(dir), cloned: false }
  const dir = join(mkdtempSync(join(tmpdir(), 'revoke-')), name)
  clone(`https://github.com/${hub}.git`, dir)
  return { dir, cloned: true }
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

export function message(tool, reason, names, c) {
  const what = [...c.remove.map((p) => `${p}/`), ...(c.inMarket ? ['the entry of .claude-plugin/marketplace.json'] : []), ...(c.inCatalog ? ['the entry of catalog.json'] : [])]
  return `chore(${tool}): revoke\n\nReason: ${reason}\nRemoved: ${what.join(', ')}\nNames off PUB_SKILLS: ${names.join(', ')}\nRevoked-by: skills-action skill revoke.mjs`
}

// revoke runs the steps; with plan only it changes nothing.
export function revoke(opts, { gh = realGH, gitFor = realGit, vetHub, log = console.log, find = findHub } = {}) {
  const { tool, reason, hub = HUB, yes = false } = opts
  const extra = (opts.extra || '').split(/[\s,]+/).filter(Boolean)
  if (!isSkillName(tool)) throw new Error(`--tool: ${tool} is not a skill name`)
  for (const n of extra) if (!isSkillName(n)) throw new Error(`--extra-skills: ${n} is not a skill name`)
  if (!isRepository(hub)) throw new Error(`--hub: ${hub} is not owner/name`)
  if (!reason || !reason.trim() || /\n/.test(reason)) throw new Error('--reason: one line that says why the tool is taken off; it goes into the commit')
  const [org, repo] = hub.split('/')

  const { dir, cloned } = find(hub, { hubPath: opts.hubPath })
  const git = gitFor(dir)
  log(`hub checkout: ${dir}${cloned ? ' (cloned)' : ''}`)
  if (git('status', '--porcelain')) throw new Error(`${dir} has uncommitted changes; revoke commits only its own`)
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch !== 'main') throw new Error(`${dir} is on ${branch}, not main`)
  git('fetch', '--quiet', 'origin', 'main')
  const ahead = Number(git('rev-list', '--count', 'origin/main..HEAD'))
  const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'))
  const last = ahead ? git('log', '-1', '--format=%s') : ''
  const ours = ahead === 1 && last === `chore(${tool}): revoke`
  if (ahead && !ours) throw new Error(`${dir} has ${ahead} commit(s) not on origin/main that are not this revoke; push or drop them first`)
  if (behind && ours) throw new Error(`${dir}: the revoke commit is behind origin/main; rebase it (git pull --rebase) and run again`)
  // The plan leaves the checkout as it is; --yes fast-forwards it first, and
  // the plan below reads the result.
  if (behind && !yes) log(`${dir} is ${behind} commit(s) behind origin/main; the plan reads the checkout as it is, --yes fast-forwards it first`)
  if (behind && yes) git('merge', '--quiet', '--ff-only', 'origin/main')

  const held = namesOf(dir, tool, extra)
  const { names } = held
  let { id, repository } = held
  // No record left (a run after the hub commit, or a tool never described):
  // the names are taken off only for the repository named by --repository,
  // never whatever they name now — the name may be another tool's since.
  if (id === null && opts.repository) {
    if (!isRepository(opts.repository)) throw new Error(`--repository: ${opts.repository} is not owner/name`)
    repository = opts.repository
    id = gh.repoId(repository)
  }
  const gate = gh.getGate(org)
  const mine = (n) => gate && id !== null && Object.hasOwn(gate, n) && Number(gate[n]) === id
  const others = gate && id !== null ? names.filter((n) => Object.hasOwn(gate, n) && Number(gate[n]) !== id) : []
  const unknown = gate && id === null ? names.filter((n) => Object.hasOwn(gate, n)) : []
  const off = names.filter(mine)
  const c = hubChanges(dir, tool)

  log(`tool: ${tool}${repository ? ` (${repository}, ${id})` : ' (no record in the hub)'}`)
  log(`names: ${names.join(', ')}`)
  log(`PUB_SKILLS of ${org}: ${gate === null ? 'not readable or not there' : off.length ? `remove ${off.join(', ')}` : 'none of the names; nothing to remove'}`)
  for (const n of others) log(`PUB_SKILLS: ${n} belongs to another repository; left as it is`)
  if (unknown.length) log(`PUB_SKILLS: ${unknown.join(', ')} left as they are: the hub has no record of ${tool}, so its repository is not known; rerun with --repository <owner>/<name> to take them off`)
  log(`hub commit: ${ours ? 'made, not pushed yet' : c.any ? message(tool, reason, names, c).split('\n').slice(2, 4).join('; ') : 'nothing to remove'}`)
  if (!yes) {
    log('plan only; run again with --yes to revoke')
    return { done: false, off, changes: c, dir }
  }

  // The hub's change is made and checked first, so that a refused check
  // leaves the gate as it was; then the gate, then the commit.
  // Any failure before the commit takes back the hub's change, so that the
  // next run starts from a clean checkout and finishes the revoke.
  try {
    if (!ours && c.any) {
      applyHub(dir, tool, git)
      const v = vetHub(dir)
      if (!v.ok) throw new Error(`the hub's check refuses the result; nothing changed:\n${v.output}`)
    }
    if (off.length) {
      const next = Object.fromEntries(Object.entries(gate).filter(([n]) => !off.includes(n)))
      gh.setGate(org, repo, next)
      log(`PUB_SKILLS: ${off.join(', ')} removed`)
    }
    if (!ours && c.any) {
      git('commit', '--quiet', '-m', message(tool, reason, names, c))
      log(`committed: ${git('rev-parse', 'HEAD')}`)
    }
  } catch (err) {
    if (!ours && c.any) git('reset', '--quiet', '--hard', 'HEAD')
    throw err
  }
  if (ours || c.any) {
    git('push', '--quiet', 'origin', 'HEAD:main')
    log(`pushed to ${hub} main`)
  } else log('the hub holds nothing of the tool; nothing to push')
  return { done: true, off, changes: c, dir }
}

// vetWith runs the hub's check of its CI (vet, transition) from a checkout
// of skills-action; without one, it clones the version of this skill.
export function vetWith(action) {
  return (dir) => {
    let root = action
    if (!root) {
      root = join(tmpdir(), `skills-action-${ACTION_VERSION}`)
      if (!existsSync(root)) sh('git', ['clone', '--quiet', '--depth', '1', '--branch', `v${ACTION_VERSION}`, 'https://github.com/octomation/skills-action', root])
    }
    try {
      const output = sh('node', [join(root, 'bin', 'octolab-skills.mjs'), 'vet', dir, '--mode', 'transition'])
      return { ok: true, output }
    } catch (err) {
      return { ok: false, output: `${err.stdout || ''}${err.stderr || ''}`.trim() }
    }
  }
}

const FLAGS = { '--tool': 'tool', '--reason': 'reason', '--extra-skills': 'extra', '--hub': 'hub', '--hub-path': 'hubPath', '--action': 'action', '--repository': 'repository' }

export function parseArgs(argv) {
  const opts = { hub: HUB, yes: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--yes') {
      opts.yes = true
      continue
    }
    const [flag, inline] = argv[i].split(/=(.*)/s)
    if (!FLAGS[flag]) throw new Error(`unknown option ${flag}`)
    opts[FLAGS[flag]] = inline ?? argv[++i]
  }
  return opts
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const opts = parseArgs(process.argv.slice(2))
    revoke(opts, { vetHub: vetWith(opts.action) })
  } catch (err) {
    console.error(`revoke: ${err.message}`)
    process.exit(1)
  }
}

