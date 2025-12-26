// ensureCue makes cue v0.18.0 available to vet: the one on PATH when it is of
// the v0.18 line, otherwise the release archive for this runner, checked against the digest
// pinned here and unpacked into dir. Returns the directory to put first on
// PATH, or null when cue is on PATH already.

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const CUE_VERSION = 'v0.18.0'
// The digests of the release assets, from GET /repos/cue-lang/cue/releases/tags/v0.18.0.
export const CUE_SHA256 = {
  'darwin-x64': 'd122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9',
  'darwin-arm64': '9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5',
  'linux-x64': '6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81',
  'linux-arm64': '20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451',
}

export async function ensureCue(dir, { platform = process.platform, arch = process.arch, fetchImpl = fetch } = {}) {
  const found = spawnSync('cue', ['version'], { encoding: 'utf8' })
  if (found.status === 0 && /^cue version v0\.18\./m.test(found.stdout)) return null
  const key = `${platform}-${arch}`
  const digest = CUE_SHA256[key]
  if (!digest) throw new Error(`cue is not on PATH and there is no pinned build for ${key}; install cue ${CUE_VERSION}`)
  const bin = join(dir, `cue-${CUE_VERSION}`)
  if (existsSync(join(bin, 'cue'))) return bin
  const name = `cue_${CUE_VERSION}_${platform}_${arch === 'x64' ? 'amd64' : 'arm64'}.tar.gz`
  const res = await fetchImpl(`https://github.com/cue-lang/cue/releases/download/${CUE_VERSION}/${name}`)
  if (!res.ok) throw new Error(`cue: download of ${name}: ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  const got = createHash('sha256').update(bytes).digest('hex')
  if (got !== digest) throw new Error(`cue: ${name} has sha256 ${got}, not the pinned ${digest}`)
  mkdirSync(bin, { recursive: true })
  const archive = join(bin, name)
  writeFileSync(archive, bytes)
  const tar = spawnSync('tar', ['-xzf', archive, '-C', bin, 'cue'], { encoding: 'utf8' })
  if (tar.status !== 0) throw new Error(`cue: unpacking ${name}: ${tar.stderr}`)
  return bin
}
