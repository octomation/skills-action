import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const schema = fileURLToPath(new URL('../schema', import.meta.url))
const pkg = fileURLToPath(new URL('../package.json', import.meta.url))

// A command that doesn't recognize itself as the main module exits 0 having
// done nothing, so a refused check would pass.
test('commands run from paths with spaces, non-ASCII and symlinks', () => {
  const base = mkdtempSync(join(tmpdir(), 'skills-action-'))
  const install = join(base, 'a b', 'путь')
  mkdirSync(install, { recursive: true })
  cpSync(dist, join(install, 'dist'), { recursive: true })
  cpSync(schema, join(install, 'schema'), { recursive: true })
  cpSync(pkg, join(install, 'package.json'))
  symlinkSync(install, join(base, 'linked'))

  for (const root of [install, join(base, 'linked')]) {
    const res = spawnSync(process.execPath, [join(root, 'dist', 'bin', 'octolab-skills.mjs'), 'check', '--no-such-option'], { cwd: base, encoding: 'utf8' })
    assert.equal(res.status, 1, `${root}: ${res.stderr}`)
    assert.match(res.stderr, /unknown option --no-such-option/)
    for (const args of [['schema/vet.mjs'], ['dist/bin/octolab-skills.mjs', 'vet']]) {
      const [path, ...command] = args
      const result = spawnSync(process.execPath, [join(root, path), ...command, join(base, 'missing')], { cwd: base, encoding: 'utf8' })
      assert.notEqual(result.status, 0)
      assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND|Cannot find module/)
      assert.match(result.stderr + result.stdout, /missing/)
    }
  }
})
