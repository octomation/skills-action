// revoke.mjs of the skill skills-action: on a local hub with a bare origin,
// gh faked; the hub's check is a stub here (vet is tested in e2e.test.mjs).

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { findHub, parseArgs, realGit, revoke, vetWith } from '../skills/skills-action/scripts/revoke.mjs'

const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim()

function hub() {
  const root = mkdtempSync(join(tmpdir(), 'revoke-'))
  const seed = join(root, 'seed')
  const put = (p, t) => {
    mkdirSync(join(seed, p, '..'), { recursive: true })
    writeFileSync(join(seed, p), t)
  }
  for (const [tool, id, skills] of [['alpha', 11, ['alpha', 'alpha-extra']], ['beta', 22, ['beta']]]) {
    put(`catalog/${tool}/index.json`, JSON.stringify({ schema: 2, repository_id: id, repository: `acme/${tool}`, skills: skills.map((name) => ({ name })) }))
    put(`plugins/${tool}/.claude-plugin/plugin.json`, '{}\n')
    put(`history/${tool}/v1.0.0.json`, '{}\n')
  }
  put('.claude-plugin/marketplace.json', JSON.stringify({ name: 'acme', plugins: [{ name: 'alpha' }, { name: 'beta' }] }, null, 2) + '\n')
  put('catalog.json', '{\n  "tools": {\n    "alpha": {\n      "keywords": ["a", "b"]\n    },\n    "beta": {\n      "keywords": ["c"]\n    }\n  }\n}\n')
  git(root, 'init', '--quiet', '-b', 'main', seed)
  git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.')
  git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'seed')
  git(root, 'clone', '--quiet', '--bare', seed, join(root, 'origin.git'))
  git(root, 'clone', '--quiet', join(root, 'origin.git'), join(root, 'hub'))
  git(join(root, 'hub'), 'config', 'user.name', 't')
  git(join(root, 'hub'), 'config', 'user.email', 't@t')
  // The origin is named as GitHub's acme/skills and goes to the bare repository.
  git(join(root, 'hub'), 'remote', 'set-url', 'origin', 'https://github.com/acme/skills.git')
  git(join(root, 'hub'), 'config', `url.${join(root, 'origin.git')}.insteadOf`, 'https://github.com/acme/skills.git')
  return { dir: join(root, 'hub'), origin: join(root, 'origin.git') }
}

const fakeGH = (gate) => ({
  gate,
  writes: 0,
  repoId: (r) => ({ 'acme/alpha': 11 })[r],
  getGate() {
    return this.gate && { ...this.gate }
  },
  setGate(org, repo, g) {
    this.writes++
    this.gate = g
  },
})

const run = (h, gh, extra = {}, deps = {}) => {
  const out = []
  const res = revoke({ names: ['alpha'], reason: 'the project is archived', hub: 'acme/skills', dir: h.dir, ...extra }, { gh, vetHub: () => ({ ok: true }), log: (s) => out.push(s), ...deps })
  return { res, out: out.join('\n') }
}

test('revoke: --dry-run prints the plan and changes nothing; without it, the names and the files go in one commit; again, nothing', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  const plan = run(h, gh, { dryRun: true })
  assert.match(plan.out, /PUB_SKILLS of acme: remove alpha, alpha-extra/)
  assert.match(plan.out, /hub commit:\n  \| chore\(alpha\): revoke\n  \| \n  \| Reason: the project is archived\n  \| Removed: catalog\/alpha\//)
  assert.match(plan.out, /dry run: nothing written/)
  assert.equal(gh.writes, 0)
  assert.ok(existsSync(join(h.dir, 'catalog', 'alpha')))

  run(h, gh)
  assert.deepEqual(gh.gate, { beta: 22 })
  const head = git(h.origin, 'log', '-1', '--format=%B', 'main')
  assert.match(head, /^chore\(alpha\): revoke\n\nReason: the project is archived\nRemoved: catalog\/alpha\/, plugins\/alpha\/, history\/alpha\/, the entry alpha of \.claude-plugin\/marketplace\.json, the entry alpha of catalog\.json\nNames off PUB_SKILLS: alpha, alpha-extra/)
  const files = git(h.origin, 'ls-tree', '-r', '--name-only', 'main').split('\n')
  assert.ok(!files.some((f) => /alpha/.test(f)))
  assert.ok(files.includes('catalog/beta/index.json'))
  assert.deepEqual(JSON.parse(readFileSync(join(h.dir, '.claude-plugin', 'marketplace.json'), 'utf8')).plugins, [{ name: 'beta' }])
  assert.equal(readFileSync(join(h.dir, 'catalog.json'), 'utf8'), '{\n  "tools": {\n    "beta": {\n      "keywords": ["c"]\n    }\n  }\n}\n')

  const again = run(h, gh)
  assert.equal(gh.writes, 1)
  assert.match(again.out, /nothing to push/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke finishes an interrupted run: the commit made, the push failed', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  const failing = (dir) => {
    const g = realGit(dir)
    return (...a) => {
      if (a[0] === 'push') throw new Error('network down')
      return g(...a)
    }
  }
  assert.throws(() => run(h, gh, {}, { gitFor: failing }), /network down/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '1')
  const again = run(h, gh)
  assert.match(again.out, /made, not pushed yet/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke leaves a name of another repository, refuses a dirty checkout and a refused check', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 99, beta: 22 })
  const p = run(h, gh, { dryRun: true })
  assert.match(p.out, /alpha-extra belongs to another repository; left as it is/)
  run(h, gh)
  assert.deepEqual(gh.gate, { 'alpha-extra': 99, beta: 22 })

  const d = hub()
  writeFileSync(join(d.dir, 'stray'), 'x')
  assert.throws(() => run(d, fakeGH({})), /uncommitted changes/)

  const v = hub()
  const vg = fakeGH({ alpha: 11 })
  assert.throws(() => run(v, vg, {}, { vetHub: () => ({ ok: false, output: 'bad' }) }), /check refuses the result; nothing changed:\nbad/)
  assert.equal(vg.writes, 0)
  // The check itself fails (its clone, say): the change is taken back too.
  assert.throws(() => run(v, vg, {}, { vetHub: () => { throw new Error('npx failed') } }), /npx failed/)
  assert.equal(git(v.dir, 'status', '--porcelain'), '')
  assert.equal(git(v.dir, 'status', '--porcelain'), '')
  assert.ok(existsSync(join(v.dir, 'catalog', 'alpha', 'index.json')))
  assert.throws(() => run(hub(), fakeGH({}), { reason: '' }), /--reason/)
})

test('revoke: no record left, the names stay unless --repository names the repository; a failed gate write takes back the hub change', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  // The hub commit made by hand before, the names still there; one of them given to another repository since.
  run(h, fakeGH({ alpha: 11 }))
  gh.gate = { alpha: 202, 'alpha-extra': 11, beta: 22 }
  const plain = run(h, gh, { extra: 'alpha-extra' })
  assert.match(plain.out, /left as they are: the hub has no record of alpha/)
  assert.equal(gh.writes, 0)
  run(h, gh, { extra: 'alpha-extra', repository: 'acme/alpha' })
  assert.deepEqual(gh.gate, { alpha: 202, beta: 22 })

  const f = hub()
  const failing = { ...fakeGH({ alpha: 11, 'alpha-extra': 11 }), setGate() { throw new Error('HTTP 403') } }
  assert.throws(() => run(f, failing), /HTTP 403/)
  assert.equal(git(f.dir, 'status', '--porcelain'), '')
  assert.ok(existsSync(join(f.dir, 'catalog', 'alpha', 'index.json')))
  const ok = fakeGH({ alpha: 11, 'alpha-extra': 11 })
  run(f, ok)
  assert.deepEqual(ok.gate, {})
  assert.equal(git(f.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke never prints the value of PUB_SKILLS, not even when it is broken', async () => {
  const { realGH } = await import('../skills/skills-action/scripts/revoke.mjs')
  assert.equal(typeof realGH.getGate, 'function')
  const h = hub()
  const broken = { getGate() { return realGHParse('alpha=101,beta=202') }, setGate() {}, repoId() {} }
  function realGHParse(raw) {
    try { return JSON.parse(raw) } catch { throw new Error('PUB_SKILLS of acme is not JSON; fix it by hand, revoke does not touch it') }
  }
  assert.throws(() => run(h, broken, { dryRun: true }), (err) => !/101|202/.test(err.message))
})

test('revoke refuses a --hub whose origin is another hub, before anything; without --hub it clones the hub', () => {
  const h = hub()
  git(h.dir, 'remote', 'set-url', 'origin', 'https://github.com/other/skills.git')
  const gh = fakeGH({ alpha: 11 })
  gh.getGate = () => assert.fail('the gate is read')
  assert.throws(() => run(h, gh), /--hub .* is not a clone of acme\/skills: its origin is not github\.com\/acme\/skills/)
  assert.equal(git(h.dir, 'status', '--porcelain'), '')
  assert.ok(existsSync(join(h.dir, 'catalog', 'alpha', 'index.json')))
  assert.equal(findHub('other/skills', { dir: h.dir }).dir, h.dir)
  assert.throws(() => findHub('acme/skills-two', { dir: h.dir }), /not a clone of acme\/skills-two/)
  const cloned = []
  const found = findHub('acme/skills', { clone: (url, to) => cloned.push([url, to]) })
  assert.equal(found.cloned, true)
  assert.deepEqual(cloned, [['https://github.com/acme/skills.git', found.dir]])
})

test('revoke: --no-push commits locally; a run without it pushes that commit', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  const kept = run(h, gh, { noPush: true })
  assert.match(kept.out, /not pushed \(--no-push\)/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '1')
  assert.equal(git(h.dir, 'log', '-1', '--format=%s'), 'chore(alpha): revoke')
  const pushed = run(h, gh)
  assert.match(pushed.out, /made, not pushed yet/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: several names in one commit; --extra-skills and --repository go with one name only', () => {
  const h = hub()
  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  run(h, gh, { names: ['alpha', 'beta'] })
  assert.deepEqual(gh.gate, {})
  assert.equal(git(h.origin, 'log', '-1', '--format=%s', 'main'), 'chore(alpha, beta): revoke')
  assert.deepEqual(git(h.origin, 'ls-tree', '-r', '--name-only', 'main').split('\n').filter((f) => /^(catalog|plugins|history)\//.test(f)), [])
  assert.throws(() => run(hub(), gh, { names: ['alpha', 'beta'], extra: 'x' }), /one tool only/)
  assert.throws(() => run(hub(), gh, { names: [] }), /at least one/)
})

test('revoke: the command line', () => {
  assert.deepEqual(parseArgs(['alpha', 'beta', '--reason', 'gone', '--hub', '/x', '--dry-run', '--no-push', '--hub-repository=acme/skills', '--extra-skills', 'a b']), {
    hub: 'acme/skills', dryRun: true, noPush: true, names: ['alpha', 'beta'], reason: 'gone', dir: '/x', extra: 'a b',
  })
  assert.throws(() => parseArgs(['--reason', 'gone']), /usage: revoke\.mjs <name>\.\.\. --reason/)
  assert.throws(() => parseArgs(['alpha']), /usage/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--yes']), /unknown option --yes/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--tool', 'y']), /unknown option --tool/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--hub-path', '/y']), /unknown option --hub-path/)
})

test('revoke: the hub check runs the vet of the pinned commit of this version, not a tag', () => {
  // Without the commit of the tag the check is refused, not run off a tag.
  assert.throws(() => vetWith(null, { list: () => null })('/hub'), /is not known .*--action/)
})

test('revoke: a dry run leaves a checkout behind origin/main as it is; a run fast-forwards it, then plans', () => {
  const h = hub()
  // Another commit reaches origin: beta changes.
  const other = join(h.dir, '..', 'other')
  git(h.dir, 'clone', '--quiet', h.origin, other)
  writeFileSync(join(other, 'catalog', 'beta', 'index.json'), JSON.stringify({ schema: 2, repository_id: 22, repository: 'acme/beta', skills: [{ name: 'beta' }], v: 2 }))
  git(other, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'beta')
  git(other, 'push', '--quiet', 'origin', 'HEAD:main')
  const before = git(h.dir, 'rev-parse', 'HEAD')

  const gh = fakeGH({ alpha: 11, 'alpha-extra': 11, beta: 22 })
  // The dry run does not fetch: origin/main is fetched here as a run would.
  git(h.dir, 'fetch', '--quiet', 'origin', 'main')
  const plan = run(h, gh, { dryRun: true })
  assert.match(plan.out, /is 1 commit\(s\) behind origin\/main; the plan reads the checkout as it is/)
  assert.equal(git(h.dir, 'rev-parse', 'HEAD'), before)
  assert.equal(gh.writes, 0)

  const done = run(h, gh)
  assert.doesNotMatch(done.out, /behind origin\/main/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '3')
  assert.equal(git(h.origin, 'log', '-1', '--format=%s', 'main'), 'chore(alpha): revoke')
  assert.match(readFileSync(join(h.dir, 'catalog', 'beta', 'index.json'), 'utf8'), /"v":2/)
})
