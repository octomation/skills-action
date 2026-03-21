#!/usr/bin/env node
// Connects a tool repository to a skills hub (a showcase of the type skills,
// named by --hub; the skill names none of its own):
//   1. AGENTS.md: the common block hub:presentation v1 and the block
//      hub:skills v1 after the shared algorithm of the four hub skills, and a
//      step about og.png turned into thumb.png (agents.mjs);
//   2. .github/workflows/cd.hub.yml: the skeleton (assets/cd.hub.yml) when it is not
//      there, the step Link skills and the job skills in their areas;
//   3. the release workflow (on a push of tags): the job hub after the job
//      that makes the release, or a minimal cd.yml when there is none: the
//      job release (gh release create from the tag) and the job hub after it;
//      with the input tag of workflow_dispatch, the job hub publishes on that
//      dispatch too;
//   4. the CI workflow (on pull_request): the job hub-check and the step
//      Check skills in its area, or ci.hub.yml when there is none; with an
//      input ref or tag, the checkout of hub-check reads it;
//   5. what is left to people: the secrets of the App token and the admission
//      of this repository, by its id, in the hub's gate PUB_SKILLS.
// The templates name this action by its version only; connect pins it by the
// commit of that version's tag, @<sha> # vX.Y.Z, and keeps a pin of the same
// version that the workflows hold already. No SHA is written in the skill.
// A refusal (a broken marker, a pair not closed, an area twice) writes no
// file. Text outside the markers stays, but for the og.png step and
// the job added at the end of jobs:.
//
//   node connect.mjs [--repo <dir>] [--tool <name>] [--skills "<a b>"]
//     [--platforms "<macos linux>"] [--embedded true [--binary <name>] [--binary-agents "codex claude-code"]]
//     [--mcp true] [--guide <https URL>] --hub owner/name [--dry-run]

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { connect, parseBlock } from './agents.mjs'
import { Refusal, areasOf, asset, cdHub, checkJob, hasJob, hubJob, makesRelease } from './hubfiles.mjs'
import { parseWorkflow } from './workflows.mjs'

// The names the hub accepts (the skill contract): kebab-case, at most 64
// characters, not all digits. A repository and a hub are owner/name of GitHub.
export const isSkillName = (n) => typeof n === 'string' && n.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n) && !/^\d+$/.test(n)
export const isRepository = (r) => typeof r === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(r) && !/\/\.\.?$/.test(r)

// FORM is the jq test of the form of the gate: an object whose keys are all
// repository ids and whose values are all strings. The commands write
// nothing to a variable of another form, so a gate of both forms is never
// made.
const FORM = 'type == "object" and all(to_entries[]; (.key | test("^[1-9][0-9]*$")) and (.value | type == "string"))'
const NOT_FORM = 'error("PUB_SKILLS is not in the form {\\"<repository id>\\": \\"owner/repo\\"}")'

// admission is the one command an owner runs; the same text publish puts in
// its refusal. The gate PUB_SKILLS admits publishers:
// {"<repository id>": "owner/repo"}, and holds no names. The command reads the variable, adds the pair of this repository and
// writes it back with PATCH, which keeps the repositories it is shared with;
// when the organization has no such variable (404) it creates it, shared
// with the hub alone; then it reads the value back. Every step fails closed,
// and the value stays in shell variables: never printed or saved.
export function admission(hub, repository) {
  if (!isRepository(hub)) throw new Error(`hub: ${hub} is not owner/name`)
  if (!isRepository(repository)) throw new Error(`repository: ${repository} is not owner/name`)
  const [org, name] = hub.split('/')
  const api = `orgs/${org}/actions/variables/PUB_SKILLS`
  return (
    `id=$(gh api repos/${repository} -q .id) && ` +
    `if cur=$(gh variable get PUB_SKILLS --org ${org} 2>/dev/null); then ` +
    `v=$(printf '%s' "$cur" | jq -ce --arg id "$id" --arg r ${repository} 'if ${FORM} then . + {($id): $r} else ${NOT_FORM} end') && ` +
    `gh api -X PATCH ${api} -f value="$v" >/dev/null; ` +
    `else gh api ${api} 2>&1 >/dev/null | grep -q 'HTTP 404' && ` +
    `v=$(jq -nc --arg id "$id" --arg r ${repository} '{($id): $r}') && ` +
    `gh variable set PUB_SKILLS --org ${org} --visibility selected --repos ${name} --body "$v"; fi && ` +
    `gh variable get PUB_SKILLS --org ${org} | jq -e --arg id "$id" '.[$id] != null' >/dev/null`
  )
}

const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))
export const SECRETS = ['OCTOLAB_RELEASER_CLIENT_ID', 'OCTOLAB_RELEASER_KEY']
const ACTION = 'octomation/skills-action'

export const blocks = () => ({
  common: parseBlock(readFileSync(join(ASSETS, 'presentation-block.md'), 'utf8')),
  channel: parseBlock(readFileSync(join(ASSETS, 'skills-block.md'), 'utf8')),
})

// The inputs of the channel each area carries, in this order; link takes
// the ones that change the link: the names of the skills.
const INPUTS = ['tool', 'skills', 'platforms', 'embedded', 'binary', 'binary-agents', 'mcp', 'guide']
const LINK_INPUTS = ['tool', 'skills']

// yamlValue writes a value of an input: true and false quoted (inputs are
// strings), the rest plain; the values are checked before.
const yamlValue = (v) => (v === 'true' || v === 'false' ? `'${v}'` : v)

export function renderInputs(inputs, names, indent) {
  return names
    .filter((k) => inputs[k] !== undefined && inputs[k] !== '')
    .map((k) => `${' '.repeat(indent)}${k}: ${yamlValue(inputs[k])}\n`)
    .join('')
}

// VERSION is the version of this skill, which is the version of the action it
// pins: metadata.version of its SKILL.md.
export const VERSION = /^\s+version:\s*"?(\d+\.\d+\.\d+)"?\s*$/m.exec(readFileSync(join(ASSETS, '..', 'SKILL.md'), 'utf8'))[1]
const ACTION_URL = `https://github.com/${ACTION}`

// lsRemote lists the refs of the tag of a version and the commit it peels to,
// as git ls-remote prints them; null without network or git.
export function lsRemote(version) {
  try {
    return execFileSync('git', ['ls-remote', ACTION_URL, `refs/tags/v${version}`, `refs/tags/v${version}^{}`], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
  } catch {
    return null
  }
}

// commitOf reads the commit of the tag vX.Y.Z from the output of lsRemote: the
// peeled line of an annotated tag, else the line of a lightweight one; null
// when the tag is not there.
export function commitOf(listing, version) {
  if (!listing) return null
  const refs = Object.fromEntries(listing.split('\n').map((l) => l.split('\t')).filter((p) => p.length === 2 && /^[0-9a-f]{40}$/.test(p[0])).map(([sha, ref]) => [ref.trim(), sha]))
  return refs[`refs/tags/v${version}^{}`] || refs[`refs/tags/v${version}`] || null
}

// pinOf gives the reference after the action's name: the pin of the same
// version the workflows hold already in a step (uses: at the start of a line,
// this action by its exact name), else the commit of the tag, else the tag
// itself marked on the same line, `# pin: sha after release`, with a note:
// the next run with the network pins the commit. Two different commits for
// one version are a refusal: neither is overwritten.
export const PIN_MARK = '# pin: sha after release'
export function pinOf(texts, version, list = lsRemote) {
  const esc = version.replaceAll('.', '\\.')
  const step = new RegExp(`^\\s*(?:-\\s+)?uses:\\s*${ACTION}@([0-9a-f]{40})\\s+#\\s*v${esc}\\s*$`, 'gm')
  const held = [...new Set(texts.flatMap((t) => [...t.matchAll(step)].map((m) => m[1])))]
  if (held.length > 1) throw new Refusal(`the workflows pin ${ACTION} v${version} to more than one commit (${held.join(', ')}); leave one of them`)
  if (held.length === 1) return { pin: `@${held[0]} # v${version}` }
  const sha = commitOf(list(version), version)
  if (sha) return { pin: `@${sha} # v${version}` }
  return {
    pin: `@v${version} ${PIN_MARK}`,
    note: `${ACTION}@v${version}: the commit of its tag is not known (no network, or no tag yet); pinned by the tag, marked ${PIN_MARK}. Run this again with the network to pin it by the commit`,
  }
}

// SELF_USES is the reference of this action in the areas of its own
// repository: the code of the commit being released. A pin by SHA
// cannot name the commit it is written in.
const SELF_USES = 'uses: ./'

// isSelf tells whether the repository is this action's own: action.yml in its
// root and the name octomation/skills-action.
export const isSelf = (repo, repository) => existsSync(join(repo, 'action.yml')) && (repository || '').toLowerCase() === ACTION

// areas are the texts of the skills channel for cd.hub.yml and CI; in the
// action's own repository (self) they call it by ./.
export function areas(inputs, hub, { self = false, pin = `@v${VERSION} ${PIN_MARK}` } = {}) {
  const [owner, name] = hub.split('/')
  const fill = (t) => {
    t = t.replaceAll('__HUB__', hub).replaceAll('__HUB_OWNER__', owner).replaceAll('__HUB_NAME__', name)
    return t.replace(new RegExp(`uses: ${ACTION}@v${VERSION.replaceAll('.', '\\.')}$`, 'gm'), self ? SELF_USES : `uses: ${ACTION}${pin}`)
  }
  return {
    link: fill(asset('link.region.yml')).replace('__LINK_INPUTS__', renderInputs(inputs, LINK_INPUTS, 10)),
    publish: fill(asset('publish.region.yml')).replace('__INPUTS__', renderInputs(inputs, INPUTS, 10)),
    check: fill(asset('check.region.yml')).replace('__INPUTS__', renderInputs(inputs, INPUTS, 10)),
  }
}

// checkInputs refuses a value that would not be a plain YAML scalar of its
// input: the values go into workflow files.
export function checkInputs(inputs) {
  const bad = []
  if (!isSkillName(inputs.tool)) bad.push(`${inputs.tool}: not a skill name (kebab-case, at most 64 characters, not all digits); name the tool with --tool`)
  const names = (inputs.skills || '').split(' ').filter(Boolean)
  if (new Set(names).size !== names.length) bad.push('skills: duplicate name')
  for (const n of names) if (!isSkillName(n)) bad.push(`${n}: not a skill name (kebab-case, at most 64 characters, not all digits)`)
  if (inputs.platforms && !/^(macos|linux|windows)( (macos|linux|windows))*$/.test(inputs.platforms)) bad.push(`--platforms: macos, linux or windows, separated by spaces`)
  for (const k of ['embedded', 'mcp']) if (inputs[k] && !['true', 'false'].includes(inputs[k])) bad.push(`--${k}: true or false`)
  if (inputs.binary && !isSkillName(inputs.binary)) bad.push(`--binary: a command name`)
  if (inputs['binary-agents']) {
    const agents = inputs['binary-agents'].split(' ')
    if (inputs.embedded !== 'true') bad.push('--binary-agents requires --embedded true')
    if (agents.some((a) => !['antigravity', 'codex', 'claude-code'].includes(a)) || new Set(agents).size !== agents.length) {
      bad.push('--binary-agents: list antigravity, codex or claude-code at most once each')
    }
  }
  if (inputs.guide && !/^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/.test(inputs.guide)) bad.push(`--guide: an https URL`)
  if (bad.length) throw new Error(bad.join('; '))
}

const workflowsOf = (repo) => {
  const dir = join(repo, '.github', 'workflows')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => ({ f, path: join(dir, f), text: readFileSync(join(dir, f), 'utf8') }))
}

// onTags tells whether a workflow runs on a push of tags.
const onTags = (w) => w.wf.on.includes('push') && /^\s+tags(-ignore)?:/m.test(w.text.slice(0, w.text.search(/^jobs:/m) >>> 0))

// unknownInputs is where a workflow writes the inputs of the events in flow
// style, which the reader does not read: { unknown: '<file>:<line>' }, or
// null when every one of them is read.
const unknownInputs = (w, events) => {
  const line = events.map((e) => w.wf.unread[e]).filter(Boolean).sort((a, b) => a - b)[0]
  return line ? { unknown: `.github/workflows/${w.f}:${line}` } : null
}

// dispatchTag tells whether a release workflow takes the tag to release as
// the input tag of workflow_dispatch: its job hub publishes on that dispatch
// too. A workflow without it keeps the job hub of a tag push only, which
// names no input it does not declare. Inputs in flow style are unknown,
// never absent: { unknown }.
const dispatchTag = (w) => unknownInputs(w, ['workflow_dispatch']) ?? (w.wf.inputs.workflow_dispatch || []).includes('tag')

// refInput is the input of a CI workflow that carries the ref to check, so
// that its job hub-check checks the tag a release workflow passes when it
// calls or dispatches it: the one of ref and tag that workflow_call or
// workflow_dispatch declares. Neither, or both: null, the ref of the event,
// with a note for both. Inputs in flow style are unknown: { unknown }.
const refInput = (w, notes) => {
  const unknown = unknownInputs(w, ['workflow_call', 'workflow_dispatch'])
  if (unknown) return unknown
  const declared = new Set([...(w.wf.inputs.workflow_call || []), ...(w.wf.inputs.workflow_dispatch || [])])
  const found = ['ref', 'tag'].filter((n) => declared.has(n))
  if (found.length > 1) notes.push(`.github/workflows/${w.f} declares both inputs ref and tag; the checkout of the job hub-check reads the ref of the event: give it the input that carries the tag by hand`)
  return found.length === 1 ? found[0] : null
}

// Some publishers skip prereleases before calling check. Preserve that
// opt-in only where it already exists, and read the new primary's version.
function checkArea(text, file, area, primary) {
  const lines = text.split('\n')
  const held = areasOf(lines, 'check', file)?.areas.find((a) => a.channel === 'skills')
  if (!held || held.version !== 1) return area
  const old = lines.slice(held.start + 1, held.stop).join('\n')
  if (!/Select stable skill checks|skills-check/.test(old)) return area

  const guard = asset('stable-check.step.yml')
  const step = '      - name: Check skills\n'
  const condition = "        if: ${{ !cancelled() && steps.skills-check.outputs.enabled == 'true' }}"
  const normalized = old.replace(/skills\/[a-z0-9-]+\/SKILL\.md/, 'skills/__PRIMARY__/SKILL.md')
  if (!normalized.startsWith(guard + step + condition + '\n')) {
    throw new Refusal(`${file}: review the custom prerelease check by hand before reconnecting`)
  }
  return area.replace(step + '        if: ${{ !cancelled() }}', () => guard.replace('__PRIMARY__', primary) + step + condition)
}

// plan computes every file to write, or throws: nothing is written before
// all of them are known. Returns { files: [{ path, text, before }], notes }.
export function plan(repo, inputs, hub, { self = false, list = lsRemote } = {}) {
  const notes = []
  const all = workflowsOf(repo).map((w) => ({ ...w, wf: parseWorkflow(w.text) }))
  let pin
  if (!self) {
    const p = pinOf(all.map((w) => w.text), VERSION, list)
    pin = p.pin
    if (p.note) notes.push(p.note)
  }
  if (self) notes.push(`the repository of ${ACTION} itself: its areas call the action by ./, the code of the commit being released; the areas of other channels pin their actions by SHA as usual`)
  // One planned text per path: a workflow that both releases and runs on
  // pull requests gets the job hub and the job hub-check, one after the other.
  const planned = new Map()
  const add = (path, text, before) => {
    const first = planned.get(path)?.before
    planned.set(path, { path, text, before: first === undefined ? before : first })
  }
  const textOf = (w) => planned.get(w.path)?.text ?? w.text
  const a = areas(inputs, hub, { self, pin })
  const dir = join(repo, '.github', 'workflows')

  // 1. cd.hub.yml.
  const hubPath = join(dir, 'cd.hub.yml')
  const hubBefore = existsSync(hubPath) ? readFileSync(hubPath, 'utf8') : null
  const h = cdHub(hubBefore, a, '.github/workflows/cd.hub.yml')
  notes.push(...h.notes)
  add(hubPath, h.text, hubBefore)

  // 2. The release workflow and its job hub.
  const others = all.filter((w) => !['cd.hub.yml', 'ci.hub.yml'].includes(w.f))
  const callers = others.filter((w) => w.text.includes('./.github/workflows/cd.hub.yml'))
  const releasing = others.filter(onTags)
  if (callers.length) {
    // The job hub is there (it is known by its name and its uses): one of
    // the skill's forms is brought to the inputs of its workflow.
    for (const w of callers.filter((c) => hasJob(textOf(c).split('\n'), 'hub'))) {
      const r = hubJob(textOf(w), null, `.github/workflows/${w.f}`, dispatchTag(w))
      notes.push(...r.notes)
      if (r.changed) add(w.path, r.text, w.text)
    }
  } else if (releasing.length === 0) {
    const path = join(dir, 'cd.yml')
    if (existsSync(path)) notes.push(`.github/workflows/cd.yml exists but does not run on tags; nothing written: call cd.hub.yml from the release workflow by hand (assets/hub.job.yml)`)
    else {
      add(path, asset('cd.yml'), null)
      notes.push('.github/workflows/cd.yml: no release workflow; written: on a push of v* tags, the job release makes the GitHub release from the tag and its annotation (gh release create --notes-from-tag; one that is there already stays), then the job hub publishes it')
    }
  } else {
    const found = releasing.flatMap((w) => w.wf.jobs.filter((j) => j.steps.some(makesRelease)).map((j) => ({ w, j })))
    if (found.length !== 1) {
      notes.push(`the job that makes the release is ${found.length ? 'not one' : 'not found'} in ${releasing.map((w) => w.f).join(', ')}; nothing written. Add after it:\n${asset('hub.job.yml').replaceAll('__JOB__', '<job>')}`)
    } else {
      const { w, j } = found[0]
      const r = hubJob(textOf(w), j.id, `.github/workflows/${w.f}`, dispatchTag(w))
      notes.push(...r.notes)
      add(w.path, r.text, w.text)
    }
  }

  // 3. CI: the job hub-check.
  const ci = all.find((w) => w.f === 'ci.hub.yml') || (() => {
    const pr = others.filter((w) => w.wf.on.includes('pull_request'))
    return pr.find((w) => /^\s+# hub:check begin\s*$/m.test(w.text)) || (pr.length === 1 ? pr[0] : pr.find((w) => w.f === 'ci.yml') || null)
  })()
  if (ci) {
    const file = `.github/workflows/${ci.f}`
    const check = checkArea(textOf(ci), file, a.check, inputs.skills?.split(' ')[0] || inputs.tool)
    const r = checkJob(textOf(ci), check, file, refInput(ci, notes))
    notes.push(...r.notes)
    add(ci.path, r.text, ci.text)
  } else {
    const r = checkJob(null, a.check, '.github/workflows/ci.hub.yml')
    notes.push(...r.notes)
    add(join(dir, 'ci.hub.yml'), r.text, null)
  }

  // 4. Workflows of the old layout: a call of the action outside the areas.
  for (const w of others) {
    if (w === ci) continue
    const uses = w.wf.jobs.some((j) => j.steps.some((st) => (st.uses || '').toLowerCase().startsWith(`${ACTION}@`)))
    if (uses) notes.push(`.github/workflows/${w.f} calls ${ACTION} outside cd.hub.yml and the job hub-check: the layout of v0.3.0 publishes from cd.hub.yml; remove that job (or the file) with the user's word`)
  }
  const files = [...planned.values()].filter((f) => f.text !== f.before)
  return { files, notes }
}

// leftover is what a person does: no value of a secret or of the gate is
// read or printed, only the commands.
export function leftover({ hub, repository }) {
  const app = `The job skills of cd.hub.yml mints the hub's token with the GitHub App of ${SECRETS.join(' and ')} (secrets: inherit from cd.yml). Its installation on ${hub} must have Contents: write and Variables: read; if Variables is missing, add it in the App's settings and accept it in the installation.`
  if (!repository) {
    return [app, `The repository has no origin on GitHub: rerun with --repository <owner>/<name> to get the command for its admission in PUB_SKILLS of ${hub}.`]
  }
  return [
    app,
    `An owner of the organization of ${hub} admits this repository in PUB_SKILLS, by its id; one admission covers everything it publishes there (the value stays in shell variables, never shown or saved):`,
    `  ${admission(hub, repository)}`,
    '  Until it is done, publish is refused with this same command in its message; then rerun the failed job.',
  ]
}

// checkCommand is the check of the working copy with the options of the
// connection, the same inputs the areas carry. The values are checked
// before: names, platforms and owner/name need no quoting beyond the
// double quotes of a list; a guide URL goes in single quotes, which it
// cannot hold. check is pure and makes zero network calls: when the
// repository is known, pipe `gh api repos/<owner>/<repo>` into
// `--repository-file -`.
export function checkCommand({ repo, inputs, repository = null }) {
  const opt = {
    skills: (v) => `"${v}"`,
    platforms: (v) => `"${v}"`,
    embedded: (v) => v,
    binary: (v) => v,
    'binary-agents': (v) => `"${v}"`,
    mcp: (v) => v,
    guide: (v) => `'${v}'`,
  }
  let cmd = `node <skills-action>/bin/octolab-skills.mjs check --path ${JSON.stringify(repo)} --tool ${inputs.tool}`
  for (const [k, q] of Object.entries(opt)) if (inputs[k] !== undefined && inputs[k] !== '') cmd += ` --${k} ${q(inputs[k])}`
  if (repository) cmd += ` --repository ${repository}`
  cmd += ' --repository-file -'
  return repository ? `gh api repos/${repository} | ${cmd}` : cmd
}

const FLAGS = {
  '--repo': 'repo',
  '--tool': 'tool',
  '--skills': 'skills',
  '--platforms': 'platforms',
  '--embedded': 'embedded',
  '--binary': 'binary',
  '--binary-agents': 'binaryAgents',
  '--mcp': 'mcp',
  '--guide': 'guide',
  '--hub': 'hub',
  '--repository': 'repository',
}

export function parseArgs(argv) {
  const opts = { repo: '.', tool: null, skills: '', hub: null, repository: null, dryRun: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') {
      opts.dryRun = true
      continue
    }
    const [flag, inline] = argv[i].split(/=(.*)/s)
    if (!FLAGS[flag]) throw new Error(`unknown option ${flag}`)
    const value = inline ?? argv[++i]
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} requires a value`)
    if (flag === '--skills' && (!value.trim() || opts.skills)) throw new Error('pass --skills once with the complete ordered list')
    opts[FLAGS[flag]] = value
  }
  return opts
}

// gitConfigOf finds the config of a checkout: .git/config, or through the
// gitdir of a worktree (.git as a file) and its commondir.
function gitConfigOf(repo) {
  const dot = join(repo, '.git')
  if (!statSync(dot).isFile()) return join(dot, 'config')
  const gitdir = resolve(repo, /^gitdir: (.+)$/m.exec(readFileSync(dot, 'utf8'))[1].trim())
  const common = join(gitdir, 'commondir')
  return join(existsSync(common) ? resolve(gitdir, readFileSync(common, 'utf8').trim()) : gitdir, 'config')
}

// originOf reads owner/name of the remote origin from the git config.
function originOf(repo) {
  try {
    const config = readFileSync(gitConfigOf(repo), 'utf8')
    const url = /\[remote "origin"\][^[]*?url = (\S+)/.exec(config)?.[1]
    return url ? /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url)?.[1] || null : null
  } catch {
    return null
  }
}

export function run(opts, write = (s) => process.stdout.write(s)) {
  const repo = resolve(opts.repo)
  const skillsDir = join(repo, 'skills')
  const tool = opts.tool || (existsSync(skillsDir) && readdirSync(skillsDir).length === 1 ? readdirSync(skillsDir)[0] : null) || basename(repo)
  const skills = (opts.skills || '').split(/\s+/).filter(Boolean)
  const repository = opts.repository || originOf(repo)
  if (!opts.hub) throw new Error('--hub: name the hub, owner/name of the showcase repository the skills are published to')
  if (!isRepository(opts.hub)) throw new Error(`--hub: ${opts.hub} is not owner/name`)
  if (repository && !isRepository(repository)) throw new Error(`repository: ${repository} is not owner/name`)
  const inputs = { tool, skills: skills.join(' '), platforms: opts.platforms, embedded: opts.embedded, binary: opts.binary, 'binary-agents': opts.binaryAgents, mcp: opts.mcp, guide: opts.guide }
  for (const k of Object.keys(inputs)) if (typeof inputs[k] === 'string') inputs[k] = inputs[k].trim().replace(/\s+/g, ' ')
  if (inputs.embedded === 'false') delete inputs.embedded
  if (inputs.mcp === 'false') delete inputs.mcp
  checkInputs(inputs)
  const { common, channel } = blocks()

  // Every file is computed first; a refusal writes nothing.
  const agentsPath = join(repo, 'AGENTS.md')
  const before = existsSync(agentsPath) ? readFileSync(agentsPath, 'utf8') : ''
  const { text, notes } = connect(before, common, channel)
  let wf
  try {
    wf = plan(repo, inputs, opts.hub, { self: isSelf(repo, repository), list: opts.lsRemote || lsRemote })
  } catch (err) {
    if (err instanceof Refusal) throw new Error(`${err.message}; nothing written`)
    throw err
  }
  const files = [...(text !== before ? [{ path: agentsPath, text, before }] : []), ...wf.files]
  for (const f of files) {
    if (!opts.dryRun) {
      mkdirSync(join(f.path, '..'), { recursive: true })
      writeFileSync(f.path, f.text)
    }
    write(`${opts.dryRun ? 'would write' : 'wrote'} ${f.path.slice(repo.length + 1)}\n`)
  }
  if (!files.length) write('nothing to change: the blocks and the areas are in place\n')
  for (const n of [...notes, ...wf.notes]) write(`note: ${n}\n`)

  write('\nLeft to people:\n')
  for (const l of leftover({ hub: opts.hub, repository })) write(`${l}\n`)
  write(`\nNow run check and fix what it refuses (check is pure and offline; PUB_SKILLS admission and ${inputs.tool} ownership in ${opts.hub}'s ownership.yml are enforced by publish):\n  ${checkCommand({ repo, inputs, repository })}\n`)
  return { tool, text, notes: [...notes, ...wf.notes], files }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    run(parseArgs(process.argv.slice(2)))
  } catch (err) {
    console.error(`connect: ${err.message}`)
    process.exit(1)
  }
}
