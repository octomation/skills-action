// revoke.mjs of the skill skills-action: on a local hub with a bare origin;
// the hub's check is a stub here (vet is tested in e2e.test.mjs). revoke
// reads and writes no PUB_SKILLS: it prints the command of the owner.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { findHub, parseArgs, realGit, revoke, vetWith, withdrawal } from '../skills/skills-action/scripts/revoke.mjs'
import { withFakeGh } from './fixtures.mjs'

const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim()

function hub() {
  const root = mkdtempSync(join(tmpdir(), 'revoke-'))
  const seed = join(root, 'seed')
  const put = (p, t) => {
    mkdirSync(join(seed, p, '..'), { recursive: true })
    writeFileSync(join(seed, p), t)
  }
  for (const [tool, id, skills] of [['alpha', 11, ['alpha', 'alpha-extra']], ['beta', 22, ['beta']]]) {
    put(`catalog/${tool}/index.json`, JSON.stringify({ schema: 1, type: 'skills', repository_id: id, repository: `acme/${tool}`, skills: skills.map((name) => ({ name })) }))
    put(`plugins/${tool}/.claude-plugin/plugin.json`, '{}\n')
    put(`history/${tool}/v1.0.0.json`, '{}\n')
  }
  put('ownership.yml', 'alpha: {"11": "acme/alpha"}\nbeta: {"22": "acme/beta"}\n')
  put('.claude-plugin/marketplace.json', JSON.stringify({ name: 'acme', plugins: [{ name: 'alpha' }, { name: 'beta' }] }, null, 2) + '\n')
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

const run = (h, extra = {}, deps = {}) => {
  const out = []
  const res = revoke({ names: ['alpha'], reason: 'the project is archived', hub: 'acme/skills', dir: h.dir, ...extra }, { vetHub: () => ({ ok: true }), log: (s) => out.push(s), ...deps })
  return { res, out: out.join('\n') }
}

test('revoke: --dry-run prints the plan and changes nothing; without it, the files go in one commit; again, nothing', () => {
  const h = hub()
  const plan = run(h, { dryRun: true })
  assert.match(plan.out, /hub commit:\n  \| chore\(alpha\): revoke\n  \| \n  \| Reason: the project is archived\n  \| Removed: catalog\/alpha\//)
  assert.match(plan.out, /dry run: nothing written/)
  assert.ok(existsSync(join(h.dir, 'catalog', 'alpha')))

  run(h)
  const head = git(h.origin, 'log', '-1', '--format=%B', 'main')
  assert.equal(head, 'chore(alpha): revoke\n\nReason: the project is archived\nRemoved: catalog/alpha/, plugins/alpha/, history/alpha/, the entry alpha of .claude-plugin/marketplace.json\nRevoked-by: skills-action skill revoke.mjs')
  const files = git(h.origin, 'ls-tree', '-r', '--name-only', 'main').split('\n')
  assert.ok(!files.some((f) => /alpha/.test(f)))
  // The name stays held: a revoke does not free it.
  assert.equal(git(h.origin, 'show', 'main:ownership.yml'), 'alpha: {"11": "acme/alpha"}\nbeta: {"22": "acme/beta"}')
  assert.ok(files.includes('catalog/beta/index.json'))
  assert.deepEqual(JSON.parse(readFileSync(join(h.dir, '.claude-plugin', 'marketplace.json'), 'utf8')).plugins, [{ name: 'beta' }])

  const again = run(h)
  assert.match(again.out, /nothing to push/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke leaves the gate to the owner: it prints the command that withdraws the repository, never runs it, and says what else it stops', () => {
  const h = hub()
  // gamma is another tool of the repository of alpha.
  const card = JSON.parse(readFileSync(join(h.dir, 'catalog', 'alpha', 'index.json'), 'utf8'))
  mkdirSync(join(h.dir, 'catalog', 'gamma'), { recursive: true })
  writeFileSync(join(h.dir, 'catalog', 'gamma', 'index.json'), JSON.stringify({ ...card, skills: [{ name: 'gamma' }] }))
  git(h.dir, 'add', '.')
  git(h.dir, 'commit', '--quiet', '-m', 'gamma')
  git(h.dir, 'push', '--quiet', 'origin', 'HEAD:main')
  // gh is never called: no PATH to it.
  const { res, out } = run(h, {}, {})
  const cmd = withdrawal('acme', 11)
  assert.deepEqual(res.withdrawals, [cmd])
  assert.equal(cmd, `id=11 && cur=$(gh variable get PUB_SKILLS --org acme) && v=$(printf '%s' "$cur" | jq -ce --arg id "$id" 'if type == "object" and all(to_entries[]; (.key | test("^[1-9][0-9]*$")) and (.value | type == "string")) then del(.[$id]) else error("PUB_SKILLS is not in the form {\\"<repository id>\\": \\"owner/repo\\"}") end') && gh api -X PATCH orgs/acme/actions/variables/PUB_SKILLS -f value="$v" >/dev/null && gh variable get PUB_SKILLS --org acme | jq -e --arg id "$id" '.[$id] == null' >/dev/null`)
  assert.match(out, /PUB_SKILLS of acme: revoke neither reads nor changes it\. Whether acme\/alpha stays admitted to publish is a separate decision of the owner\. While it is admitted, alpha returns with its next publish, unless its key is withdrawn or its workflow is disconnected from the hub\. The line of alpha in ownership\.yml stays: revoke does not free a name; removing its line does, a maintainer's commit\. Withdrawing its admission stops every product of that repository in the showcases that read PUB_SKILLS of acme, not only alpha \(in this hub also gamma\)\. If so, an owner of acme runs:\n  id=11 && /)
  // No record left: the command by the name --repository gives, or a note.
  const after = run(h)
  assert.deepEqual(after.res.withdrawals, [])
  assert.match(after.out, /the hub has no record of alpha, so its repository is not known; rerun with --repository <owner>\/<name>/)
  const named = run(h, { repository: 'acme/alpha' })
  assert.deepEqual(named.res.withdrawals, [withdrawal('acme', 'acme/alpha')])
  assert.match(named.res.withdrawals[0], /^id=\$\(gh api repos\/acme\/alpha -q \.id\) && /)
  // One command per repository, whatever number of its tools are revoked.
  const both = hub()
  const two = run(both, { names: ['alpha', 'beta'], dryRun: true })
  assert.deepEqual(two.res.withdrawals, [withdrawal('acme', 11), withdrawal('acme', 22)])
})

test('revoke finishes an interrupted run: the commit made, the push failed', () => {
  const h = hub()
  const failing = (dir) => {
    const g = realGit(dir)
    return (...a) => {
      if (a[0] === 'push') throw new Error('network down')
      return g(...a)
    }
  }
  assert.throws(() => run(h, {}, { gitFor: failing }), /network down/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '1')
  const again = run(h)
  assert.match(again.out, /made, not pushed yet/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke refuses a dirty checkout and a refused check', () => {
  const d = hub()
  writeFileSync(join(d.dir, 'stray'), 'x')
  assert.throws(() => run(d), /uncommitted changes/)

  const v = hub()
  assert.throws(() => run(v, {}, { vetHub: () => ({ ok: false, output: 'bad' }) }), /check refuses the result; nothing changed:\nbad/)
  // The check itself fails (its clone, say): the change is taken back too.
  assert.throws(() => run(v, {}, { vetHub: () => { throw new Error('npx failed') } }), /npx failed/)
  assert.equal(git(v.dir, 'status', '--porcelain'), '')
  assert.ok(existsSync(join(v.dir, 'catalog', 'alpha', 'index.json')))
  assert.throws(() => run(hub(), { reason: '' }), /--reason/)
})

test('revoke refuses a --hub whose origin is another hub, before anything; without --hub it clones the hub', () => {
  const h = hub()
  git(h.dir, 'remote', 'set-url', 'origin', 'https://github.com/other/skills.git')
  assert.throws(() => run(h), /--hub .* is not a clone of acme\/skills: its origin is not github\.com\/acme\/skills/)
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
  const kept = run(h, { noPush: true })
  assert.match(kept.out, /not pushed \(--no-push\)/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '1')
  assert.equal(git(h.dir, 'log', '-1', '--format=%s'), 'chore(alpha): revoke')
  const pushed = run(h)
  assert.match(pushed.out, /made, not pushed yet/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: several names in one commit; --repository goes with one name only', () => {
  const h = hub()
  run(h, { names: ['alpha', 'beta'] })
  assert.equal(git(h.origin, 'log', '-1', '--format=%s', 'main'), 'chore(alpha, beta): revoke')
  assert.deepEqual(git(h.origin, 'ls-tree', '-r', '--name-only', 'main').split('\n').filter((f) => /^(catalog|plugins|history)\//.test(f)), [])
  assert.throws(() => run(hub(), { names: ['alpha', 'beta'], repository: 'acme/alpha' }), /one tool only/)
  assert.throws(() => run(hub(), { repository: 'acme' }), /--repository: acme is not owner\/name/)
  assert.throws(() => run(hub(), { names: [] }), /at least one/)
})

test('revoke: the command line', () => {
  assert.deepEqual(parseArgs(['alpha', 'beta', '--reason', 'gone', '--hub', '/x', '--dry-run', '--no-push', '--hub-repository=acme/skills', '--repository', 'acme/alpha']), {
    hub: 'acme/skills', dryRun: true, noPush: true, names: ['alpha', 'beta'], reason: 'gone', dir: '/x', repository: 'acme/alpha',
  })
  assert.throws(() => parseArgs(['--reason', 'gone']), /usage: revoke\.mjs <name>\.\.\. --reason/)
  assert.throws(() => parseArgs(['alpha']), /usage/)
  // The skill names no showcase of its own: --hub-repository is required.
  assert.throws(() => parseArgs(['alpha', '--reason', 'gone', '--hub', '/x']), /usage: revoke\.mjs <name>\.\.\. --reason/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--yes']), /unknown option --yes/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--tool', 'y']), /unknown option --tool/)
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--hub-path', '/y']), /unknown option --hub-path/)
  // The gate holds no names: there are no extra skills to take off it.
  assert.throws(() => parseArgs(['alpha', '--reason', 'x', '--extra-skills', 'a']), /unknown option --extra-skills/)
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
  writeFileSync(join(other, 'catalog', 'beta', 'index.json'), JSON.stringify({ schema: 1, type: 'skills', repository_id: 22, repository: 'acme/beta', skills: [{ name: 'beta' }], v: 2 }))
  git(other, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'beta')
  git(other, 'push', '--quiet', 'origin', 'HEAD:main')
  const before = git(h.dir, 'rev-parse', 'HEAD')

  // The dry run does not fetch: origin/main is fetched here as a run would.
  git(h.dir, 'fetch', '--quiet', 'origin', 'main')
  const plan = run(h, { dryRun: true })
  assert.match(plan.out, /is 1 commit\(s\) behind origin\/main; the plan reads the checkout as it is/)
  assert.equal(git(h.dir, 'rev-parse', 'HEAD'), before)

  const done = run(h)
  assert.doesNotMatch(done.out, /behind origin\/main/)
  assert.equal(git(h.origin, 'rev-list', '--count', 'main'), '3')
  assert.equal(git(h.origin, 'log', '-1', '--format=%s', 'main'), 'chore(alpha): revoke')
  assert.match(readFileSync(join(h.dir, 'catalog', 'beta', 'index.json'), 'utf8'), /"v":2/)
})

test('the withdrawal command runs: it removes the key from a gate of the form and writes nothing to another form', (t) => {
  const good = withFakeGh(withdrawal('acme', 11), '{"11":"acme/alpha","22":"acme/beta"}')
  if (good === null) return t.skip('no jq or bash on PATH')
  assert.equal(good.status, 0, good.stderr)
  assert.deepEqual(JSON.parse(good.value), { 22: 'acme/beta' })
  const byName = withFakeGh(withdrawal('acme', 'acme/alpha'), '{"11":"acme/alpha"}', { 'acme/alpha': 11 })
  assert.equal(byName.status, 0, byName.stderr)
  assert.deepEqual(JSON.parse(byName.value), {})
  for (const bad of ['{"alpha":11}', '{"11":11}', 'null']) {
    const res = withFakeGh(withdrawal('acme', 11), bad)
    assert.notEqual(res.status, 0, bad)
    assert.equal(res.value, bad, `${bad}: the variable is left as it was`)
  }
  assert.match(withFakeGh(withdrawal('acme', 11), 'null').stderr, /PUB_SKILLS is not in the form/)
})
