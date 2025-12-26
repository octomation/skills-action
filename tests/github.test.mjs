// The GitHub adapters: files of more than 1 MB (a thumb may be 2 MiB), and the
// commit message GitHub's createCommitOnBranch takes.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { commitMessage, githubHub } from '../scripts/hub.mjs'
import { githubSource } from '../scripts/source.mjs'

const BIG = Buffer.alloc(1536 * 1024, 7)

// The Contents API over 1 MB: no content, encoding "none"; the blob has it.
const rest = async (method, path) => {
  if (path.includes('/contents/')) return { type: 'file', encoding: 'none', content: '', size: BIG.length, sha: 'b1' }
  if (path.endsWith('/git/blobs/b1')) return { content: BIG.toString('base64') }
  throw new Error(`unexpected ${method} ${path}`)
}

test('a source reads a file over 1 MB through the blob when the Contents API gives no content', async () => {
  const got = await githubSource(rest, 'acme/tool').file('docs/public/thumb.png', 'v1.0.0')
  assert.ok(got.equals(BIG))
})

test('a source reads a file through the raw media type when the client has it', async () => {
  const calls = []
  const raw = async (path) => (calls.push(path), BIG)
  const got = await githubSource(rest, 'acme/tool', raw).file('docs/public/thumb.png', 'v1.0.0')
  assert.ok(got.equals(BIG))
  assert.deepEqual(calls, ['/repos/acme/tool/contents/docs/public/thumb.png?ref=v1.0.0'])
})

test('a hub reads a file over 1 MB through the blob too', async () => {
  const got = await githubHub({ rest }, 'octolab/skills').read('catalog/x/thumb.png', 'main')
  assert.ok(got.equals(BIG))
})

test('a commit message goes as a headline and a body', () => {
  assert.deepEqual(commitMessage('chore(x): publish v1\n\nSource: a\nDigest: b'), { headline: 'chore(x): publish v1', body: 'Source: a\nDigest: b' })
  assert.deepEqual(commitMessage('one line'), { headline: 'one line' })
})

test('a source reads every page of the tags and of the releases', async () => {
  const tags = Array.from({ length: 230 }, (_, i) => ({ name: `v0.0.${i}` }))
  const releases = Array.from({ length: 200 }, (_, i) => ({ tag_name: `v0.0.${i}`, draft: i === 199, prerelease: false }))
  const asked = []
  const paged = async (method, path) => {
    asked.push(path)
    const m = /^\/repos\/acme\/tool\/(tags|releases)\?per_page=100&page=(\d+)$/.exec(path)
    if (!m) throw new Error(`unexpected ${method} ${path}`)
    return (m[1] === 'tags' ? tags : releases).slice((m[2] - 1) * 100, m[2] * 100)
  }
  const source = githubSource(paged, 'acme/tool')
  assert.equal((await source.tags()).length, 230)
  const rels = await source.releases()
  assert.equal(rels.length, 200)
  assert.deepEqual(rels.at(-1), { tag_name: 'v0.0.199', draft: true, prerelease: false })
  // 230 tags: three pages; 200 releases: a third, empty page ends the list.
  assert.equal(asked.filter((p) => p.includes('/tags?')).length, 3)
  assert.equal(asked.filter((p) => p.includes('/releases?')).length, 3)
})
