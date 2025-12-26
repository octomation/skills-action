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
