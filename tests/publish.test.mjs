import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { ATTENTION, annotation, attentionBlock, kept } from '../scripts/attention.mjs'
import { githubHub } from '../scripts/hub.mjs'
import { admission, publish } from '../scripts/publish.mjs'
import { githubSource } from '../scripts/source.mjs'
import { REVIEW, SKILL } from './fixtures.mjs'

const b64 = (s) => Buffer.from(s).toString('base64')
const buf = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v))
const SHA = 'a'.repeat(40)
const SHA2 = 'b'.repeat(40)
const ID = 101
const OTHER_ID = 202
const PUBLISHER = 'octomation/skills-action@v9.9.9'
// The showcase of the synthetic family of the contract: no name of a real
// one, so that no name written into the action passes the tests.
const HUB = 'example/skills'
const HUGS = { schema: 1, type: 'skills', site: 'https://skills.example.org', marketplace: 'example' }
// The links of the other channels of a release, #…Ref of the contract, as
// the steps link of the other actions write them.
const REFS = {
  install: { type: 'install', showcase: 'example/install', name: 'indexit', tag: 'v0.2.0', since: 'v0.1.0', platforms: ['darwin/arm64', 'linux/amd64'] },
  brew: { type: 'brew', showcase: 'example/homebrew-tap', name: 'indexit', tag: 'v0.2.0', package: 'formula', service: false },
  vanity: { type: 'vanity', showcase: 'example/vanity', name: 'indexit', tag: 'v0.2.0', module: 'go.example.org/indexit', main_packages: ['go.example.org/indexit/cmd/indexit'] },
  changelog: { type: 'changelog', showcase: 'example/changelog', name: 'indexit', tag: 'v0.2.0', notes: 'https://indexit.example.org/changelog/v0.2.0/', slogan: 'Telegram, exported' },
  skills: { type: 'skills', showcase: HUB, name: 'indexit', tag: 'v0.2.0', skills: ['indexit'] },
}
const SRC = 'octopot/indexit'

// png is the head of a PNG of the given size: what core.thumb reads.
function png(width, height) {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}
const THUMB = png(1200, 630)

// skill writes a SKILL.md of indexit (or of another name) with the metadata
// of the channel.
function skill({ name = 'indexit', version = '0.2.0', summary, platforms, range = '>=0.2.0 <0.3.0' } = {}) {
  const meta = [
    `  version: "${version}"`,
    '  tool: indexit',
    `  tool-version-range: "${range}"`,
    ...(summary !== undefined ? [`  summary: ${JSON.stringify(summary)}`] : []),
    ...(platforms !== undefined ? [`  platforms: ${JSON.stringify(platforms)}`] : []),
  ]
  return `---\nname: ${name}\ndescription: Export Telegram data with the indexit CLI.\nmetadata:\n${meta.join('\n')}\n---\n\n# ${name}\n\nSee [the CLI reference](references/cli.md).\n`
}

const MAIN_SKILL = skill({ summary: 'Export Telegram chats from the terminal', platforms: 'macos linux' })

const REPO = {
  id: ID,
  full_name: SRC,
  description: '📦 Export Telegram data',
  homepage: 'https://indexit.octolab.org/',
  topics: ['telegram', 'kind--cli', 'theme--knowledge', 'family--octolab'],
  is_template: false,
  archived: false,
  fork: false,
  license: { spdx_id: 'MIT' },
  private: false,
}

const RELEASE = { name: 'v0.2.0 — Export it all.', published_at: '2026-11-01T10:00:00Z', prerelease: false, draft: false }

const MARKETPLACE = {
  name: 'octolab',
  description: 'Agent skills of OctoLab',
  owner: { name: 'OctoLab', url: 'https://www.octolab.org/' },
  plugins: [{ name: 'zeta', description: 'Zeta', source: './plugins/zeta' }],
}

const ZETA = {
  'plugins/zeta/skills/zeta/SKILL.md': '# zeta\n',
  'plugins/zeta/provenance.json': '{"version":"1.0.0"}\n',
  'catalog/zeta/index.json': '{"schema":2}\n',
}

// The gate admits publishers: repository id → owner/repo, no names.
const GATE = JSON.stringify({ [ID]: SRC, [OTHER_ID]: 'example/zeta' })
// ownership.yml of the showcase: zeta is held, indexit is free.
const OWNERSHIP = 'zeta: {"202": "example/zeta"}\n'

// fakeGitHub models the endpoints publish.mjs reads and writes through
// githubSource and githubHub: a source repository with signed tags, releases
// and files at commits, and a hub whose main branch is a list of snapshots
// (path -> bytes), with variables, tags and verified commits.
function fakeGitHub({
  skillText = MAIN_SKILL,
  signed = true,
  lightweight = false,
  commitSigned = true,
  // PUB_SKILLS is an organization variable shared with the hub (docs/content/publish.md, "The gate");
  // 'repo' serves it as the hub's own variable instead.
  gateScope = 'org',
  // Other organization variables shared with the hub, listed before PUB_SKILLS.
  orgPadding = 0,
  release = RELEASE,
  gate = GATE,
  repo = REPO,
  readme = '# indexit\n\nExport Telegram data from the terminal.\n',
  thumb = THUMB,
  hubFiles = {},
  marketplace = MARKETPLACE,
  // hugs.json of the showcase; null: none
  hugs = HUGS,
  // ownership.yml of the showcase; null: none
  ownership = OWNERSHIP,
} = {}) {
  const sourceFiles = {
    'skills/indexit/SKILL.md': skillText,
    'skills/indexit/references/cli.md': '# CLI\n',
    'main.go': 'package main',
    ...(readme !== null ? { 'README.md': readme } : {}),
    ...(thumb !== null ? { 'docs/public/thumb.png': thumb } : {}),
  }
  const source = {
    // commit sha -> path -> contents (null stands for a submodule, a
    // { link } for a symbolic link)
    commits: { [SHA]: sourceFiles },
    tags: { 'v0.2.0': { sha: SHA, signed, lightweight } },
    releases: { 'v0.2.0': release },
    repo,
  }
  // files is the tree of SHA: tests change the skill there.
  source.files = sourceFiles

  const base = { ...ZETA, ...hubFiles }
  if (hugs) base['hugs.json'] = JSON.stringify(hugs, null, 2) + '\n'
  if (ownership !== null) base['ownership.yml'] = ownership
  if (marketplace) base['.claude-plugin/marketplace.json'] = JSON.stringify(marketplace, null, 2) + '\n'
  const commits = [{ oid: 'c0', files: Object.fromEntries(Object.entries(base).map(([p, v]) => [p, buf(v)])) }]
  const tags = {}
  const variables = { PUB_SKILLS: gate }
  const calls = { graphql: 0, rest: [] }
  let moveOnce = null
  const head = () => commits[commits.length - 1]
  const find = (ref) => (ref === 'main' ? head() : commits.find((c) => c.oid === ref || c.oid === tags[ref]))

  const sourceRest = async (method, path) => {
    let m
    const base = `/repos/${source.repo.full_name}`
    if (path === `/repositories/${source.repo.id}` || path === base) return source.repo
    if ((m = path.match(/^\/repositories\/(\d+)$/))) return null
    if (!path.startsWith(`${base}/`)) return undefined
    const rest = path.slice(base.length)
    if ((m = rest.match(/^\/git\/ref\/tags\/(.+)$/))) {
      const t = source.tags[decodeURIComponent(m[1])]
      if (!t) return null
      return { object: t.lightweight ? { type: 'commit', sha: t.sha } : { type: 'tag', sha: `tagobj-${decodeURIComponent(m[1])}` } }
    }
    if ((m = rest.match(/^\/git\/tags\/tagobj-(.+)$/))) {
      const t = source.tags[m[1]]
      return { object: { type: 'commit', sha: t.sha }, verification: { verified: t.signed, reason: t.signed ? 'valid' : 'unsigned' } }
    }
    if ((m = rest.match(/^\/tags\?per_page=(\d+)&page=(\d+)$/))) return Object.keys(source.tags).map((name) => ({ name })).slice((m[2] - 1) * m[1], m[2] * m[1])
    if ((m = rest.match(/^\/releases\?per_page=(\d+)&page=(\d+)$/))) {
      const all = Object.entries(source.releases).filter(([, r]) => r).map(([tag_name, r]) => ({ ...r, tag_name }))
      return all.slice((m[2] - 1) * m[1], m[2] * m[1])
    }
    if ((m = rest.match(/^\/releases\/tags\/(.+)$/))) return source.releases[decodeURIComponent(m[1])] ?? null
    if ((m = rest.match(/^\/git\/trees\/([a-f0-9]{40})$/))) return source.commits[m[1]] ? { tree: [], truncated: false } : null
    if ((m = rest.match(/^\/git\/trees\/([^?]+)\?recursive=1$/))) {
      const sha = decodeURIComponent(m[1])
      const files = source.commits[sha]
      if (!files) return null
      return {
        truncated: false,
        tree: Object.entries(files).map(([p, v]) =>
          v === null
            ? { path: p, type: 'commit', mode: '160000', sha: p }
            : typeof v === 'object' && !Buffer.isBuffer(v)
              ? { path: p, type: 'blob', mode: '120000', sha: `${sha}:${p}` }
              : { path: p, type: 'blob', mode: '100644', sha: `${sha}:${p}` },
        ),
      }
    }
    if ((m = rest.match(/^\/git\/blobs\/([0-9a-f]{40}):(.+)$/))) return { content: b64(buf(source.commits[m[1]][m[2]])) }
    if ((m = rest.match(/^\/contents\/(.+)\?ref=(.+)$/))) {
      const f = source.commits[decodeURIComponent(m[2])]?.[m[1]]
      return f === undefined || f === null ? null : { type: 'file', content: b64(buf(f)) }
    }
    return undefined
  }

  const hubRest = async (method, path, body) => {
    let m
    if (path === `/repos/${HUB}/git/ref/heads/main`) return { object: { sha: head().oid } }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/actions/organization-variables\\?per_page=(\\d+)&page=(\\d+)$`)))) {
      const all = [
        ...Array.from({ length: orgPadding }, (_, i) => ({ name: `OTHER_${i}`, value: 'x' })),
        ...(gateScope === 'org' ? Object.entries(variables).filter(([, v]) => v !== undefined && v !== null).map(([name, value]) => ({ name, value })) : []),
      ]
      const [per, page] = [Number(m[1]), Number(m[2])]
      return { total_count: all.length, variables: all.slice((page - 1) * per, page * per) }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/actions/variables/(.+)$`)))) {
      if (gateScope !== 'repo') return null
      const v = variables[m[1]]
      return v === undefined || v === null ? null : { name: m[1], value: v }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/git/trees/([^?]+)`)))) {
      const c = find(decodeURIComponent(m[1]))
      return { truncated: false, tree: Object.keys(c.files).map((p) => ({ path: p, type: 'blob', mode: '100644', sha: `${c.oid}:${p}` })) }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/git/blobs/([^:]+):(.+)$`)))) {
      return { content: commits.find((c) => c.oid === m[1]).files[m[2]].toString('base64') }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/commits/([^?]+)$`)))) {
      return { commit: { verification: { verified: commitSigned } } }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/contents/(.+)\\?ref=(.+)$`)))) {
      const c = find(decodeURIComponent(m[2]))
      const f = c?.files[m[1]]
      return f === undefined ? null : { type: 'file', content: f.toString('base64') }
    }
    if ((m = path.match(new RegExp(`^/repos/${HUB}/git/ref/tags/(.+)$`)))) {
      const t = tags[decodeURIComponent(m[1])]
      return t ? { object: { sha: t } } : null
    }
    if (path.startsWith(`/repos/${HUB}/commits?`)) {
      const file = decodeURIComponent(path.match(/path=([^&]+)/)[1])
      const from = commits.findIndex((c) => c.oid === path.match(/sha=([^&]+)/)[1])
      const hit = commits
        .slice(0, from + 1)
        .reverse()
        .find((c, i, all) => {
          const prev = all[i + 1]
          return c.files[file] !== undefined && !(prev?.files[file] && prev.files[file].equals(c.files[file]))
        })
      return hit ? [{ sha: hit.oid }] : []
    }
    if (method === 'POST' && path === `/repos/${HUB}/git/refs`) {
      const name = body.ref.replace('refs/tags/', '')
      if (tags[name]) throw new Error(`POST ${path}: 422 Reference already exists`)
      tags[name] = body.sha
      return {}
    }
    return undefined
  }

  const rest = async (method, path, body) => {
    calls.rest.push(`${method} ${path}`)
    const res = path.startsWith(`/repos/${HUB}/`) ? await hubRest(method, path, body) : await sourceRest(method, path, body)
    if (res === undefined) throw new Error(`unexpected ${method} ${path}`)
    return res
  }

  const graphql = async (_query, { input }) => {
    calls.graphql++
    if (moveOnce) {
      moveOnce()
      moveOnce = null
    }
    assert.equal(input.branch.repositoryNameWithOwner, HUB)
    assert.equal(input.branch.branchName, 'main')
    if (input.expectedHeadOid !== head().oid) {
      const err = new Error('stale')
      err.graphql = [{ message: `Expected branch to point to "${input.expectedHeadOid}" but it did not.` }]
      throw err
    }
    const files = { ...head().files }
    for (const { path } of input.fileChanges.deletions) delete files[path]
    for (const { path, contents } of input.fileChanges.additions) files[path] = Buffer.from(contents, 'base64')
    const oid = `c${commits.length}`
    commits.push({ oid, files, message: input.message })
    return { createCommitOnBranch: { commit: { oid, url: `https://github.com/${HUB}/commit/${oid}`, signature: { isValid: commitSigned } } } }
  }

  const api = { rest, graphql }
  const deps = (repository = ID) => ({
    source: githubSource((...a) => api.rest(...a), repository),
    hub: githubHub({ rest: (...a) => api.rest(...a), graphql: (...a) => api.graphql(...a) }, HUB),
    log: () => {},
    wait: async () => {},
    publisher: PUBLISHER,
  })
  return {
    api,
    deps,
    commits,
    tags,
    calls,
    head,
    variables,
    source,
    text: (path, c = head()) => c.files[path]?.toString('utf8'),
    json: (path, c = head()) => JSON.parse(c.files[path].toString('utf8')),
    paths: (c = head()) => Object.keys(c.files).sort(),
    // message is the commit message as one text, whether it was sent as a
    // string or as GraphQL's CommitMessage { headline, body }.
    message: (c = head()) => (typeof c.message === 'string' ? c.message : `${c.message.headline}\n\n${c.message.body}`),
    // concurrently simulates another tool's publication landing first.
    concurrently: () => {
      moveOnce = () => commits.push({ oid: `x${commits.length}`, files: { ...head().files, 'README.md': buf('x') } })
    },
    // addRelease adds a signed tag with a release at a new commit.
    addRelease: (tag, sha, files, rel = { ...RELEASE, name: `${tag} — Next.` }) => {
      source.commits[sha] = files
      source.tags[tag] = { sha, signed: true, lightweight: false }
      source.releases[tag] = rel
    },
  }
}

const INPUTS = { tool: 'indexit', tag: 'v0.2.0', sha: SHA, callerId: String(ID) }
const run = (gh, inputs = {}, repository) => publish({ ...INPUTS, ...inputs }, gh.deps(repository))

// --- first publication -----------------------------------------------------

test('publishes the skill, the record, the manifests, the thumb and a tag', async () => {
  const gh = fakeGitHub()
  const out = await run(gh, { platforms: 'macos linux', embedded: 'true', mcp: 'false', guide: 'https://indexit.octolab.org/docs/' })
  assert.equal(out.changed, true)
  assert.equal(out.decision, 'publish')
  assert.equal(out['catalog-tag'], 'indexit--v0.2.0')
  assert.equal(out['catalog-commit'], gh.head().oid)
  assert.equal(gh.tags['indexit--v0.2.0'], gh.head().oid)
  assert.ok(gh.calls.rest.includes(`GET /repositories/${ID}`), 'the source is found by the caller id')

  assert.equal(gh.text('plugins/indexit/skills/indexit/SKILL.md'), MAIN_SKILL)
  assert.equal(gh.text('plugins/indexit/skills/indexit/references/cli.md'), '# CLI\n')
  assert.equal(gh.text('plugins/indexit/skills/indexit/main.go'), undefined)
  assert.ok(gh.head().files['catalog/indexit/thumb.png'].equals(THUMB))

  const prov = gh.json('plugins/indexit/provenance.json')
  assert.equal(prov.version, '0.2.0')
  assert.deepEqual(prov.source, { repository: SRC, tag: 'v0.2.0', commit: SHA, path: 'skills/indexit' })
  assert.equal(prov.digest.value, out['payload-digest'])
  assert.equal(prov.publisher, PUBLISHER)
  assert.equal(prov.skills, undefined)

  const plugin = gh.json('plugins/indexit/.claude-plugin/plugin.json')
  assert.equal(plugin.name, 'indexit')
  assert.deepEqual(gh.json('plugins/indexit/.antigravity-plugin/plugin.json'), plugin)
  assert.equal(plugin.version, '0.2.0')
  assert.equal(plugin.description, 'Export Telegram data with the indexit CLI.')
  assert.equal(plugin.homepage, 'https://indexit.octolab.org/')
  assert.equal(plugin.repository, `https://github.com/${SRC}`)
  assert.equal(plugin.license, 'MIT')
  assert.deepEqual(plugin.keywords, ['telegram'])

  const market = gh.json('.claude-plugin/marketplace.json')
  assert.deepEqual(market.plugins.map((p) => p.name), ['zeta', 'indexit'])
  assert.deepEqual(market.plugins[1], { name: 'indexit', description: 'Export Telegram data with the indexit CLI.', source: './plugins/indexit' })

  const record = gh.json('catalog/indexit/index.json')
  assert.deepEqual(JSON.parse(out.record), record)
  assert.equal(record.schema, 1)
  assert.equal(record.type, 'skills')
  assert.equal(record.profile, 'published')
  assert.equal(record.written_by, PUBLISHER)
  assert.deepEqual(record.neighbors, [])
  assert.equal(record.repository_id, ID)
  assert.equal(record.repository, SRC)
  assert.equal(record.tag, 'v0.2.0')
  assert.equal(record.sha, SHA)
  assert.equal(record.published_at, '2026-11-01T10:00:00Z')
  assert.equal(record.slogan, 'Export it all')
  assert.equal(record.links.release, `https://github.com/${SRC}/releases/tag/v0.2.0`)
  assert.equal(record.project.name, 'indexit')
  assert.equal(record.project.url, 'https://indexit.octolab.org/')
  assert.equal(record.project.license, 'MIT')
  assert.equal(record.project.kind, 'cli')
  assert.equal(record.project.emoji, '📦')
  assert.equal(record.thumb, 'thumb.png')
  assert.deepEqual(record.skills, [{ name: 'indexit', summary: 'Export Telegram chats from the terminal', platforms: ['macos', 'linux'] }])
  assert.equal(record.tool_version_range, '>=0.2.0 <0.3.0')
  assert.deepEqual(record.platforms, ['macos', 'linux'])
  assert.deepEqual(record.surface, { embedded: true, binary: 'indexit', mcp: false })
  assert.equal(record.guide, 'https://indexit.octolab.org/docs/')
  // What the card installs, the digest of provenance.json; facts only, no
  // address and no command.
  assert.equal(record.digest, prov.digest.value)
  assert.deepEqual(Object.keys(record), ['schema', 'type', 'profile', 'repository_id', 'repository', 'tag', 'sha', 'published_at', 'slogan', 'links', 'written_by', 'project', 'neighbors', 'thumb', 'skills', 'tool_version_range', 'platforms', 'surface', 'guide', 'digest'])
  // UTF-8 as is, the form of plugin.json and of the catalog's stubs.
  assert.match(gh.text('catalog/indexit/index.json'), /"emoji": "📦"/)

  assert.equal(
    gh.message(),
    `chore(indexit): publish v0.2.0\n\nSource: ${SRC}@${SHA} (v0.2.0)\nDigest: ${out['payload-digest']}\nPublished-by: ${PUBLISHER}`,
  )

  assert.deepEqual(JSON.parse(out['skills-digests']), { indexit: out['payload-digest'] })
  assert.ok(Array.isArray(JSON.parse(out.warnings)))
  assert.equal(gh.calls.graphql, 1)
})

test('the source may be named instead of the caller id', async () => {
  const gh = fakeGitHub()
  const out = await run(gh, {}, SRC)
  assert.equal(out.changed, true)
  assert.ok(!gh.calls.rest.some((c) => c.startsWith('GET /repositories/')))
})

test('a record without a thumb, platforms, surface inputs or guide', async () => {
  const gh = fakeGitHub({ thumb: null, skillText: skill() })
  const out = await run(gh)
  const record = gh.json('catalog/indexit/index.json')
  assert.equal(record.thumb, null)
  assert.equal(gh.head().files['catalog/indexit/thumb.png'], undefined)
  assert.deepEqual(record.skills, [{ name: 'indexit', summary: null, platforms: null }])
  assert.equal(record.platforms, null)
  assert.deepEqual(record.surface, { embedded: false, binary: null, mcp: false })
  assert.equal(record.guide, null)
  const warnings = JSON.parse(out.warnings)
  assert.ok(warnings.some((w) => w.field === 'thumb' && w.class === 'warning' && w.code === 'no-file'))
  assert.ok(warnings.some((w) => w.field === 'skills[0].summary' && w.code === 'no-summary'))
  for (const w of warnings) assert.deepEqual(Object.keys(w).slice(0, 3), ['field', 'class', 'code'])
})

test('an invalid thumb is not copied and is a warning', async () => {
  const gh = fakeGitHub({ thumb: png(640, 480) })
  const out = await run(gh)
  assert.equal(gh.json('catalog/indexit/index.json').thumb, null)
  assert.equal(gh.head().files['catalog/indexit/thumb.png'], undefined)
  assert.ok(JSON.parse(out.warnings).some((w) => w.field === 'thumb' && w.class === 'form-error' && w.code === 'wrong-size'))
})

test('bad inputs and bad skill metadata warn and write null, surface takes its defaults', async () => {
  const gh = fakeGitHub({ skillText: skill({ summary: 'two  spaces', platforms: 'macos beos' }) })
  const logs = []
  const out = await publish({ ...INPUTS, platforms: 'beos', guide: 'http://x', embedded: 'yes', mcp: 'maybe' }, { ...gh.deps(), log: (l) => logs.push(l) })
  assert.equal(out.changed, true)
  const record = gh.json('catalog/indexit/index.json')
  assert.equal(record.platforms, null)
  assert.equal(record.guide, null)
  assert.deepEqual(record.surface, { embedded: false, binary: null, mcp: false })
  assert.deepEqual(record.skills, [{ name: 'indexit', summary: null, platforms: null }])
  const fields = JSON.parse(out.warnings).filter((w) => w.class === 'form-error').map((w) => w.field)
  for (const f of ['platforms', 'guide', 'surface.embedded', 'surface.mcp', 'skills[0].summary', 'skills[0].platforms']) {
    assert.ok(fields.includes(f), `${f} is warned about: ${fields}`)
  }
  assert.ok(logs.some((l) => /^::warning title=skills-action::guide: form-error/.test(l)))
})

test('a bad binary falls back to the tool name', async () => {
  const gh = fakeGitHub()
  const out = await run(gh, { embedded: 'true', binary: 'Not A Name' })
  assert.deepEqual(gh.json('catalog/indexit/index.json').surface, { embedded: true, binary: 'indexit', mcp: false })
  assert.ok(JSON.parse(out.warnings).some((w) => w.field === 'surface.binary'))
})

test('a summary longer than 160 code points is null', async () => {
  const gh = fakeGitHub({ skillText: skill({ summary: 'я'.repeat(161) }) })
  await run(gh)
  assert.equal(gh.json('catalog/indexit/index.json').skills[0].summary, null)
  const ok = fakeGitHub({ skillText: skill({ summary: 'я'.repeat(160) }) })
  await run(ok)
  assert.equal(ok.json('catalog/indexit/index.json').skills[0].summary, 'я'.repeat(160))
})

// --- the hub ---------------------------------------------------------------

test('another tool and the header of the marketplace stay untouched', async () => {
  const marketplace = {
    ...MARKETPLACE,
    metadata: { version: '1' },
    plugins: [
      { name: 'alpha', description: 'Alpha', source: './plugins/alpha', category: 'x' },
      { name: 'indexit', description: 'old', source: './plugins/indexit', extra: true },
      { name: 'zeta', description: 'Zeta', source: './plugins/zeta' },
    ],
  }
  // The entry of indexit belongs to the repository of its card.
  const gh = fakeGitHub({ marketplace, hubFiles: { 'catalog/indexit/index.json': JSON.stringify({ repository_id: ID }) } })
  await run(gh)
  const market = gh.json('.claude-plugin/marketplace.json')
  const { plugins, ...header } = market
  const { plugins: _, ...before } = marketplace
  assert.deepEqual(header, before)
  assert.deepEqual(plugins[0], marketplace.plugins[0])
  assert.deepEqual(plugins[1], { name: 'indexit', description: 'Export Telegram data with the indexit CLI.', source: './plugins/indexit' })
  assert.deepEqual(plugins[2], marketplace.plugins[2])
  for (const [p, v] of Object.entries(ZETA)) assert.equal(gh.text(p), v)
})

test('old skill folders and old catalog files of the tool are deleted', async () => {
  const gh = fakeGitHub({
    hubFiles: {
      'plugins/indexit/skills/legacy/SKILL.md': '# legacy\n',
      'plugins/indexit/skills/indexit/old.md': 'old',
      'catalog/indexit/og.png': 'png',
      'catalog/indexit/icon.svg': '<svg/>',
      'catalog/indexit-pro/index.json': '{}',
      // The old record names its repository.
      'catalog/indexit/index.json': JSON.stringify({ repository_id: ID }),
    },
  })
  await run(gh)
  const paths = gh.paths()
  assert.deepEqual(
    paths.filter((p) => p.startsWith('plugins/indexit/') || p.startsWith('catalog/indexit/')),
    [
      'catalog/indexit/index.json',
      'catalog/indexit/thumb.png',
      'plugins/indexit/.antigravity-plugin/plugin.json',
      'plugins/indexit/.claude-plugin/plugin.json',
      'plugins/indexit/provenance.json',
      'plugins/indexit/skills/indexit/SKILL.md',
      'plugins/indexit/skills/indexit/references/cli.md',
    ],
  )
  assert.ok(paths.includes('catalog/indexit-pro/index.json'), 'a tool whose name starts with the same letters stays')
  for (const p of Object.keys(ZETA)) assert.ok(paths.includes(p))
})

test('refuses a hub without marketplace.json', async () => {
  const gh = fakeGitHub({ marketplace: null })
  await assert.rejects(run(gh), /marketplace\.json: missing in the hub/)
  assert.equal(gh.calls.graphql, 0)
})

// --- replays and recovery --------------------------------------------------

test('republishing a legacy release adds its native manifest only on main and keeps the tagged tree frozen', async () => {
  const gh = fakeGitHub()
  const first = await run(gh)
  const original = gh.head()
  const native = 'plugins/indexit/.antigravity-plugin/plugin.json'
  delete original.files[native]
  const prov = 'plugins/indexit/provenance.json'
  original.files[prov] = buf(gh.text(prov).replace(PUBLISHER, 'octomation/skills-action@v0.6.1'))
  const { files } = original
  const out = await run(gh)
  assert.equal(out.changed, true)
  assert.equal(gh.tags[first['catalog-tag']], original.oid)
  assert.equal(gh.text(native, original), undefined)
  assert.deepEqual(gh.head().files, { ...files, [native]: files['plugins/indexit/.claude-plugin/plugin.json'] })
  assert.equal((await run(gh)).changed, false)
})

test('replay refuses a tampered native release or extra skill before writing', async () => {
  for (const [path, bytes] of [['.antigravity-plugin/plugin.json', 'null'], ['.antigravity-plugin/plugin.json', '{}'], ['skills/unknown/SKILL.md', MAIN_SKILL]]) {
    const gh = fakeGitHub()
    await run(gh)
    gh.commits.push({ oid: 'changed', files: { ...gh.head().files, [`plugins/indexit/${path}`]: buf(bytes) } })
    await assert.rejects(run(gh), /on main with different content/)
    assert.equal(gh.calls.graphql, 1)
  }
})

test('publish refuses an oversized secondary skill before writing a commit or tag', async () => {
  const gh = fakeGitHub()
  gh.source.files['skills/review/SKILL.md'] = skill({ name: 'review' }) + 'é'.repeat(12001)
  await assert.rejects(run(gh, { skills: 'indexit review' }), /skills\/review: SKILL.md: Antigravity loads only 24000/)
  assert.equal(gh.calls.graphql, 0)
  assert.deepEqual(gh.tags, {})
})

test('a second run is a no-op', async () => {
  const gh = fakeGitHub()
  const first = await run(gh)
  const out = await run(gh)
  assert.equal(out.changed, false)
  assert.equal(out.decision, 'unchanged')
  // Nothing committed: catalog-commit is empty.
  assert.equal(out['catalog-commit'], '')
  assert.equal(out['payload-digest'], first['payload-digest'])
  assert.equal(out.record, first.record)
  assert.equal(gh.calls.graphql, 1)
})

test('recovers a missing tag on the publication commit', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const published = gh.head().oid
  delete gh.tags['indexit--v0.2.0']
  gh.commits.push({ oid: 'later', files: { ...gh.head().files, 'README.md': buf('later') } })
  const out = await run(gh)
  assert.equal(out.changed, false)
  assert.equal(out['catalog-commit'], '')
  assert.equal(gh.tags['indexit--v0.2.0'], published)
  assert.equal(gh.calls.graphql, 1)
})

test('recovery tags the publication commit, not a newer release on main', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const published = gh.head().oid
  delete gh.tags['indexit--v0.2.0']
  const rest = gh.api.rest
  let moved = false
  gh.api.rest = async (method, path, body) => {
    if (!moved && path.startsWith(`/repos/${HUB}/commits?`)) {
      moved = true
      const files = { ...gh.head().files }
      files['plugins/indexit/provenance.json'] = buf(files['plugins/indexit/provenance.json'].toString().replace('"0.2.0"', '"0.3.0"'))
      gh.commits.push({ oid: 'newer', files })
    }
    return rest(method, path, body)
  }
  const out = await run(gh)
  assert.equal(out['catalog-commit'], '')
  assert.equal(gh.tags['indexit--v0.2.0'], published)
})

test('recovery refuses a publication on main with different content', async () => {
  const gh = fakeGitHub()
  await run(gh)
  delete gh.tags['indexit--v0.2.0']
  gh.source.files['skills/indexit/references/cli.md'] = '# changed\n'
  await assert.rejects(run(gh), /on main with different content/)
  assert.deepEqual(gh.tags, {})
})

test('retries when main moves under it', async () => {
  const gh = fakeGitHub()
  gh.concurrently()
  const out = await run(gh)
  assert.equal(out.changed, true)
  assert.equal(gh.calls.graphql, 2)
  assert.equal(gh.text('README.md'), 'x')
  assert.equal(gh.tags['indexit--v0.2.0'], gh.head().oid)
})

test('gives up after five moves of main', async () => {
  const gh = fakeGitHub()
  const graphql = gh.api.graphql
  gh.api.graphql = async (...args) => {
    gh.concurrently()
    return graphql(...args)
  }
  await assert.rejects(run(gh), /main moved/)
  assert.equal(gh.calls.graphql, 5)
  assert.deepEqual(gh.tags, {})
})

test('refuses a changed payload for a published version', async () => {
  const gh = fakeGitHub()
  await run(gh)
  gh.source.files['skills/indexit/references/cli.md'] = '# changed\n'
  await assert.rejects(run(gh), /frozen/)
})

test('refuses a tagged publication whose files were changed in the hub', async () => {
  const gh = fakeGitHub()
  await run(gh)
  gh.head().files['plugins/indexit/skills/indexit/references/cli.md'] = Buffer.from('# tampered\n')
  await assert.rejects(run(gh), /the files of indexit at indexit--v0\.2\.0 hash to sha256:[0-9a-f]+, not sha256:/)
})

test('an older tag writes its history file only: the record, the artifact and the hub tags stay', async () => {
  const gh = fakeGitHub()
  await run(gh)
  // main moves on to 0.3.0 in a new commit; the tag of v0.2.0 keeps its own.
  const head = gh.head()
  const files = { ...head.files, 'plugins/indexit/provenance.json': buf(JSON.stringify({ version: '0.3.0' })) }
  delete files['history/indexit/v0.2.0.json']
  gh.commits.push({ ...head, oid: 'newer', files })
  const record = gh.json('catalog/indexit/index.json')
  const tags = { ...gh.tags }
  const out = await run(gh)
  assert.equal(out.changed, true)
  assert.equal(out.decision, 'history')
  assert.equal(out['catalog-commit'], gh.head().oid)
  assert.deepEqual(gh.json('catalog/indexit/index.json'), record)
  assert.equal(gh.json('history/indexit/v0.2.0.json').tag, 'v0.2.0')
  assert.equal(gh.json('history/indexit/v0.2.0.json').profile, 'published')
  assert.deepEqual(gh.tags, tags)
  // Again: nothing to change, still a history decision.
  const again = await run(gh)
  assert.deepEqual([again.changed, again.decision, again['catalog-commit']], [false, 'history', ''])
  // Without the hub tag of that version the hub holds no artifact of it: refused.
  delete gh.tags['indexit--v0.2.0']
  delete gh.head().files['history/indexit/v0.2.0.json']
  await assert.rejects(run(gh), /has no indexit--v0\.2\.0: the hub holds no artifact of that version/)
})

test('a renamed repository publishes its current version again: same id, same commit, and auto-relabels ownership.yml', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const before = gh.commits.length
  const renamed = fakeGitHub({ repo: { ...REPO, full_name: 'octopot/indexit-cli' } })
  renamed.commits.splice(0, renamed.commits.length, ...gh.commits)
  Object.assign(renamed.tags, gh.tags)
  const said = []
  const out = await publish({ ...INPUTS }, { ...renamed.deps(), log: (l) => said.push(l) })
  assert.equal(out.changed, true)
  assert.equal(out.decision, 'publish')
  assert.equal(renamed.json('catalog/indexit/index.json').repository, 'octopot/indexit-cli')
  assert.equal(renamed.text('ownership.yml'), 'indexit: {"101": "octopot/indexit-cli"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(said.includes('::notice::ownership.yml: the line of indexit names octopot/indexit; this publication writes octopot/indexit-cli, the owner/repo of repository 101 now'), said.join('\n'))
  assert.ok(renamed.commits.length > before)
  // A subsequent unchanged replay writes no commit.
  const again = await publish({ ...INPUTS }, { ...renamed.deps(), log: () => {} })
  assert.deepEqual([again.decision, again.changed, again['catalog-commit']], ['unchanged', false, ''])
  assert.equal(renamed.commits.length, before + 1)
})

test('replay auto-relabels stale ownership.yml even when record is unchanged, and on history replay too', async () => {
  const gh = fakeGitHub()
  await run(gh)
  // Only ownership.yml has a stale owner/repo label for the same repository id.
  const head = gh.head()
  gh.commits.push({ ...head, oid: 'stale-label', files: { ...head.files, 'ownership.yml': buf('indexit: {"101": "octopot/stale-name"}\nzeta: {"202": "example/zeta"}\n') } })
  const said = []
  const out = await publish({ ...INPUTS }, { ...gh.deps(), log: (l) => said.push(l) })
  assert.equal(out.decision, 'publish')
  assert.equal(out.changed, true)
  assert.equal(gh.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(said.includes('::notice::ownership.yml: the line of indexit names octopot/stale-name; this publication writes octopot/indexit, the owner/repo of repository 101 now'))
  // Unchanged replay writes no commit.
  const count = gh.commits.length
  const noop = await run(gh)
  assert.deepEqual([noop.decision, noop.changed, noop['catalog-commit']], ['unchanged', false, ''])
  assert.equal(gh.commits.length, count)
  // History replay (older tag) also auto-relabels stale ownership.yml in the same commit.
  const cur = gh.head()
  gh.commits.push({
    ...cur,
    oid: 'newer-stale',
    files: {
      ...cur.files,
      'plugins/indexit/provenance.json': buf(JSON.stringify({ version: '0.3.0' })),
      'ownership.yml': buf('indexit: {"101": "octopot/stale-history"}\nzeta: {"202": "example/zeta"}\n'),
    },
  })
  const hSaid = []
  const hOut = await publish({ ...INPUTS }, { ...gh.deps(), log: (l) => hSaid.push(l) })
  assert.equal(hOut.decision, 'history')
  assert.equal(hOut.changed, true)
  assert.equal(gh.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(hSaid.includes('::notice::ownership.yml: the line of indexit names octopot/stale-history; this publication writes octopot/indexit, the owner/repo of repository 101 now'))
})

test('refuses a malformed version on main', async () => {
  const gh = fakeGitHub()
  await run(gh)
  gh.head().files['plugins/indexit/provenance.json'] = buf(JSON.stringify({ version: 'latest' }))
  delete gh.tags['indexit--v0.2.0']
  await assert.rejects(run(gh), /invalid version/)
})

test('a concurrent run of the same release ends as a no-op', async () => {
  const gh = fakeGitHub()
  const other = fakeGitHub()
  await run(other)
  // The other run commits and tags while this one is committing.
  gh.api.graphql = async () => {
    gh.commits.push({ ...other.head(), oid: 'theirs' })
    gh.tags['indexit--v0.2.0'] = 'theirs'
    gh.api.graphql = async () => {
      throw new Error('must not commit twice')
    }
    const err = new Error('stale')
    err.graphql = [{ message: 'Expected branch to point to "c0" but it did not.' }]
    throw err
  }
  const out = await run(gh)
  assert.equal(out.changed, false)
  assert.equal(out['catalog-commit'], '')
  assert.equal(gh.tags['indexit--v0.2.0'], 'theirs')
})

test('accepts a tag another run created for the same publication', async () => {
  const gh = fakeGitHub()
  const graphql = gh.api.graphql
  gh.api.graphql = async (...args) => {
    const data = await graphql(...args)
    gh.tags['indexit--v0.2.0'] = data.createCommitOnBranch.commit.oid
    return data
  }
  const out = await run(gh)
  assert.equal(out.changed, true)
  assert.equal(out['catalog-commit'], gh.head().oid)
})

test('accepts a concurrent tag on another commit with the same publication', async () => {
  const gh = fakeGitHub()
  const graphql = gh.api.graphql
  gh.api.graphql = async (...args) => {
    const data = await graphql(...args)
    // Another run's commit with the same files, tagged first.
    gh.commits.push({ ...gh.head(), oid: 'theirs' })
    gh.tags['indexit--v0.2.0'] = 'theirs'
    return data
  }
  const out = await run(gh)
  assert.equal(out['catalog-commit'], 'theirs')
})

test('refuses a concurrent tag with different content', async () => {
  const gh = fakeGitHub()
  const graphql = gh.api.graphql
  gh.api.graphql = async (...args) => {
    const data = await graphql(...args)
    const files = { ...gh.head().files }
    files['plugins/indexit/provenance.json'] = buf(files['plugins/indexit/provenance.json'].toString().replace(SHA, SHA2))
    gh.commits.push({ oid: 'theirs', files })
    gh.tags['indexit--v0.2.0'] = 'theirs'
    return data
  }
  await assert.rejects(run(gh), /created concurrently with different content/)
})

test('does not tag an unverified commit', async () => {
  const gh = fakeGitHub({ commitSigned: false })
  await assert.rejects(run(gh), /not a verified commit/)
  assert.deepEqual(gh.tags, {})
})

// --- identity and the gate -------------------------------------------------

test('refuses when the hub has no PUB_SKILLS, with the commands to share or create it', async () => {
  const gh = fakeGitHub({ gate: null })
  await assert.rejects(run(gh), (err) => {
    assert.match(err.message, /^PUB_SKILLS: the hub has no such variable; an owner of the organization of example\/skills shares it with the showcase: gh api -X PUT orgs\/example\/actions\/variables\/PUB_SKILLS\/repositories\/\$\(gh api repos\/example\/skills -q \.id\); or, when the organization has none, creates it with the admission of octopot\/indexit: id=/)
    assert.match(err.message, /then rerun the failed job$/)
    return true
  })
  assert.equal(gh.calls.graphql, 0)
})

test('refuses a PUB_SKILLS that is not a JSON object of ids, with fixed messages', async () => {
  const FORM = 'the gate is {"<repository id>": "owner/repo"}'
  for (const [gate, want] of [
    ['indexit=101', 'PUB_SKILLS: not JSON'],
    ['[101]', 'PUB_SKILLS: not a JSON object'],
    ['null', 'PUB_SKILLS: not a JSON object'],
    // The form before: names to integer ids. The message names no key.
    [JSON.stringify({ indexit: ID, zeta: OTHER_ID }), `PUB_SKILLS: a key is not a repository id; ${FORM}`],
    [JSON.stringify({ [ID]: ID }), `PUB_SKILLS: a value is not an owner/repo string; ${FORM}`],
    [JSON.stringify({ '0101': SRC }), `PUB_SKILLS: a key is not a repository id; ${FORM}`],
    [JSON.stringify({ '99999999999999999999': SRC }), `PUB_SKILLS: a key is not a repository id; ${FORM}`],
    [JSON.stringify({ [ID]: 'octopot' }), `PUB_SKILLS: a value is not an owner/repo string; ${FORM}`],
    [JSON.stringify({ [ID]: 'octopot/indexit; rm -rf /' }), `PUB_SKILLS: a value is not an owner/repo string; ${FORM}`],
  ]) {
    const gh = fakeGitHub({ gate })
    await assert.rejects(run(gh), (err) => err.message === want, gate)
    assert.equal(gh.calls.graphql, 0)
  }
})

test('refuses a repository the gate does not admit, with the command of the admission and no leaked gate entries', async () => {
  const gh = fakeGitHub({ gate: JSON.stringify({ [OTHER_ID]: 'secret-org/secret-repo', 987654321: 'private-org/hidden' }) })
  await assert.rejects(run(gh), (err) => {
    assert.match(err.message, /^PUB_SKILLS: octopot\/indexit \(101\) is not admitted to publish; an owner of the organization of example\/skills runs: id=\$\(gh api repos\/octopot\/indexit -q \.id\) && if cur=\$\(gh variable get PUB_SKILLS --org example 2>\/dev\/null\); then /)
    // The pair of the id and owner/repo, written with PATCH (the sharing stays), or created for the hub alone.
    assert.match(err.message, /jq -ce --arg id "\$id" --arg r octopot\/indexit 'if type == "object" and all\(to_entries\[\]; .*\) then \. \+ \{\(\$id\): \$r\} else error\("PUB_SKILLS is not in the form .*"\) end'\) && gh api -X PATCH orgs\/example\/actions\/variables\/PUB_SKILLS -f value="\$v" >\/dev\/null; /)
    assert.match(err.message, /else gh api orgs\/example\/actions\/variables\/PUB_SKILLS 2>&1 >\/dev\/null \| grep -q 'HTTP 404' && v=\$\(jq -nc --arg id "\$id" --arg r octopot\/indexit '\{\(\$id\): \$r\}'\) && gh variable set PUB_SKILLS --org example --visibility selected --repos skills --body "\$v"; fi && /)
    assert.match(err.message, /gh variable get PUB_SKILLS --org example \| jq -e --arg id "\$id" '\.\[\$id\] != null' >\/dev\/null; then rerun the failed job$/)
    assert.doesNotMatch(err.message, /taken|another repository|indexit"\]|secret-org|secret-repo|private-org|hidden|987654321|202/)
    return true
  })
  assert.equal(gh.calls.graphql, 0)
})

test('admits the repository by its id alone: the value is for people, a mismatch is a warning of the gate', async () => {
  const gh = fakeGitHub({ gate: JSON.stringify({ [ID]: 'octopot/old-name' }) })
  const log = []
  const out = await publish({ ...INPUTS }, { ...gh.deps(), log: (s) => log.push(s) })
  assert.equal(out.changed, true)
  assert.ok(!log.some((l) => l.startsWith('::notice::PUB_SKILLS')), 'not a notice')
  const notice = log.filter((l) => l.startsWith('::warning title=PUB_SKILLS::PUB_SKILLS:'))
  assert.equal(notice.length, 1, log.join('\n'))
  assert.match(notice[0], /the value of the key of octopot\/indexit is not its owner\/repo \(renamed or moved\?\); the id admits it and the value decides nothing; an owner may update it: id=/)
  // No value of the gate reaches the log.
  assert.ok(!log.some((l) => l.includes('old-name')), log.join('\n'))
  // The same owner/repo in another case is the same repository: no notice.
  const quiet = []
  await publish({ ...INPUTS }, { ...fakeGitHub({ gate: JSON.stringify({ [ID]: 'OctoPot/IndexIt' }) }).deps(), log: (s) => quiet.push(s) })
  assert.ok(!quiet.some((l) => /^::(notice|warning)[^:]*::PUB_SKILLS/.test(l)), quiet.join('\n'))
})

test('under the action a warning is kept for Needs attention with its topic and command; a notice is not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skills-attention-'))
  const file = join(dir, 'attention.jsonl')
  const saved = process.env[ATTENTION]
  process.env[ATTENTION] = file
  try {
    const log = []
    await publish({ ...INPUTS }, { ...fakeGitHub({ gate: JSON.stringify({ [ID]: 'octopot/old-name' }) }).deps(), log: (s) => log.push(s) })
    const [w, ...rest] = kept(file)
    assert.deepEqual(rest, [], 'one warning: the gate')
    assert.equal(w.title, 'PUB_SKILLS')
    assert.equal(w.command, admission(HUB, SRC))
    assert.ok(log.includes(annotation('warning', w.message, 'PUB_SKILLS')), 'the same warning is the annotation')
    const block = attentionBlock([w])
    assert.ok(block.startsWith('### Needs attention\n\n- **PUB_SKILLS**: PUB_SKILLS: the value of the key of octopot/indexit is not its owner/repo'), block)
    assert.ok(block.endsWith(`an owner may update it: \`${w.command}\`\n\n`), block)
    // a skipped pre-release only informs: a notice, nothing kept
    rmSync(file, { force: true })
    const skipped = []
    await publish({ ...INPUTS, tag: 'v0.2.0-rc.1' }, { ...fakeGitHub().deps(), log: (s) => skipped.push(s) })
    assert.ok(skipped.some((l) => l.startsWith('::notice::skip:')))
    assert.deepEqual(kept(file), [])
  } finally {
    if (saved === undefined) delete process.env[ATTENTION]
    else process.env[ATTENTION] = saved
    rmSync(dir, { recursive: true, force: true })
  }
})

test('annotations escape their data and the title; the block keeps a command whole', () => {
  assert.equal(annotation('warning', 'a%b\r\nc: d, e', 'PUB:X,Y%'), '::warning title=PUB%3AX%2CY%25::a%25b%0D%0Ac: d, e')
  assert.equal(annotation('notice', 'nothing to do'), '::notice::nothing to do')
  assert.equal(
    attentionBlock([{ title: 'skills-action', message: 'run <it> *now*: echo `x`', command: 'echo `x`' }, { title: 'T', message: 'set the input', command: 'gh x' }]),
    '### Needs attention\n\n- **skills-action**: run \\<it\\> \\*now\\*: `` echo `x` ``\n- **T**: set the input `gh x`\n\n',
  )
  assert.equal(attentionBlock([]), '')
})

test('an extra skill needs no entry in the gate: the repository is admitted once', async () => {
  const gh = fakeGitHub({ gate: JSON.stringify({ [ID]: SRC }) })
  gh.source.files['skills/review/SKILL.md'] = REVIEW
  const out = await run(gh, { skills: 'indexit review' })
  assert.equal(out.changed, true)
  assert.deepEqual(Object.keys(JSON.parse(out['skills-digests'])), ['indexit', 'review'])
})

// --- ownership.yml --------------------------------------------------------

test('the first publication claims the name in ownership.yml, in the same commit as the record', async () => {
  const gh = fakeGitHub()
  const said = []
  const out = await publish({ ...INPUTS }, { ...gh.deps(), log: (l) => said.push(l) })
  assert.equal(out.changed, true)
  assert.equal(gh.commits.length, 2)
  assert.equal(gh.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(said.includes('::notice::ownership.yml: indexit is claimed for octopot/indexit (repository 101) by this publication'), said.join('\n'))
  // Its line, its id: a publication again changes nothing of the file.
  assert.equal((await run(gh)).changed, false)
  // A dry run says what it would claim and writes nothing.
  const dry = fakeGitHub()
  const told = []
  await publish({ ...INPUTS, dryRun: true }, { ...dry.deps(), log: (l) => told.push(l) })
  assert.equal(dry.calls.graphql, 0)
  assert.ok(told.includes('  write ownership.yml'), told.join('\n'))
  assert.ok(told.includes('::notice::dry run: ownership.yml: indexit is claimed for octopot/indexit (repository 101) by this publication'))
})

test('a name reserved for the repository publishes; its label is written again when the repository was renamed', async () => {
  const reserved = fakeGitHub({ ownership: 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n' })
  assert.equal((await run(reserved)).changed, true)
  assert.equal(reserved.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(!reserved.paths(reserved.commits[0]).includes('catalog/indexit/index.json'))
  // The label is for people: the id decides, the label follows the repository.
  const renamed = fakeGitHub({ ownership: 'indexit: {"101": "octopot/old-name"}\nzeta: {"202": "example/zeta"}\n' })
  const said = []
  await publish({ ...INPUTS }, { ...renamed.deps(), log: (l) => said.push(l) })
  assert.equal(renamed.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  assert.ok(said.includes('::notice::ownership.yml: the line of indexit names octopot/old-name; this publication writes octopot/indexit, the owner/repo of repository 101 now'), said.join('\n'))
  assert.ok(!said.some((l) => l.startsWith('::warning') && l.includes('ownership.yml')))
})

test('refuses a name ownership.yml gives to another repository, whatever the gate admits', async () => {
  const gh = fakeGitHub({ ownership: 'indexit: {"202": "example/zeta"}\nzeta: {"202": "example/zeta"}\n' })
  await assert.rejects(run(gh), (err) => err.message === 'indexit is held by example/zeta (repository 202) in ownership.yml; choose another name, or a maintainer moves the line')
  assert.equal(gh.calls.graphql, 0)
  // A publication of another repository after the first one: the claim holds.
  const card = fakeGitHub()
  await run(card)
  const taken = fakeGitHub({ repo: { ...REPO, id: OTHER_ID, full_name: 'example/indexit' }, gate: JSON.stringify({ [ID]: SRC, [OTHER_ID]: 'example/indexit' }) })
  taken.commits.splice(0, taken.commits.length, ...card.commits)
  Object.assign(taken.tags, card.tags)
  const before = taken.commits.length
  await assert.rejects(run(taken, { callerId: String(OTHER_ID) }, OTHER_ID), /^Error: indexit is held by octopot\/indexit \(repository 101\) in ownership\.yml; choose another name, or a maintainer moves the line$/)
  assert.equal(taken.commits.length, before)
})

test('ownership.yml fails closed: missing or malformed, the publication is refused', async () => {
  for (const [ownership, message] of [
    [null, 'ownership.yml is missing; every showcase holds its names in it'],
    ['zeta: {"202": "example/zeta"}', 'ownership.yml:1: expected <name>: {"<repository id>": "owner/repo"}'],
    ['zeta: {"202": "example/zeta"}\nindexit: {"101": "octopot/indexit"}\n', 'ownership.yml:2: indexit is out of order; lines are sorted by name'],
  ]) {
    const gh = fakeGitHub({ ownership })
    await assert.rejects(run(gh), (err) => err.message === message, message)
    assert.equal(gh.calls.graphql, 0)
  }
})

test('a name without a line is not claimed over records of another repository or records that name none', async () => {
  // Records of another repository and no line: the showcase is inconsistent.
  for (const [hubFiles, path] of [
    [{ 'catalog/indexit/index.json': JSON.stringify({ repository_id: OTHER_ID }) }, 'catalog/indexit/index.json'],
    [{ 'history/indexit/v0.1.0.json': JSON.stringify({ repository_id: OTHER_ID, tag: 'v0.1.0' }) }, 'history/indexit/v0.1.0.json'],
  ]) {
    const gh = fakeGitHub({ hubFiles })
    await assert.rejects(run(gh), (err) => err.message === `${path}: repository 202 holds records of indexit, and ownership.yml has no line of indexit; the showcase is inconsistent: a maintainer adds the line of indexit or removes the records, then publish again`, path)
    assert.equal(gh.calls.graphql, 0)
  }
  // A record that names no repository: not read as free.
  for (const [hubFiles, path] of [
    [{ 'catalog/indexit/index.json': '{', 'history/indexit/v0.1.0.json': JSON.stringify({ repository_id: ID }) }, 'catalog/indexit/index.json'],
    [{ 'catalog/indexit/index.json': JSON.stringify({ schema: 1, repository: SRC }) }, 'catalog/indexit/index.json'],
    [{ 'history/indexit/v0.1.0.json': JSON.stringify({ tag: 'v0.1.0' }) }, 'history/indexit/v0.1.0.json'],
    [{ 'history/indexit/notes.txt': 'x' }, 'history/indexit/notes.txt'],
  ]) {
    const gh = fakeGitHub({ hubFiles })
    await assert.rejects(run(gh), (err) => err.message === `${path}: no repository id can be read from it; the records of indexit are not readable: a maintainer repairs or removes them, then publish again`, path)
    assert.equal(gh.calls.graphql, 0)
  }
  // Something of the name and no record of its repository.
  const PROV = 'plugins/indexit/provenance.json'
  for (const [opts, where] of [
    [{ hubFiles: { [PROV]: JSON.stringify({ schema: 1, tool: 'indexit', version: '0.1.0', source: { repository: SRC, tag: 'v0.1.0', commit: SHA2, path: 'skills/indexit' } }) } }, PROV],
    [{ hubFiles: { 'catalog/indexit/og.png': 'png' } }, 'catalog/indexit/og.png'],
    [{ marketplace: { ...MARKETPLACE, plugins: [...MARKETPLACE.plugins, { name: 'indexit', description: 'x', source: './plugins/indexit' }] } }, 'an entry indexit of .claude-plugin/marketplace.json'],
    [{ marketplace: null, hubFiles: { '.claude-plugin/marketplace.json': '{' } }, 'an unreadable .claude-plugin/marketplace.json'],
  ]) {
    const gh = fakeGitHub(opts)
    await assert.rejects(run(gh), (err) => err.message === `indexit has records but no line in ownership.yml (${where}), and no record of indexit gives its repository id; the showcase is inconsistent: a maintainer adds the line of indexit or removes the records, then publish again`, where)
    assert.equal(gh.calls.graphql, 0)
  }
  // Records of this repository and no line: the line is added.
  const own = fakeGitHub({ hubFiles: { 'history/indexit/v0.1.0.json': JSON.stringify({ repository_id: ID, tag: 'v0.1.0' }) } })
  assert.equal((await run(own)).changed, true)
  assert.equal(own.text('ownership.yml'), 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
  // A record of another repository under this repository's line: never overwritten.
  const mixed = fakeGitHub({ ownership: 'indexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n', hubFiles: { 'catalog/indexit/index.json': JSON.stringify({ repository_id: OTHER_ID }) } })
  await assert.rejects(run(mixed), (err) => err.message === 'catalog/indexit/index.json: repository 202 does not hold indexit; ownership.yml gives it to octopot/indexit (101); the showcase is inconsistent: a maintainer fixes the record or the line, then publish again')
  assert.equal(mixed.calls.graphql, 0)
})

test('ownership.yml is read again on the main each attempt writes on: a claim that lands first refuses', async () => {
  const gh = fakeGitHub()
  const graphql = gh.api.graphql
  let once = true
  gh.api.graphql = async (...args) => {
    if (once) {
      once = false
      gh.commits.push({ oid: 'theirs', files: { ...gh.head().files, 'ownership.yml': buf('indexit: {"202": "example/zeta"}\nzeta: {"202": "example/zeta"}\n') } })
    }
    return graphql(...args)
  }
  await assert.rejects(run(gh), /^Error: indexit is held by example\/zeta \(repository 202\) in ownership\.yml/)
  assert.equal(gh.head().oid, 'theirs')
  assert.deepEqual(gh.tags, {})
  // A claim of another name that lands first is kept: the line is added to the file at the new head.
  const other = fakeGitHub()
  const g2 = other.api.graphql
  let first = true
  other.api.graphql = async (...args) => {
    if (first) {
      first = false
      other.commits.push({ oid: 'theirs', files: { ...other.head().files, 'ownership.yml': buf('alpha: {"303": "example/alpha"}\nzeta: {"202": "example/zeta"}\n') } })
    }
    return g2(...args)
  }
  assert.equal((await run(other)).changed, true)
  assert.equal(other.text('ownership.yml'), 'alpha: {"303": "example/alpha"}\nindexit: {"101": "octopot/indexit"}\nzeta: {"202": "example/zeta"}\n')
})

test('refuses a caller other than the source repository', async () => {
  const gh = fakeGitHub()
  await assert.rejects(run(gh, { callerId: '999' }, SRC), /runs in repository 999, but the source is octopot\/indexit \(101\)/)
})

test('refuses a private source repository', async () => {
  const gh = fakeGitHub({ repo: { ...REPO, private: true } })
  await assert.rejects(run(gh), /private/)
})

// --- the tag and the release -----------------------------------------------

test('refuses unverified and lightweight tags', async () => {
  await assert.rejects(run(fakeGitHub({ signed: false })), /not verified/)
  await assert.rejects(run(fakeGitHub({ lightweight: true })), /lightweight tag/)
})

test('refuses a missing tag and a tag at another commit', async () => {
  await assert.rejects(run(fakeGitHub(), { tag: 'v0.2.9' }), /tag v0\.2\.9 not found/)
  await assert.rejects(run(fakeGitHub(), { sha: SHA2 }), /the workflow released/)
})

test('skips a pre-release and a draft, green and with a notice; refuses a version mismatch', async () => {
  for (const [gh, inputs, why] of [
    [fakeGitHub({ release: { ...RELEASE, prerelease: true } }), {}, /marked a pre-release/],
    [fakeGitHub({ release: { ...RELEASE, draft: true } }), {}, /is a draft/],
    [fakeGitHub(), { tag: 'v0.2.0-rc.1' }, /is a pre-release/],
  ]) {
    const log = []
    const out = await publish({ ...INPUTS, ...inputs }, { ...gh.deps(), log: (s) => log.push(s) })
    assert.deepEqual([out.decision, out.changed, out['catalog-commit']], ['skip', false, ''])
    assert.equal(out.skipped, undefined)
    assert.ok(log.some((l) => l.startsWith('::notice::skip:') && why.test(l)), log.join('\n'))
    assert.equal(gh.commits.length, 1)
    assert.deepEqual(gh.tags, {})
  }
  await assert.rejects(run(fakeGitHub(), { tag: 'release-1' }), /vX\.Y\.Z/)
  const other = skill({ version: '0.2.1', range: '>=0.2.1 <0.3.0' })
  await assert.rejects(run(fakeGitHub({ skillText: other })), /does not match v0\.2\.0/)
})

test('refuses a tag without a release', async () => {
  const gh = fakeGitHub({ release: null })
  await assert.rejects(run(gh), /no GitHub release for v0\.2\.0/)
})

test('refuses a showcase without hugs.json, of another type or of no contract number, before it reads the source', async () => {
  const cases = [
    [null, /example\/skills has no hugs\.json at its root, so it takes no records of contract 1/],
    [{ ...HUGS, type: 'brew' }, /hugs\.json of example\/skills: a showcase of type "brew"; skills-action writes to a showcase of type skills/],
    [{ ...HUGS, schema: 0 }, /hugs\.json of example\/skills: schema 0 is not the number of a contract/],
    ['not json', /hugs\.json of example\/skills: not JSON/],
  ]
  for (const [hugs, want] of cases) {
    const gh = fakeGitHub({ hugs: hugs === 'not json' ? null : hugs, hubFiles: hugs === 'not json' ? { 'hugs.json': '{' } : {} })
    await assert.rejects(publish({ ...INPUTS, catalog: HUB }, gh.deps()), want)
    // Only hugs.json was read: nothing of the source, nothing written.
    assert.deepEqual(gh.calls.rest, [`GET /repos/${HUB}/contents/hugs.json?ref=main`])
    assert.equal(gh.calls.graphql, 0)
  }
  // A showcase that accepts a newer contract takes this one too.
  const newer = fakeGitHub({ hugs: { ...HUGS, schema: 2 } })
  assert.equal((await run(newer)).changed, true)
})

test('refuses a showcase whose contract is older than the action\'s', async () => {
  const { showcaseProblem } = await import('../scripts/contract.mjs')
  // Contract 1 is the first, so the gate is shown for an action of contract
  // 2 against a showcase that accepts 1.
  assert.match(showcaseProblem(Buffer.from(JSON.stringify(HUGS)), HUB, 2), /hugs\.json of example\/skills: the showcase accepts contract 1, and this action writes contract 2; the showcase moves to a version of Hugs that accepts it first/)
  assert.equal(showcaseProblem(Buffer.from(JSON.stringify(HUGS)), HUB), null)
  assert.match(showcaseProblem(Buffer.from(JSON.stringify({ ...HUGS, schema: 0.5 })), HUB), /schema 0\.5 is not the number of a contract/)
})

test('refuses missing tool or tag', async () => {
  await assert.rejects(publish({ tag: 'v0.2.0' }, fakeGitHub().deps()), /required/)
})

// --- the skill -------------------------------------------------------------

test('refuses submodules, symbolic links and dotfiles in the skill', async () => {
  const cases = [
    ['skills/indexit/vendor', null, /submodules/],
    ['skills/indexit/link.md', { link: true }, /symbolic links/],
    ['skills/indexit/.env', 'SECRET=1', /dotfiles/],
    ['skills/indexit/.hidden/a.md', 'x', /dotfiles/],
  ]
  for (const [path, value, error] of cases) {
    const gh = fakeGitHub()
    gh.source.files[path] = value
    await assert.rejects(run(gh), error)
    assert.equal(gh.calls.graphql, 0)
  }
})

test('refuses a skill that breaks the contract', async () => {
  const gh = fakeGitHub({ skillText: MAIN_SKILL.replace('tool: indexit', 'tool: zeta') })
  await assert.rejects(run(gh), /metadata\.tool: must be indexit/)
})

// --- extra skills ----------------------------------------------------------

const REVIEW_SKILL = REVIEW.replace('  tool: indexit\n', '  tool: indexit\n  summary: Review exports\n  platforms: linux\n')

const withReview = (gh, text = REVIEW_SKILL) => {
  gh.source.files['skills/review/SKILL.md'] = text
  gh.source.files['skills/stray/SKILL.md'] = 'not admitted'
  return gh
}

test('publishes extra skills in order, not stray folders', async () => {
  const gh = withReview(fakeGitHub())
  const out = await run(gh, { skills: 'indexit review' })
  assert.equal(out.changed, true)
  assert.equal(gh.text('plugins/indexit/skills/review/SKILL.md'), REVIEW_SKILL)
  assert.equal(gh.text('plugins/indexit/skills/stray/SKILL.md'), undefined)
  const digests = JSON.parse(out['skills-digests'])
  assert.deepEqual(Object.keys(digests), ['indexit', 'review'])
  assert.equal(digests.indexit, out['payload-digest'])
  const prov = gh.json('plugins/indexit/provenance.json')
  assert.equal(prov.digest.value, out['payload-digest'])
  assert.equal(prov.source.path, 'skills/indexit')
  assert.deepEqual(prov.skills, {
    indexit: { path: 'skills/indexit', digest: digests.indexit },
    review: { path: 'skills/review', digest: digests.review },
  })
  const record = gh.json('catalog/indexit/index.json')
  assert.deepEqual(record.skills, [
    { name: 'indexit', summary: 'Export Telegram chats from the terminal', platforms: ['macos', 'linux'] },
    { name: 'review', summary: 'Review exports', platforms: ['linux'] },
  ])
  assert.match(gh.message(), new RegExp(`Digest: ${digests.indexit} \\(indexit\\)\nDigest: ${digests.review} \\(review\\)\nPublished-by: `))

  // A replay writes nothing and reports the same digests.
  const again = await run(gh, { skills: 'indexit review' })
  assert.equal(again.changed, false)
  assert.equal(again['skills-digests'], out['skills-digests'])
  assert.equal(gh.calls.graphql, 1)
})

test('the warnings of an extra skill name its index', async () => {
  const gh = withReview(fakeGitHub(), REVIEW.replace('  tool: indexit\n', '  tool: indexit\n  platforms: amiga\n'))
  const out = await run(gh, { skills: 'indexit review' })
  const fields = JSON.parse(out.warnings).map((w) => w.field)
  assert.ok(fields.includes('skills[1].platforms'))
  assert.ok(fields.includes('skills[1].summary'))
  assert.deepEqual(gh.json('catalog/indexit/index.json').skills[1], { name: 'review', summary: null, platforms: null })
})

test('a replay refuses a published extra skill whose source changed', async () => {
  const gh = withReview(fakeGitHub())
  await run(gh, { skills: 'indexit review' })
  gh.source.files['skills/review/SKILL.md'] = REVIEW_SKILL + '\nchanged\n'
  await assert.rejects(run(gh, { skills: 'indexit review' }), /frozen/)
})

test('a replay refuses a different set of skills for a published version', async () => {
  const gh = withReview(fakeGitHub())
  await run(gh)
  await assert.rejects(run(gh, { skills: 'indexit review' }), /frozen/)
})

test('a new publication requires every extra skill at the source tag', async () => {
  const gh = fakeGitHub()
  await assert.rejects(run(gh, { skills: 'indexit review' }), /no files under skills\/review/)
  assert.equal(gh.calls.graphql, 0)
})

test('refuses bad skills inputs', async () => {
  for (const key of ['extraSkills', 'extra-skills']) {
    const gh = fakeGitHub()
    await assert.rejects(run(gh, { [key]: 'review' }), /extra-skills was removed/)
    assert.equal(gh.calls.graphql, 0)
  }
  await assert.rejects(run(fakeGitHub(), { skills: 'Review' }), /not a skill name/)
  await assert.rejects(run(fakeGitHub(), { skills: 'indexit indexit' }), /indexit twice/)
  await assert.rejects(run(fakeGitHub(), { skills: 'review review' }), /review twice/)
})

test('an extra skill passes the checks of the main one', async () => {
  const cases = [
    [REVIEW.replace('name: review', 'name: other'), /name: must be review/],
    [REVIEW.replace('tool: indexit', 'tool: zeta'), /metadata\.tool: must be indexit/],
    [REVIEW.replace('version: "0.2.0"', 'version: "0.2.1"').replace('>=0.2.0', '>=0.2.1'), /does not match v0\.2\.0/],
  ]
  for (const [text, error] of cases) {
    const gh = withReview(fakeGitHub(), text)
    await assert.rejects(run(gh, { skills: 'indexit review' }), error)
  }
})

test('a new version drops a skill folder no longer published', async () => {
  const gh = withReview(fakeGitHub())
  await run(gh, { skills: 'indexit review' })
  gh.addRelease('v0.2.1', SHA2, {
    'skills/indexit/SKILL.md': skill({ version: '0.2.1', range: '>=0.2.1 <0.3.0', summary: 'Next' }),
    'skills/indexit/references/cli.md': '# CLI\n',
    'README.md': '# indexit\n',
  })
  const out = await run(gh, { tag: 'v0.2.1', sha: SHA2 })
  assert.equal(out.changed, true)
  assert.equal(out['catalog-tag'], 'indexit--v0.2.1')
  assert.equal(gh.text('plugins/indexit/skills/review/SKILL.md'), undefined)
  assert.equal(gh.json('plugins/indexit/provenance.json').skills, undefined)
  // The new release has no thumb: the old one goes.
  assert.equal(gh.head().files['catalog/indexit/thumb.png'], undefined)
  assert.equal(gh.json('catalog/indexit/index.json').tag, 'v0.2.1')
  assert.equal(gh.tags['indexit--v0.2.0'], 'c1')
  assert.equal(gh.tags['indexit--v0.2.1'], gh.head().oid)
  // The older release is still frozen and recognised.
  const old = await run(gh, { skills: 'indexit review' })
  assert.equal(old.changed, false)
  assert.equal(old.decision, 'history')
  assert.equal(old['catalog-commit'], '')
})

test('the hub commit goes to GraphQL as a CommitMessage', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const sent = gh.head().message
  assert.equal(typeof sent, 'object')
  assert.match(sent.headline, /^chore\(indexit\): publish v0\.2\.0$/)
  assert.match(sent.body, /^Source: octopot\/indexit@/)
  assert.match(sent.body, /\nPublished-by: octomation\/skills-action@v/)
})

test('reads PUB_SKILLS among the organization variables shared with the hub, on any page', async () => {
  const gh = fakeGitHub({ orgPadding: 65 })
  const out = await run(gh)
  assert.equal(out.changed, true)
})

test('reads PUB_SKILLS as a variable of the hub itself too', async () => {
  const gh = fakeGitHub({ gateScope: 'repo' })
  assert.equal((await run(gh)).changed, true)
})

test('refuses names that are not skill names, in the tool and the extra skills', async () => {
  await assert.rejects(run(fakeGitHub(), { tool: 'Bad_Name' }), /tool: Bad_Name is not a skill name/)
  await assert.rejects(run(fakeGitHub(), { skills: '42' }), /skills: 42 is not a skill name/)
  await assert.rejects(run(fakeGitHub(), { tool: 'a'.repeat(65) }), /is not a skill name/)
})

test('refuses a tool-version-range that is not one line', async () => {
  const gh = fakeGitHub({ skillText: MAIN_SKILL.replace('">=0.2.0 <0.3.0"', '">=0.2.0  <0.3.0"') })
  await assert.rejects(run(gh), /tool-version-range: separate the comparators with one space/)
})

test('a key that is a property of every object admits no one', async () => {
  for (const repo of [{ ...REPO, id: 'constructor' }, { ...REPO, id: '__proto__' }]) {
    const gh = fakeGitHub({ repo, gate: JSON.stringify({ [OTHER_ID]: 'example/zeta' }) })
    await assert.rejects(run(gh, { callerId: '' }, SRC), /PUB_SKILLS: octopot\/indexit \((constructor|__proto__)\) is not admitted to publish/)
  }
})

test('refuses a tool-version-range with a new line or a white space other than one space', async () => {
  for (const bad of ['>=0.2.0\\n<0.3.0', '>=0.2.0 <0.3.0', '>=0.2.0 <0.3.0']) {
    const gh = fakeGitHub({ skillText: MAIN_SKILL.replace('">=0.2.0 <0.3.0"', `"${bad}"`) })
    await assert.rejects(run(gh), /tool-version-range: separate the comparators with one space/, JSON.stringify(bad))
  }
})

// --- neighbours, history, a publication again -----------------------------

test('a new version writes its history file in the same commit, listed now', async () => {
  const gh = fakeGitHub()
  await publish({ ...INPUTS }, { ...gh.deps(), now: () => new Date('2026-12-06T10:00:00.123Z') })
  const h = gh.json('history/indexit/v0.2.0.json')
  assert.equal(gh.tags['indexit--v0.2.0'], gh.head().oid)
  assert.deepEqual(Object.keys(h), ['schema', 'type', 'profile', 'repository_id', 'tag', 'sha', 'published_at', 'listed_at', 'slogan', 'links', 'notes', 'written_by', 'ref', 'skills', 'tool_version_range'])
  // The tag of the showcase the action set for this version; no command.
  assert.equal(h.ref, 'indexit--v0.2.0')
  assert.equal(h.written_by, PUBLISHER)
  assert.equal(h.notes, null)
  assert.equal(h.listed_at, '2026-12-06T10:00:00Z')
  assert.equal(h.sha, SHA)
  assert.deepEqual(h.skills, ['indexit'])
  assert.equal(h.profile, 'published')
})

test('links: the links of the other channels become the neighbours in their order; the own link is dropped', async () => {
  const gh = fakeGitHub()
  const logs = []
  const links = JSON.stringify([REFS.skills, REFS.install, REFS.brew, REFS.vanity, REFS.changelog])
  const out = await publish({ ...INPUTS, links }, { ...gh.deps(), log: (l) => logs.push(l) })
  assert.equal(out.changed, true)
  const record = gh.json('catalog/indexit/index.json')
  assert.deepEqual(record.neighbors, [REFS.install, REFS.brew, REFS.vanity, REFS.changelog])
  assert.ok(logs.some((l) => /^::notice::links\[0\]: the link to example\/skills itself: dropped$/.test(l)))
  // The release note of the version comes from the link to changelog.
  assert.deepEqual(gh.json('history/indexit/v0.2.0.json').notes, { url: 'https://indexit.example.org/changelog/v0.2.0/', slogan: 'Telegram, exported' })
  // The own link is known in any case of the repository; a second
  // showcase of one type is a neighbour of its own.
  const other = fakeGitHub()
  const tap = { ...REFS.brew, showcase: 'acme/homebrew-tap' }
  await run(other, { links: JSON.stringify([{ ...REFS.skills, showcase: 'Example/Skills' }, REFS.brew, tap]) })
  assert.deepEqual(other.json('catalog/indexit/index.json').neighbors, [REFS.brew, tap])
})

test('links: two links to one showcase of one type, a link of no contract, not an array: a refusal, nothing written', async () => {
  const cases = [
    [[REFS.brew, { ...REFS.brew, showcase: 'EXAMPLE/homebrew-tap' }], /links\[1\]: a second link of type brew to EXAMPLE\/homebrew-tap, after links\[0\]/],
    [[REFS.brew, { ...REFS.brew, service: true }], /links\[1\]: a second link of type brew/],
    // The form first: a pair of links of no contract is named by cue.
    [[{ showcase: 'x' }, { showcase: 'x' }], /links: not the links of contract 1/],
    [[{ ...REFS.brew, url: 'https://brew.example.org/catalog/indexit/' }], /links: not the links of contract 1 \(#Neighbor of schema\/hugs\/core\.cue\)/],
    [[{ ...REFS.brew, type: 'pip' }], /links: not the links of contract 1/],
    [[{ type: 'brew', name: 'indexit', tag: 'v0.2.0', package: 'formula', service: false }], /links: not the links of contract 1/],
    [[REFS.install, 'brew'], /links\[1\]: not a JSON object/],
    [{ brew: REFS.brew }, /links: not a JSON array/],
    ['nope', /links: not JSON/],
  ]
  for (const [links, want] of cases) {
    const gh = fakeGitHub()
    await assert.rejects(run(gh, { links: typeof links === 'string' ? links : JSON.stringify(links) }), want, JSON.stringify(links))
    assert.equal(gh.calls.graphql, 0)
  }
})

test('links empty: no neighbours, a notice, the publication goes on', async () => {
  for (const links of ['', undefined, '[]']) {
    const gh = fakeGitHub()
    const logs = []
    const out = await publish({ ...INPUTS, links }, { ...gh.deps(), log: (l) => logs.push(l) })
    assert.equal(out.changed, true)
    assert.deepEqual(gh.json('catalog/indexit/index.json').neighbors, [])
    if (links !== '[]') assert.ok(logs.some((l) => /^::notice::input links is empty/.test(l)))
  }
})

test('the same tag again rewrites the record only: no new hub tag, the artifact stays', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const tagOid = gh.tags['indexit--v0.2.0']
  const skillBefore = gh.text('plugins/indexit/skills/indexit/SKILL.md')
  const listed = gh.json('history/indexit/v0.2.0.json').listed_at
  // Nothing changed upstream: no commit.
  const same = await run(gh)
  assert.equal(same.changed, false)
  assert.equal(gh.head().oid, tagOid)
  // The description and the neighbours changed: one commit, the hub tag stays.
  gh.source.repo = { ...gh.source.repo, description: '📨 Telegram, exported.' }
  const again = await run(gh, { links: JSON.stringify([REFS.brew]) })
  assert.equal(again.changed, true)
  assert.notEqual(gh.head().oid, tagOid)
  assert.equal(gh.tags['indexit--v0.2.0'], tagOid)
  assert.equal(gh.json('catalog/indexit/index.json').project.about, 'Telegram, exported.')
  assert.deepEqual(gh.json('catalog/indexit/index.json').neighbors, [REFS.brew])
  assert.equal(gh.text('plugins/indexit/skills/indexit/SKILL.md'), skillBefore)
  assert.equal(gh.json('history/indexit/v0.2.0.json').listed_at, listed)
  assert.match(gh.message(), /^chore\(indexit\): publish v0\.2\.0 again/)
})

test('the same tag again replaces a derived record of that version with a published one', async () => {
  const gh = fakeGitHub()
  await run(gh)
  const derived = { ...gh.json('catalog/indexit/index.json'), profile: 'derived', platforms: null, surface: null, guide: null }
  gh.head().files['catalog/indexit/index.json'] = buf(JSON.stringify(derived, null, 2) + '\n')
  gh.head().files['history/indexit/v0.2.0.json'] = buf(JSON.stringify({ ...gh.json('history/indexit/v0.2.0.json'), profile: 'derived', listed_at: '2026-01-01T00:00:00Z' }))
  const out = await run(gh)
  assert.equal(out.changed, true)
  assert.equal(gh.json('catalog/indexit/index.json').profile, 'published')
  assert.equal(gh.json('history/indexit/v0.2.0.json').profile, 'published')
  assert.equal(gh.json('history/indexit/v0.2.0.json').listed_at, '2026-01-01T00:00:00Z')
})

test('a history file of the tag at another commit is a refusal', async () => {
  const gh = fakeGitHub()
  await run(gh)
  gh.head().files['history/indexit/v0.2.0.json'] = buf(JSON.stringify({ ...gh.json('history/indexit/v0.2.0.json'), sha: 'f'.repeat(40) }))
  await assert.rejects(run(gh), /keeps its commit/)
})

test('dry run: reads and checks everything, prints the commit and the tag, writes nothing', async () => {
  const gh = fakeGitHub()
  const log = []
  const out = await publish({ ...INPUTS, dryRun: true }, { ...gh.deps(), log: (s) => log.push(s) })
  assert.deepEqual([out.decision, out.changed, out['catalog-commit'], out['catalog-tag']], ['publish', false, '', 'indexit--v0.2.0'])
  assert.equal(gh.commits.length, 1)
  assert.deepEqual(gh.tags, {})
  assert.equal(gh.calls.graphql, 0)
  const text = log.join('\n')
  assert.match(text, /dry run: would commit to .*\n  \| chore\(indexit\): publish v0\.2\.0/)
  assert.match(text, /  write catalog\/indexit\/index\.json/)
  assert.match(text, /dry run: would tag the commit indexit--v0\.2\.0/)

  // Published, then again with a change: the plan of the record only.
  await run(gh)
  gh.source.repo = { ...gh.source.repo, description: '📨 Telegram, exported.' }
  const head = gh.head().oid
  const again = await publish({ ...INPUTS, dryRun: 'true' }, { ...gh.deps(), log: () => {} })
  assert.deepEqual([again.decision, again.changed, again['catalog-commit']], ['publish', false, ''])
  assert.equal(gh.head().oid, head)
  await run(gh)
  const same = await publish({ ...INPUTS, dryRun: true }, { ...gh.deps(), log: () => {} })
  assert.deepEqual([same.decision, same.changed, same['catalog-commit']], ['unchanged', false, ''])
})

test('an empty tag publishes the newest stable vX.Y.Z of the repository', async () => {
  const gh = fakeGitHub()
  gh.source.tags['v0.1.9'] = gh.source.tags['v0.2.0']
  gh.source.tags['v0.3.0-rc.1'] = gh.source.tags['v0.2.0']
  const out = await run(gh, { tag: '' })
  assert.equal(out['catalog-tag'], 'indexit--v0.2.0')
})

test('an empty tag is the newest stable release: a higher tag without a release, a draft or a pre-release is passed over; every page is read', async () => {
  const gh = fakeGitHub()
  const rel = gh.source.releases['v0.2.0']
  // 150 old releases before: the newest stable one is on the second page.
  for (let i = 0; i < 150; i++) gh.source.releases[`v0.0.${i}`] = { ...rel, tag_name: `v0.0.${i}` }
  delete gh.source.releases['v0.2.0']
  gh.source.releases['v0.2.0'] = rel
  gh.source.tags['v0.3.0'] = gh.source.tags['v0.2.0'] // its release failed: none
  gh.source.tags['v0.4.0'] = gh.source.tags['v0.2.0']
  gh.source.releases['v0.4.0'] = { ...rel, tag_name: 'v0.4.0', draft: true }
  gh.source.tags['v0.5.0'] = gh.source.tags['v0.2.0']
  gh.source.releases['v0.5.0'] = { ...rel, tag_name: 'v0.5.0', prerelease: true }
  const log = []
  const out = await publish({ ...INPUTS, tag: '' }, { ...gh.deps(), log: (s) => log.push(s) })
  assert.equal(out['catalog-tag'], 'indexit--v0.2.0')
  assert.ok(log.includes('tag: v0.2.0, the newest stable release'))

  const none = fakeGitHub()
  none.source.releases['v0.2.0'] = { ...rel, prerelease: true }
  await assert.rejects(run(none, { tag: '' }), /no stable vX\.Y\.Z release/)
})

test('the same release can join and leave a series without changing the published skill or its history', async () => {
  const gh = fakeGitHub({ repo: { ...REPO } })
  await run(gh)
  const path = 'catalog/indexit/index.json'
  const frozen = gh.paths().filter((p) => p.startsWith('plugins/') || p.startsWith('history/'))
  const before = frozen.map((p) => gh.text(p))
  assert.ok(!Object.hasOwn(gh.json(path).project, 'series'))
  assert.ok(!Object.hasOwn(gh.json(path).project, 'guides'))
  gh.source.repo.topics = [...REPO.topics, 'series--editors']
  await run(gh)
  assert.equal(gh.json(path).project.series, 'editors')
  assert.deepEqual(frozen.map((p) => gh.text(p)), before)
  gh.source.repo.topics = REPO.topics
  await run(gh)
  assert.ok(!Object.hasOwn(gh.json(path).project, 'series'))
  assert.deepEqual(frozen.map((p) => gh.text(p)), before)
})

test('publish reads guides from the release commit and refuses an incomplete tree before writing', async () => {
  const guides = { human: 'docs/', agent: 'docs/agents/' }
  const file = JSON.stringify({ guides })
  const directory = 'c'.repeat(40)
  const blob = 'd'.repeat(40)
  for (const truncated of [true, false]) {
    const gh = fakeGitHub()
    const rest = gh.api.rest
    gh.api.rest = async (method, path, body) => {
      if (path === `/repos/${SRC}/git/trees/${SHA}`) {
        return { truncated: false, tree: [{ path: '.github', type: 'tree', mode: '040000', sha: directory }] }
      }
      if (path === `/repos/${SRC}/git/trees/${directory}`) {
        return { truncated, tree: [{ path: 'hugs.json', type: 'blob', mode: '100644', sha: blob, size: Buffer.byteLength(file) }] }
      }
      if (path === `/repos/${SRC}/git/blobs/${blob}`) return { sha: blob, encoding: 'base64', content: b64(file) }
      return rest(method, path, body)
    }
    if (truncated) {
      const before = gh.head()
      await assert.rejects(run(gh), /cannot verify tree/)
      assert.equal(gh.head(), before)
    } else {
      await run(gh)
      assert.deepEqual(gh.json('catalog/indexit/index.json').project.guides, guides)
    }
  }
})
