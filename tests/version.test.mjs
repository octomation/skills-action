// One version for a release: the tag (cd checks it against package.json),
// the publisher of the records (lib.mjs reads package.json), the action's own
// skill and every pin the documentation and the skill show.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { PUBLISHER, VERSION, parseFrontmatter } from '../scripts/lib.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const [major, minor] = VERSION.split('.').map(Number)

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(md|mdx|ya?ml|jsx|mjs)$/.test(e)) out.push(p)
  }
  return out
}

test('the action skill carries the version of package.json and its range', () => {
  const { data } = parseFrontmatter(readFileSync(join(ROOT, 'skills/skills-action/SKILL.md'), 'utf8'))
  assert.equal(data.metadata.version, VERSION)
  assert.equal(data.metadata['tool-version-range'], `>=${VERSION} <${major}.${minor + 1}.0`)
  assert.equal(PUBLISHER, `octomation/skills-action@v${VERSION}`)
})

test('every pin of the action in docs, workflows and the skill names this version', () => {
  const files = ['README.md', 'AGENTS.md', 'action.yml', 'skills', 'docs/site.config.mjs', 'docs/content', 'docs/landing', '.github/workflows']
    .flatMap((p) => (statSync(join(ROOT, p)).isDirectory() ? walk(join(ROOT, p)) : [join(ROOT, p)]))
    .filter((p) => !p.includes(`${join('docs', 'content', 'changelog')}`))
  const wrong = []
  for (const f of files) {
    // A record keeps the version that published it: its "publisher" is data.
    const text = readFileSync(f, 'utf8').replace(/^\s*"publisher": ".*$/gm, '')
    for (const [pin] of text.matchAll(/octomation\/skills-action@v\d+\.\d+\.\d+/g)) {
      if (pin !== `octomation/skills-action@v${VERSION}`) wrong.push(`${relative(ROOT, f)}: ${pin}`)
    }
    for (const [pin] of text.matchAll(/github:octomation\/skills-action#v\d+\.\d+\.\d+/g)) {
      if (pin !== `github:octomation/skills-action#v${VERSION}`) wrong.push(`${relative(ROOT, f)}: ${pin}`)
    }
    // A pin by commit names its version in the comment; no page names a commit.
    for (const [pin, ref, version] of text.matchAll(/octomation\/skills-action@(\S+) # (v\d+\.\d+\.\d+)/g)) {
      if (ref !== '<sha>' || version !== `v${VERSION}`) wrong.push(`${relative(ROOT, f)}: ${pin}`)
    }
  }
  assert.deepEqual(wrong, [])
})
