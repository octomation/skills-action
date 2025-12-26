import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { CUE_SHA256, ensureCue } from '../scripts/cue.mjs'

const withoutCue = async (fn) => {
  const path = process.env.PATH
  process.env.PATH = join(tmpdir(), 'no-such-dir')
  try {
    return await fn()
  } finally {
    process.env.PATH = path
  }
}

test('ensureCue refuses an archive whose digest is not the pinned one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cue-'))
  const fetchImpl = async () => new Response('not cue')
  await withoutCue(() =>
    assert.rejects(ensureCue(dir, { platform: 'linux', arch: 'x64', fetchImpl }), /cue_v0\.18\.0_linux_amd64\.tar\.gz has sha256 [0-9a-f]{64}, not the pinned/),
  )
})

test('ensureCue names a platform without a pinned build', async () => {
  await withoutCue(() => assert.rejects(ensureCue('/nowhere', { platform: 'win32', arch: 'x64' }), /no pinned build for win32-x64/))
})

test('every pinned digest is a sha256', () => {
  for (const d of Object.values(CUE_SHA256)) assert.match(d, /^[0-9a-f]{64}$/)
})
