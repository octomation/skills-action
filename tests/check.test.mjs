// Zero-network check: explicit local JSON inputs (event-file / repository-file),
// strict metadata validation, identity cross-checks, foreign input rejection,
// CLI stdin and rejected flags, and offline zero-network integration tests
// against the committed bundles dist/scripts/action.mjs and
// dist/bin/octolab-skills.mjs.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { UsageError, check, envFromArgs } from '../scripts/check.mjs'
import { EventInputError, checkRepositoryIdentity, loadRepository, repositoryFromEvent, validateRepository } from '../scripts/event.mjs'

const ACTION = fileURLToPath(new URL('../dist/scripts/action.mjs', import.meta.url))
const CLI = fileURLToPath(new URL('../dist/bin/octolab-skills.mjs', import.meta.url))

const REPO = {
  id: 700000001,
  full_name: 'acme/rocket',
  description: '🚀 Launches local services from the command line.',
  homepage: 'https://rocket.acme.example/',
  topics: ['kind--cli', 'theme--dev-workflow', 'family--acme'],
  is_template: false,
  archived: false,
  fork: false,
  license: { spdx_id: 'MIT' },
  private: false,
  visibility: 'public',
  default_branch: 'main',
}

const SKILL_MD = `---
name: rocket
description: Launch local services with the rocket CLI.
metadata:
  version: "1.2.0"
  tool: rocket
  tool-version-range: ">=1.2.0 <2.0.0"
  summary: "Starts and stops project services from the terminal."
  platforms: "macos linux"
---

# rocket
`

function png(width, height) {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}

function makeWorkspace(t, { skill = SKILL_MD, readme = '# Rocket\n\nLaunches local services from the command line.\n', thumb = png(1200, 630), guides = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skills-check-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  if (skill !== null) {
    mkdirSync(join(dir, 'skills', 'rocket'), { recursive: true })
    writeFileSync(join(dir, 'skills', 'rocket', 'SKILL.md'), skill)
  }
  if (readme !== null) writeFileSync(join(dir, 'README.md'), readme)
  if (thumb !== null) {
    mkdirSync(join(dir, 'docs', 'public'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'public', 'thumb.png'), thumb)
  }
  if (guides !== null) {
    mkdirSync(join(dir, '.github'), { recursive: true })
    writeFileSync(join(dir, '.github', 'hugs.json'), typeof guides === 'string' ? guides : JSON.stringify(guides))
  }
  return dir
}

// --- event.mjs validation ---------------------------------------------------

test('event.mjs strictly validates required and optional repository fields', () => {
  assert.deepEqual(validateRepository(REPO), REPO)
  assert.deepEqual(repositoryFromEvent({ repository: REPO }), REPO)

  for (const [label, bad, re] of [
    ['non-object', [], /expected a JSON object/],
    ['bad id', { ...REPO, id: '1' }, /id must be a positive safe integer/],
    ['zero id', { ...REPO, id: 0 }, /id must be a positive safe integer/],
    ['bad full_name', { ...REPO, full_name: 'rocket' }, /full_name must be owner\/name/],
    ['missing topics', { ...REPO, topics: undefined }, /topics is required/],
    ['non-string topic', { ...REPO, topics: [1] }, /topics must be an array of strings/],
    ['missing is_template', { ...REPO, is_template: undefined }, /is_template must be a boolean/],
    ['missing archived', { ...REPO, archived: 'false' }, /archived must be a boolean/],
    ['missing fork', { ...REPO, fork: 0 }, /fork must be a boolean/],
    ['bad description', { ...REPO, description: 42 }, /description must be a string or null/],
    ['bad homepage', { ...REPO, homepage: {} }, /homepage must be a string or null/],
    ['bad private', { ...REPO, private: 'no' }, /private must be a boolean/],
    ['bad visibility', { ...REPO, visibility: 'secret' }, /visibility must be one of/],
    ['bad license', { ...REPO, license: 'MIT' }, /license must be an object or null/],
    ['bad spdx_id', { ...REPO, license: { spdx_id: 1 } }, /license\.spdx_id must be a string or null/],
    ['bad parent', { ...REPO, parent: 'upstream/repo' }, /parent must be an object or null/],
    ['bad parent.full_name', { ...REPO, parent: { full_name: 1 } }, /parent\.full_name must be a string or null/],
  ]) {
    assert.throws(() => validateRepository(bad), (err) => err instanceof EventInputError && re.test(err.message), label)
  }

  assert.throws(
    () => repositoryFromEvent({ schedule: '0 7 1 * *' }),
    (err) => err instanceof EventInputError && /event payload has no repository object.*pass repository-file instead/.test(err.message),
  )
})

test('checkRepositoryIdentity cross-checks GITHUB_REPOSITORY and GITHUB_REPOSITORY_ID', () => {
  assert.deepEqual(checkRepositoryIdentity(REPO, { repository: 'ACME/Rocket', repositoryId: '700000001' }), [])
  assert.deepEqual(checkRepositoryIdentity(REPO, { repository: 'acme/other' }), ['acme/rocket does not match repository acme/other'])
  assert.deepEqual(checkRepositoryIdentity(REPO, { repositoryId: '999' }), ['acme/rocket has id 700000001, but the workflow runs in repository 999'])
  assert.deepEqual(checkRepositoryIdentity(REPO, { repositoryId: 'not-a-number' }), ['acme/rocket has id 700000001, but the workflow runs in repository not-a-number'])
})

test('loadRepository requires exactly one of eventFile or repositoryFile and supports stdin', (t) => {
  const dir = makeWorkspace(t)
  const eventPath = join(dir, 'event.json')
  const repoPath = join(dir, 'repo.json')
  writeFileSync(eventPath, JSON.stringify({ repository: REPO }))
  writeFileSync(repoPath, JSON.stringify(REPO))

  assert.deepEqual(loadRepository({ eventFile: 'event.json', cwd: dir }), REPO)
  assert.deepEqual(loadRepository({ repositoryFile: 'repo.json', cwd: dir }), REPO)
  assert.deepEqual(loadRepository({ repositoryFile: '-', allowStdin: true, stdin: JSON.stringify(REPO) }), REPO)
  assert.deepEqual(loadRepository({ eventFile: '-', allowStdin: true, stdin: JSON.stringify({ repository: REPO }) }), REPO)

  assert.throws(() => loadRepository({ cwd: dir }), /one of event-file or repository-file is required/)
  assert.throws(() => loadRepository({ eventFile: 'event.json', repositoryFile: 'repo.json', cwd: dir }), /exclude each other/)
  assert.throws(() => loadRepository({ repositoryFile: 'missing.json', cwd: dir }), /no such file/)
  writeFileSync(join(dir, 'bad.json'), '{not-json')
  assert.throws(() => loadRepository({ repositoryFile: 'bad.json', cwd: dir }), /not valid JSON/)
})

// --- check.mjs unit tests ---------------------------------------------------

test('check maps EventInputError to UsageError, checks identity, fork upstream note, and local guides', (t) => {
  const dir = makeWorkspace(t, { guides: { guides: { human: 'docs/', agent: 'docs/agents/' } } })
  assert.throws(() => check({ path: dir, tool: 'rocket' }), (err) => err instanceof UsageError && /one of event-file or repository-file is required/.test(err.message))
  assert.throws(() => check({ path: dir, tool: 'rocket', repo: { ...REPO, id: -1 } }), (err) => err instanceof UsageError && /id must be a positive safe integer/.test(err.message))
  assert.throws(() => check({ path: dir, tool: 'rocket', repo: REPO, eventFile: 'event.json' }), (err) => err instanceof UsageError && /cannot be combined/.test(err.message))
  assert.throws(() => check({ path: dir, tool: 'rocket', repo: REPO, callerRepository: 'bad' }), (err) => err instanceof UsageError && /not owner\/name/.test(err.message))

  const ok = check({ path: dir, tool: 'rocket', platforms: 'macos linux', repo: REPO, callerRepository: 'acme/rocket', callerId: '700000001' })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.refusals, [])
  assert.deepEqual(ok.preview.project.guides, { human: 'docs/', agent: 'docs/agents/' })

  const fork = check({ path: dir, tool: 'rocket', platforms: 'macos linux', repo: { ...REPO, fork: true } })
  assert.equal(fork.ok, true)
  assert.equal(fork.preview.project.upstream, null)
  assert.ok(fork.notes.some((n) => n.includes('project.upstream is null: repository is a fork')))
})

test('envFromArgs accepts --event-file / --repository-file and rejects --hub / --catalog / --catalog-repository / --token', () => {
  const env = envFromArgs(['--tool', 'rocket', '--event-file', 'event.json', '--repository-file=-'], {})
  assert.equal(env.TOOL, 'rocket')
  assert.equal(env.EVENT_FILE, 'event.json')
  assert.equal(env.REPOSITORY_FILE, '-')

  for (const flag of ['--hub', '--catalog', '--catalog-repository', '--token']) {
    assert.throws(() => envFromArgs([flag, 'octolab/skills'], {}), (err) => err instanceof UsageError && err.message.includes(flag), flag)
  }
  assert.throws(() => envFromArgs(['--tool'], {}), (err) => err instanceof UsageError && /requires a value/.test(err.message))
})

// --- offline zero-network integration tests against dist/ bundles -----------

// Writes a preload ESM module that blocks every outbound network API in Node
// (fetch, http, https, net, tls, dns) and records any attempt in logFile.
function writeNetworkBlocker(dir) {
  const logFile = join(dir, 'network-attempts.log')
  const blockerPath = join(dir, 'block-network.mjs')
  writeFileSync(
    blockerPath,
    `import { appendFileSync } from 'node:fs'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'

const logFile = ${JSON.stringify(logFile)}
const deny = (api) => (...args) => {
  appendFileSync(logFile, api + ' ' + String(args[0] ?? '') + '\\n')
  throw new Error('NETWORK_BLOCKED: ' + api)
}

globalThis.fetch = deny('fetch')
http.request = deny('http.request')
http.get = deny('http.get')
https.request = deny('https.request')
https.get = deny('https.get')
net.connect = deny('net.connect')
net.createConnection = deny('net.createConnection')
net.Socket.prototype.connect = deny('net.Socket.connect')
tls.connect = deny('tls.connect')
dns.lookup = deny('dns.lookup')
dns.resolve = deny('dns.resolve')
dns.promises.lookup = deny('dns.promises.lookup')
dns.promises.resolve = deny('dns.promises.resolve')
`,
  )
  return { blockerUrl: pathToFileURL(blockerPath).href, logFile }
}

function offlineEnv(blockerUrl, extra = {}) {
  const env = { ...process.env }
  for (const k of Object.keys(env)) {
    if (k.startsWith('INPUT_') || k.startsWith('GITHUB_') || k.startsWith('SKILLS_ACTION_') || k.startsWith('CATALOG_') || k.startsWith('CALLER_') || k.startsWith('SOURCE_') || k === 'EVENT_FILE' || k === 'REPOSITORY_FILE') {
      delete env[k]
    }
  }
  return {
    ...env,
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    http_proxy: 'http://127.0.0.1:1',
    https_proxy: 'http://127.0.0.1:1',
    GITHUB_TOKEN: '',
    NODE_OPTIONS: `--import=${blockerUrl}`,
    ...extra,
  }
}

function parseOutputs(file) {
  if (!existsSync(file)) return {}
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  )
}

test('offline zero-network integration: dist/scripts/action.mjs check makes zero outbound requests on valid and malformed inputs', (t) => {
  const dir = makeWorkspace(t)
  const { blockerUrl, logFile } = writeNetworkBlocker(dir)
  const eventPath = join(dir, 'event.json')
  const repoPath = join(dir, 'repo.json')
  const badEventPath = join(dir, 'schedule.json')
  const brokenJsonPath = join(dir, 'broken.json')
  writeFileSync(eventPath, JSON.stringify({ repository: REPO }))
  writeFileSync(repoPath, JSON.stringify(REPO))
  writeFileSync(badEventPath, JSON.stringify({ schedule: '0 7 1 * *' }))
  writeFileSync(brokenJsonPath, '{bad')

  const runAction = (inputs, extraEnv = {}) => {
    const outFile = join(dir, `out-${Math.random().toString(36).slice(2)}`)
    const sumFile = join(dir, `sum-${Math.random().toString(36).slice(2)}`)
    writeFileSync(outFile, '')
    writeFileSync(sumFile, '')
    const inputEnv = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [`INPUT_${k.replace(/ /g, '_').toUpperCase()}`, v]))
    const res = spawnSync(process.execPath, [ACTION], {
      cwd: dir,
      encoding: 'utf8',
      env: offlineEnv(blockerUrl, {
        GITHUB_OUTPUT: outFile,
        GITHUB_STEP_SUMMARY: sumFile,
        RUNNER_TEMP: dir,
        ...inputEnv,
        ...extraEnv,
      }),
    })
    return { ...res, outputs: parseOutputs(outFile) }
  }

  // 1. Valid event-file; ignores github-token and dry-run: 'false'.
  const pass = runAction(
    {
      command: 'check',
      'event-file': eventPath,
      tool: 'rocket',
      platforms: 'macos linux',
      'dry-run': 'false',
      'github-token': 'ghs_ignored_token',
      path: dir,
    },
    { GITHUB_REPOSITORY: 'acme/rocket', GITHUB_REPOSITORY_ID: '700000001' },
  )
  assert.equal(pass.status, 0, pass.stdout + pass.stderr)
  assert.equal(pass.outputs.decision, 'pass')
  assert.equal(pass.outputs.changed, 'false')
  assert.equal(JSON.parse(pass.outputs.record).repository, 'acme/rocket')

  const ordered = { command: 'check', 'repository-file': repoPath, tool: 'rocket', path: dir }
  const embedded = { ...ordered, embedded: 'true', binary: 'launch' }
  const agents = runAction({ ...embedded, 'binary-agents': 'codex antigravity' })
  assert.equal(agents.status, 0)
  assert.deepEqual(JSON.parse(agents.outputs.record).surface, { embedded: true, binary: 'launch', agents: ['codex', 'antigravity'], mcp: false })
  assert.deepEqual(JSON.parse(runAction(embedded).outputs.record).surface, { embedded: true, binary: 'launch', mcp: false })
  assert.equal(runAction({ ...ordered, 'binary-agents': 'codex' }).outputs.decision, 'refuse')
  for (const bad of ['codex codex', 'unlisted', 'bad;id']) {
    assert.equal(runAction({ ...embedded, 'binary-agents': bad }).outputs.decision, 'refuse')
  }
  assert.equal(envFromArgs(['--binary-agents', 'claude-code codex'], {}).BINARY_AGENTS, 'claude-code codex')
  mkdirSync(join(dir, 'skills', 'cli'))
  writeFileSync(join(dir, 'skills', 'cli', 'SKILL.md'), SKILL_MD.replace('name: rocket', 'name: cli'))
  for (const skills of ['cli', 'cli\nrocket']) {
    const result = runAction({ ...ordered, skills })
    assert.equal(result.status, 0, result.stderr)
    const record = JSON.parse(result.outputs.record)
    assert.deepEqual(record.skills.map((s) => s.name), skills.split('\n'))
    assert.equal(record.project.name, 'rocket')
    assert.match(record.digest, /^sha256:/)
    assert.notEqual(record.digest, JSON.parse(pass.outputs.record).digest)
  }
  for (const command of ['check', 'link', 'publish']) {
    const removed = runAction({ ...ordered, command, 'extra-skills': 'cli' })
    assert.equal(removed.status, 2)
    assert.match(removed.stderr, /extra-skills was removed/)
  }
  for (const skills of ['cli cli', 'cli,rocket', '42', '../cli']) {
    assert.equal(runAction({ ...ordered, skills }).outputs.decision, 'refuse')
  }

  writeFileSync(join(dir, 'skills', 'cli', 'SKILL.md'), 'é'.repeat(12001), { flag: 'a' })
  const oversized = runAction({ ...ordered, skills: 'rocket cli' })
  assert.equal(oversized.outputs.decision, 'refuse')
  assert.match(oversized.stdout, /skills\/cli\/SKILL.md: Antigravity loads only 24000/)

  // 2. Valid repository-file.
  const passRepo = runAction({ command: 'check', 'repository-file': repoPath, tool: 'rocket', platforms: 'macos linux', path: dir })
  assert.equal(passRepo.status, 0, passRepo.stdout + passRepo.stderr)
  assert.equal(passRepo.outputs.decision, 'pass')

  // 3. No implicit fallback to GITHUB_EVENT_PATH (exit 2).
  const noFallback = runAction({ command: 'check', tool: 'rocket', path: dir }, { GITHUB_EVENT_PATH: eventPath })
  assert.equal(noFallback.status, 2, noFallback.stdout + noFallback.stderr)
  assert.match(noFallback.stderr, /one of event-file or repository-file is required/)

  // 4. Both event-file and repository-file (exit 2).
  const both = runAction({ command: 'check', 'event-file': eventPath, 'repository-file': repoPath, tool: 'rocket', path: dir })
  assert.equal(both.status, 2)
  assert.match(both.stderr, /exclude each other/)

  // 5. Malformed inputs: schedule event without .repository, broken JSON, '-' rejected in action (exit 2).
  const sched = runAction({ command: 'check', 'event-file': badEventPath, tool: 'rocket', path: dir })
  assert.equal(sched.status, 2)
  assert.match(sched.stderr, /event payload has no repository object/)

  const broken = runAction({ command: 'check', 'repository-file': brokenJsonPath, tool: 'rocket', path: dir })
  assert.equal(broken.status, 2)
  assert.match(broken.stderr, /not valid JSON/)

  const dash = runAction({ command: 'check', 'repository-file': '-', tool: 'rocket', path: dir })
  assert.equal(dash.status, 2)
  assert.match(dash.stderr, /no such file/)

  // 6. Identity mismatch refusal (exit 1).
  const mismatch = runAction(
    { command: 'check', 'event-file': eventPath, tool: 'rocket', path: dir },
    { GITHUB_REPOSITORY: 'acme/other', GITHUB_REPOSITORY_ID: '999' },
  )
  assert.equal(mismatch.status, 1)
  assert.equal(mismatch.outputs.decision, 'refuse')
  assert.match(mismatch.stdout, /does not match repository acme\/other/)
  assert.match(mismatch.stdout, /workflow runs in repository 999/)

  // 7. Foreign inputs rejected on check (exit 2).
  for (const [key, val] of [
    ['catalog-repository', 'octolab/skills'],
    ['token', 'ghs_secret'],
    ['dry-run', 'true'],
    ['links', '[]'],
    ['link-file', 'link.json'],
    ['mode', 'strict'],
    ['listing', 'listing.json'],
  ]) {
    const res = runAction({ command: 'check', 'event-file': eventPath, tool: 'rocket', [key]: val, path: dir })
    assert.equal(res.status, 2, `foreign ${key}: ${res.stderr}`)
    assert.match(res.stderr, new RegExp(`check does not take the input\\(s\\):.*${key}`))
  }

  // 8. event-file and repository-file rejected on publish, link, vet, inspect, discovery (exit 2).
  for (const cmd of ['publish', 'link', 'vet', 'inspect', 'discovery']) {
    for (const [key, val] of [
      ['event-file', eventPath],
      ['repository-file', repoPath],
    ]) {
      const res = runAction({ command: cmd, [key]: val, tool: 'rocket', path: dir })
      assert.equal(res.status, 2, `${cmd} with ${key}: ${res.stderr}`)
      assert.match(res.stderr, new RegExp(`${cmd} does not take the input\\(s\\):.*${key}`))
    }
  }

  // Assert zero outbound network requests across every single run.
  assert.equal(existsSync(logFile), false, `unexpected outbound network attempts:\n${existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''}`)
})

test('offline zero-network integration: dist/bin/octolab-skills.mjs check makes zero outbound requests on valid, stdin, and invalid inputs', (t) => {
  const dir = makeWorkspace(t)
  const { blockerUrl, logFile } = writeNetworkBlocker(dir)
  const repoPath = join(dir, 'repo.json')
  const eventPath = join(dir, 'event.json')
  writeFileSync(repoPath, JSON.stringify(REPO))
  writeFileSync(eventPath, JSON.stringify({ repository: REPO }))

  const runCli = (args, { input, extraEnv = {} } = {}) =>
    spawnSync(process.execPath, [CLI, 'check', ...args], {
      cwd: dir,
      encoding: 'utf8',
      input,
      env: offlineEnv(blockerUrl, extraEnv),
    })

  // 1. Valid --repository-file (zero network, no git repo required).
  const ok = runCli(['--path', dir, '--tool', 'rocket', '--platforms', 'macos linux', '--repository-file', repoPath])
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  assert.match(ok.stdout, /check: OK/)

  // 2. Valid --repository-file - via stdin.
  const stdinRepo = runCli(['--path', dir, '--tool', 'rocket', '--platforms', 'macos linux', '--repository-file', '-'], {
    input: JSON.stringify(REPO),
  })
  assert.equal(stdinRepo.status, 0, stdinRepo.stdout + stdinRepo.stderr)
  assert.match(stdinRepo.stdout, /check: OK/)

  // 3. Valid --event-file - via stdin.
  const stdinEvent = runCli(['--path', dir, '--tool', 'rocket', '--platforms', 'macos linux', '--event-file', '-'], {
    input: JSON.stringify({ repository: REPO }),
  })
  assert.equal(stdinEvent.status, 0, stdinEvent.stdout + stdinEvent.stderr)
  assert.match(stdinEvent.stdout, /check: OK/)

  // 4. Malformed stdin JSON (exit 2).
  const badStdin = runCli(['--path', dir, '--tool', 'rocket', '--repository-file', '-'], { input: '{bad' })
  assert.equal(badStdin.status, 2)
  assert.match(badStdin.stderr, /not valid JSON/)

  // 5. Missing both files even when GITHUB_EVENT_PATH is set (exit 2).
  const noInput = runCli(['--path', dir, '--tool', 'rocket'], { extraEnv: { GITHUB_EVENT_PATH: eventPath } })
  assert.equal(noInput.status, 2)
  assert.match(noInput.stderr, /one of event-file or repository-file is required/)

  // 6. Rejected network/hub flags (exit 2).
  for (const flag of ['--hub', '--catalog', '--catalog-repository', '--token']) {
    const res = runCli(['--path', dir, '--tool', 'rocket', '--repository-file', repoPath, flag, 'octolab/skills'])
    assert.equal(res.status, 2, `${flag}: ${res.stderr}`)
    assert.match(res.stderr, new RegExp(`check does not take ${flag}`))
  }

  // Assert zero outbound network requests across every CLI run.
  assert.equal(existsSync(logFile), false, `unexpected outbound network attempts:\n${existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''}`)
})
