// The connection skill skills/skills-action: the blocks of AGENTS.md after
// the algorithm the hubs share (the common block is
// assets/presentation-block.md) and the
// files it writes. The neighbours' blocks are data (tests/fixtures/agents/).

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { connect, insert, parseBlock, render } from '../skills/skills-action/scripts/agents.mjs'
import { VERSION, blocks, commitOf, pinOf, run as connectRun } from '../skills/skills-action/scripts/connect.mjs'

// The tests run offline: git ls-remote of the action's tag is a fake. SHA is
// the commit the fake gives for the tag of the skill's version.
const SHA = 'c'.repeat(40)
const TAG_LISTING = `${'a'.repeat(40)}\trefs/tags/v${VERSION}\n${SHA}\trefs/tags/v${VERSION}^{}\n`
const run = (opts, write) => connectRun({ lsRemote: () => TAG_LISTING, ...opts }, write)
import { Refusal, areasOf, cdHub, checkJob, hubJob } from '../skills/skills-action/scripts/hubfiles.mjs'
import { parseWorkflow } from '../skills/skills-action/scripts/workflows.mjs'
import { withFakeGh } from './fixtures.mjs'

const AGENTS = fileURLToPath(new URL('./fixtures/agents/', import.meta.url))
const { common, channel } = blocks()
const neighbour = (name) => parseBlock(readFileSync(join(AGENTS, `${name}.md`), 'utf8'))
const skill = (block) => (text) => connect(text, common, block).text
const SKILLS = { brew: skill(neighbour('brew')), install: skill(neighbour('install')), skills: skill(channel), vanity: skill(neighbour('vanity')) }
const at = (level, block) => render(block, level).join('\n')

const permutations = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])))

test('the common block is the canonical text, verbatim', () => {
  const canonical = new URL(import.meta.resolve('@octolab/hugs/presentation.md'))
  const copy = new URL('../skills/skills-action/assets/presentation-block.md', import.meta.url)
  assert.deepEqual(readFileSync(copy), readFileSync(canonical))
})

test('an empty file gets a release section with the common block and the channel block', () => {
  const { text, notes } = connect('', common, channel)
  assert.equal(text, `## Before a release\n\n${at(2, common)}\n\n${at(2, channel)}\n`)
  assert.match(notes[0], /no section about releases/)
})

test('the blocks go right after the heading of the release section, before its content', () => {
  const before = '# Agent guide\n\nIntro.\n\n## Releasing\n\n1. Write the notes.\n2. Tag.\n\n## Other\n'
  const { text } = connect(before, common, channel)
  assert.equal(text, `# Agent guide\n\nIntro.\n\n## Releasing\n\n${at(2, common)}\n\n${at(2, channel)}\n\n1. Write the notes.\n2. Tag.\n\n## Other\n`)
})

test('the headings of a block go one level below the section', () => {
  const { text } = connect('# Guide\n\n### Before a release\n\nText.\n', common, channel)
  assert.match(text, /\n#### How the hubs present this project\n/)
  assert.match(text, /\n#### Agent skills\n/)
  assert.doesNotMatch(text, /\n### How the hubs/)
})

test('the release section is the first ## or ### heading with releas or релиз, outside code', () => {
  const before = '# Guide\n\n```md\n## Release in a fence\n```\n\n## Как выпустить релиз\n\nШаги.\n'
  const { text } = connect(before, common, channel)
  assert.ok(text.indexOf('## Как выпустить релиз\n\n<!-- hub:presentation v1 -->') > 0)
  assert.ok(text.startsWith('# Guide\n\n```md\n## Release in a fence\n```\n'))
})

test('a file with the common block of another channel gets the skills block after that channel', () => {
  const withInstall = SKILLS.install('# Guide\n\n## Release\n\nSteps.\n')
  const { text, notes } = connect(withInstall, common, channel)
  assert.equal(text, `# Guide\n\n## Release\n\n${at(2, common)}\n\n${at(2, neighbour('install'))}\n\n${at(2, channel)}\n\nSteps.\n`)
  assert.deepEqual(notes, [])
})

test('a second run changes nothing', () => {
  for (const before of ['', '# G\n\n## Release\n\nx\n', '# G\n\n## Release\n', 'no newline at the end']) {
    const once = connect(before, common, channel).text
    const twice = connect(once, common, channel)
    assert.equal(twice.text, once)
    assert.deepEqual(twice.notes, [])
  }
})

test('a block of any other version is replaced whole, a higher number too', () => {
  const want = SKILLS.skills('## Release\n')
  for (const v of [0, 2, 3]) {
    const other = want.replace('<!-- hub:skills v1 -->', `<!-- hub:skills v${v} -->`).replace('### Agent skills', '### Agent skills (old)')
    const replaced = connect(other, common, channel)
    assert.equal(replaced.text, want, `v${v}`)
    assert.match(replaced.notes.join('\n'), new RegExp(`hub:skills: v${v} replaced with v1`))
    assert.doesNotMatch(replaced.notes.join('\n'), /newer|left as it is/)
  }
  // The common block of the line before, v2, is replaced as well.
  const presentation = want.replace('<!-- hub:presentation v1 -->', '<!-- hub:presentation v2 -->').replace('### How the hubs present this project', '### How the hubs present this project (old)')
  assert.equal(connect(presentation, common, channel).text, want)
})

test('a block of the same version changed by hand is replaced, and the note shows the change', () => {
  const good = SKILLS.skills('## Release\n')
  const edited = good.replace('Keep each skill in', 'Keep EACH skill in')
  const { text, notes } = connect(edited, common, channel)
  assert.equal(text, good)
  assert.match(notes.join('\n'), /changed by hand[\s\S]*- - Keep EACH skill in[\s\S]*\+ - Keep each skill in/)
})

test('a block left where a person moved it stays there', () => {
  const placed = SKILLS.skills('# G\n\n## Release\n\nSteps.\n\n## Appendix\n')
  const lines = placed.split('\n')
  const start = lines.indexOf('<!-- hub:skills v1 -->')
  const end = lines.indexOf('<!-- /hub:skills -->')
  const block = lines.splice(start - 1, end - start + 2)
  const moved = [...lines, ...block.slice(1), ''].join('\n')
  assert.equal(connect(moved, common, channel).text, moved)
})

test('og.png outside the hub blocks becomes thumb.png, code included, with a diff; sizes are named, not changed', () => {
  const before = '## Release\n\n- Update docs/public/og.png before the tag.\n\n```py\nb = Image.open("docs/public/og.png")\nassert b.size == (1200, 630)\n```\n\nblog.png and my-og.png.\n'
  const { text, notes } = connect(before, common, channel)
  assert.match(text, /- Update docs\/public\/thumb\.png before the tag\.\n/)
  assert.match(text, /Image\.open\("docs\/public\/thumb\.png"\)/)
  assert.match(text, /blog\.png and my-thumb\.png\./)
  assert.match(text, /assert b\.size == \(1200, 630\)/)
  const said = notes.join('\n')
  assert.match(said, /the step about og\.png now names thumb\.png[\s\S]*- - Update docs\/public\/og\.png before the tag\.\n\+ - Update docs\/public\/thumb\.png before the tag\./)
  assert.match(said, /check against thumb\.png .*assert b\.size == \(1200, 630\)/)
  // Inside a hub block nothing changes; a second run changes nothing more.
  assert.equal(connect(text, common, channel).text, text)
})

test('the file keeps its last newline as it was', () => {
  assert.ok(!connect('## Release\n\ntext', common, channel).text.endsWith('\n'))
  assert.ok(connect('## Release\n\ntext\n', common, channel).text.endsWith('text\n'))
})

test('refusals that write nothing, with the line', () => {
  const refused = (src, re) => assert.throws(() => connect(src, common, channel), re)
  refused('## Release\r\n\r\ntext\r\n', /line 1: a carriage return \(U\+000D\)/)
  refused('# G\n\ntext\n\n```sh\nmake\n', /line 5: a code fence ``` that is not closed/)
  refused('# G\n\n~~~~\n```\n~~~\n', /line 3: a code fence ~~~~ that is not closed/)
  refused('## Release\n\n<!-- hub:brew v1 -->\ntext\n', /line 3: <!-- hub:brew --> is not closed/)
  refused('## Release\n\ntext\n<!-- /hub:brew -->\n', /line 4: <!-- \/hub:brew --> closes a block that was not opened/)
  refused('## Release\n\n<!-- hub:brew v1 -->\n<!-- hub:install v1 -->\n<!-- /hub:install -->\n<!-- /hub:brew -->\n', /line 4: <!-- hub:install --> opens inside hub:brew/)
  refused('## Release\n\n<!-- hub:brew v1 -->\n<!-- /hub:install -->\n', /line 4: <!-- \/hub:install --> closes hub:brew, opened at line 3/)
  refused('## Release\n\n<!-- hub:brew v1 -->\na\n<!-- /hub:brew -->\n\n<!-- hub:brew v1 -->\nb\n<!-- /hub:brew -->\n', /line 7: the block hub:brew again; it is already at line 3/)
  // Inline code of three backticks on its own line opens no fence.
  assert.ok(connect('# G\n\n```example```\n', common, channel).text.includes('<!-- hub:skills v1 -->'))
  // Markers inside a code block are text; a closed fence is fine.
  assert.ok(connect('## Release\n\n```md\n<!-- hub:brew v1 -->\n```\n', common, channel).text.includes('<!-- hub:skills v1 -->'))
  // connect.mjs writes neither AGENTS.md nor the workflow.
  const repo = mkdtempSync(join(tmpdir(), 'connect-'))
  writeFileSync(join(repo, 'AGENTS.md'), '# G\r\n')
  assert.throws(() => run({ repo, tool: 'x', skills: '', hub: 'octolab/skills', repository: 'acme/x', dryRun: false }, () => {}), /carriage return.*nothing written/)
  assert.equal(readFileSync(join(repo, 'AGENTS.md'), 'utf8'), '# G\r\n')
  assert.ok(!existsSync(join(repo, '.github')))
})

test('four skills in any order give one file, byte for byte', () => {
  const sources = ['', '# Agent guide\n\n## Releasing\n\n1. Tag.\n', '# Guide\n\nNo release section.', '# G\n\n### Before a release\n\n- og.png\n\n## Next\n']
  for (const source of sources) {
    const results = new Set(permutations(Object.keys(SKILLS)).map((order) => order.reduce((text, name) => SKILLS[name](text), source)))
    assert.equal(results.size, 1, JSON.stringify(source))
    const [result] = results
    const markers = result.split('\n').filter((l) => /^<!-- hub:/.test(l))
    assert.deepEqual(markers, ['presentation v1', 'brew v1', 'install v1', 'skills v1', 'vanity v1'].map((c) => `<!-- hub:${c} -->`))
    for (const name of Object.keys(SKILLS)) assert.equal(SKILLS[name](result), result, `${name} after all`)
  }
})

test('insert refuses a block without its markers', () => {
  assert.throws(() => parseBlock('### No markers\n'), /a block starts with/)
  assert.equal(insert('', common).text.split('\n').filter((l) => l.startsWith('<!-- hub:')).length, 1)
})

test('the skill skills-action passes the contract of the hub at the version of the package', async () => {
  const { checkSkill, VERSION } = await import('../scripts/lib.mjs')
  const { readTree } = await import('../scripts/source.mjs')
  const { skillMeta } = await import('../scripts/record.mjs')
  const files = readTree(fileURLToPath(new URL('../skills/skills-action', import.meta.url)))
  const { errors, frontmatter } = checkSkill('skills-action', files)
  assert.deepEqual(errors, [])
  assert.equal(frontmatter.metadata.version, VERSION)
  const meta = skillMeta(files, 0)
  assert.deepEqual(meta.warnings, [])
  assert.deepEqual(meta.platforms, ['macos', 'linux', 'windows'])
  assert.match(frontmatter.metadata['tool-version-range'], new RegExp(`^>=${VERSION.replaceAll('.', '\\.')} <`))
})

test('the admission command keeps the value of PUB_SKILLS in a variable and writes no file', () => {
  const out = []
  run({ repo: mkdtempSync(join(tmpdir(), 'connect-')), tool: 'x', skills: '', hub: 'octolab/skills', repository: 'acme/x', dryRun: true }, (s) => out.push(s))
  const text = out.join('')
  assert.doesNotMatch(text, /gate\.json|>\s*\S+\.json/)
  // The gate admits the repository by its id, with its owner/repo for people: no names.
  assert.match(text, /admits this repository in PUB_SKILLS, by its id; one admission covers everything it publishes there/)
  assert.match(text, /id=\$\(gh api repos\/acme\/x -q \.id\) && /)
  assert.match(text, /jq -ce --arg id "\$id" --arg r acme\/x 'if type == "object" and all\(to_entries\[\]; \(\.key \| test\("\^\[1-9\]\[0-9\]\*\$"\)\) and \(\.value \| type == "string"\)\) then \. \+ \{\(\$id\): \$r\} else error\("PUB_SKILLS is not in the form \{\\"<repository id>\\": \\"owner\/repo\\"\}"\) end'\)/)
  // PATCH keeps the sharing; the variable is created, for the hub alone, only when the organization has none.
  assert.match(text, /gh api -X PATCH orgs\/octolab\/actions\/variables\/PUB_SKILLS -f value="\$v" >\/dev\/null; else gh api orgs\/octolab\/actions\/variables\/PUB_SKILLS 2>&1 >\/dev\/null \| grep -q 'HTTP 404' && /)
  assert.match(text, /gh variable set PUB_SKILLS --org octolab --visibility selected --repos skills --body "\$v"; fi && gh variable get PUB_SKILLS --org octolab \| jq -e --arg id "\$id" '\.\[\$id\] != null' >\/dev\/null/)
  assert.doesNotMatch(text, /taken|another repository/)
})

test('the skill and publish print the same admission command', async () => {
  const { admission: fromPublish } = await import('../scripts/publish.mjs')
  const { admission: fromSkill } = await import('../skills/skills-action/scripts/connect.mjs')
  assert.equal(fromSkill('octolab/skills', 'acme/a'), fromPublish('octolab/skills', 'acme/a'))
})

test('connect refuses names and repositories that could break the printed commands', () => {
  const repo = mkdtempSync(join(tmpdir(), 'connect-'))
  const base = { repo, skills: '', hub: 'octolab/skills', repository: 'acme/x', dryRun: true }
  assert.throws(() => run({ ...base, tool: "x' ); printf INJECTED; #" }, () => {}), /not a skill name/)
  assert.throws(() => run({ ...base, tool: 'x', skills: 'cli cli' }, () => {}), /duplicate name/)
  assert.throws(() => run({ ...base, tool: 'x', skills: 'ok $(id)' }, () => {}), /\$\(id\): not a skill name/)
  assert.throws(() => run({ ...base, tool: 'x', hub: "octolab/skills'; id; '" }, () => {}), /--hub: .* is not owner\/name/)
  // The skill names no showcase of its own: --hub is required.
  for (const hub of [undefined, null, '']) assert.throws(() => run({ ...base, tool: 'x', hub }, () => {}), /--hub: name the hub, owner\/name of the showcase repository/)
  assert.throws(() => run({ ...base, tool: 'x', repository: 'acme/x;id' }, () => {}), /repository: .* is not owner\/name/)
  // A directory name is a tool name only when it is one.
  const odd = join(mkdtempSync(join(tmpdir(), 'connect-')), "it's")
  mkdirSync(odd)
  assert.throws(() => run({ ...base, repo: odd, tool: null }, () => {}), /not a skill name.*--tool/)
})

test('blank lines at the end are kept, one is added only when there is none', () => {
  const { common, channel } = blocks()
  const head = (src) => connect(src, common, channel).text.split('## Before a release')[0]
  assert.equal(head('# G\n\nNo section.\n\n\n'), '# G\n\nNo section.\n\n\n')
  assert.equal(head('# G\n\nNo section.\n\n'), '# G\n\nNo section.\n\n')
  assert.equal(head('# G\n\nNo section.\n'), '# G\n\nNo section.\n\n')
  assert.equal(head('# G\n\nNo section.'), '# G\n\nNo section.\n\n')
  assert.equal(head(''), '')
  // A line of spaces is not empty: one empty line is added after it (the four skills agree on bytes).
  assert.equal(head('# G\n\nNo section.\n   \n'), '# G\n\nNo section.\n   \n\n')
})

// The workflows of the hub layout.

const ASSETS = (name) => readFileSync(new URL(`../skills/skills-action/assets/${name}`, import.meta.url), 'utf8')

const repoWith = (files) => {
  const repo = mkdtempSync(join(tmpdir(), 'connect-'))
  mkdirSync(join(repo, '.github', 'workflows'), { recursive: true })
  mkdirSync(join(repo, '.git'))
  writeFileSync(join(repo, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:acme/mytool.git\n')
  for (const [f, t] of Object.entries(files)) writeFileSync(join(repo, f), t)
  return repo
}
const wfText = (repo, f) => readFileSync(join(repo, '.github', 'workflows', f), 'utf8')
const connectOnce = (repo, extra = {}) => {
  let out = ''
  run({ repo, tool: 'mytool', skills: 'mytool helper', hub: 'octolab/skills', repository: null, dryRun: false, ...extra }, (s) => { out += s })
  return out
}

const RELEASE = 'name: CD\non:\n  push:\n    tags: [ \'v*\' ]\n  workflow_dispatch:\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: goreleaser/goreleaser-action@v7\n  notify:\n    needs: release\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo done\n'
const CI = 'name: CI\non:\n  pull_request:\n  push:\n    branches: [ main ]\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: make test\n\n'

test('reconnecting preserves the stable release guard and follows the first skill', (t) => {
  const repo = repoWith({ '.github/workflows/ci.yml': CI })
  connectOnce(repo)
  const file = join(repo, '.github/workflows/ci.yml')
  const plain = wfText(repo, 'ci.yml')
  const guard = (name) => ASSETS('stable-check.step.yml').replace('__PRIMARY__', name)
  const condition = "        if: ${{ !cancelled() && steps.skills-check.outputs.enabled == 'true' }}"
  const step = '      - name: Check skills\n'
  writeFileSync(file, plain.replace(step + '        if: ${{ !cancelled() }}', () => guard('mytool') + step + condition))
  for (const skills of ['cli review release contribute', 'reminders sync', '']) {
    connectOnce(repo, { skills })
    const ci = wfText(repo, 'ci.yml')
    assert.ok(ci.includes(guard(skills.split(' ')[0] || 'mytool') + step + condition))
    assert.match(connectOnce(repo, { skills }), /nothing to change/)
  }
  lint(t, repo)
  const before = wfText(repo, 'cd.hub.yml')
  writeFileSync(file, wfText(repo, 'ci.yml').replace('enabled=true', 'enabled=false'))
  assert.throws(() => connectOnce(repo), /review the custom prerelease check by hand.*nothing written/)
  assert.equal(wfText(repo, 'cd.hub.yml'), before)
})

test('connect writes cd.hub.yml from the skeleton, the job hub after the release job and hub-check at the end of CI', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  mkdirSync(join(repo, 'skills', 'mytool'), { recursive: true })
  const out = connectOnce(repo, { embedded: 'true', platforms: 'macos linux' })
  const hub = wfText(repo, 'cd.hub.yml')
  assert.ok(hub.startsWith(ASSETS('cd.hub.yml').split('# hub:links begin')[0]))
  assert.match(hub, /      # hub:links begin\n      # hub:link:skills v1\n      - name: Link skills\n[\s\S]*          link-file: \.hub-links\/skills\.json\n          catalog-repository: octolab\/skills\n          tool: mytool\n          skills: mytool helper\n      # \/hub:link:skills\n      # hub:links end\n/)
  assert.match(hub, /  # hub:publish begin\n  # hub:publish:skills v1\n  skills:\n[\s\S]*          links: \$\{\{ needs\.links\.outputs\.links \}\}\n[\s\S]*          platforms: macos linux\n          embedded: 'true'\n  # \/hub:publish:skills\n  # hub:publish end\n/)
  assert.doesNotMatch(hub, /permission-[a-z]+:|__[A-Z_]+__/)
  // The job hub is the last of jobs:, with the tag condition; the text before it is unchanged.
  assert.equal(wfText(repo, 'cd.yml'), RELEASE + '\n' + ASSETS('hub.job.yml').replaceAll('__JOB__', 'release'))
  assert.match(wfText(repo, 'cd.yml'), /needs\.release\.result == 'success' && startsWith\(github\.ref, 'refs\/tags\/'\)/)
  // hub-check after the last job, the blank line at the end kept.
  const ci = wfText(repo, 'ci.yml')
  // At the end of jobs:, one empty line before it; the file ends with one line feed.
  assert.ok(ci.startsWith(CI.trimEnd() + '\n\n  hub-check:\n'))
  assert.ok(ci.endsWith('      # /hub:check:skills\n      # hub:check end\n'))
  assert.ok(!ci.endsWith('\n\n'))
  assert.match(ci, /      - name: Check skills\n        if: \$\{\{ !cancelled\(\) \}\}\n/)
  assert.doesNotMatch(ci, /continue-on-error/)
  assert.match(out, /The job skills of cd\.hub\.yml mints the hub's token with the GitHub App/)
  // One admission of the repository, whatever its tools and skills: the gate holds no names.
  assert.match(out, /admits this repository in PUB_SKILLS, by its id/)
  assert.doesNotMatch(out, /admits mytool|helper.*PUB_SKILLS/)
  // Again: nothing changes.
  const before = ['cd.hub.yml', 'cd.yml', 'ci.yml'].map((f) => wfText(repo, f))
  assert.match(connectOnce(repo, { embedded: 'true', platforms: 'macos linux' }), /nothing to change/)
  assert.deepEqual(['cd.hub.yml', 'cd.yml', 'ci.yml'].map((f) => wfText(repo, f)), before)
})

test('no release workflow: the minimal cd.yml; no CI on pull requests: ci.hub.yml', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n' })
  const out = connectOnce(repo)
  assert.equal(wfText(repo, 'cd.yml'), ASSETS('cd.yml'))
  assert.match(out, /note: \.github\/workflows\/cd\.yml: no release workflow; written: on a push of v\* tags, the job release makes the GitHub release/)
  // The job release makes the release, with the only write permission; hub runs after it.
  const cd = parseWorkflow(wfText(repo, 'cd.yml'))
  assert.deepEqual(cd.jobs.map((j) => j.id), ['release', 'hub'])
  const text = wfText(repo, 'cd.yml')
  assert.match(text, /^permissions:\n  contents: read\n/m)
  assert.match(text, /  release:\n[\s\S]*    permissions:\n      contents: write\n[\s\S]*gh release create "\$TAG" --verify-tag --notes-from-tag\n/)
  assert.match(text, /gh release view "\$TAG" >/)
  // --notes-from-tag reads the local tag (gh refuses it with --repo): the job
  // checks out the whole history, so the tag keeps its annotation
  assert.doesNotMatch(text, /--repo/)
  assert.match(text, /  release:\n[\s\S]*uses: actions\/checkout@[0-9a-f]{40} # v\d+\.\d+\.\d+\n        with:\n          fetch-depth: 0\n          persist-credentials: false\n[\s\S]*  hub:/)
  assert.match(text, /  hub:\n    needs: \[ release \]\n    uses: \.\/\.github\/workflows\/cd\.hub\.yml\n/)
  assert.doesNotMatch(/        run: \|\n((?: {10}.*\n)+)/.exec(text)[1], /\$\{\{/)
  // A second connect knows it as the release workflow with its job hub: nothing changes.
  const before = ['cd.hub.yml', 'cd.yml', 'ci.hub.yml'].map((f) => wfText(repo, f))
  assert.match(connectOnce(repo), /nothing to change/)
  assert.deepEqual(['cd.hub.yml', 'cd.yml', 'ci.hub.yml'].map((f) => wfText(repo, f)), before)
  const ci = wfText(repo, 'ci.hub.yml')
  assert.ok(ci.startsWith(ASSETS('ci.hub.yml').split('      # hub:check end')[0]))
  // check uses event-file and omits catalog-repository (zero-network check)
  assert.match(ci, /# hub:check:skills v1\n[\s\S]*          command: check\n          event-file: \$\{\{ github\.event_path \}\}\n          tool: mytool\n[\s\S]*# \/hub:check:skills\n      # hub:check end\n$/)
  assert.doesNotMatch(ci, /catalog-repository/)
})

test('the areas of other channels stay; ours goes in the order of the channels; a newer one is left', () => {
  const brew = { link: '      # hub:link:brew v1\n      - name: Link brew\n        run: true\n      # /hub:link:brew\n', publish: '  # hub:publish:brew v1\n  brew:\n    runs-on: x\n    steps: [ { run: true } ]\n  # /hub:publish:brew\n' }
  const vanity = { link: '      # hub:link:vanity v1\n      - name: Link vanity\n        run: true\n      # /hub:link:vanity\n', publish: '  # hub:publish:vanity v1\n  vanity:\n    runs-on: x\n    steps: [ { run: true } ]\n  # /hub:publish:vanity\n' }
  const ours = { link: '      # hub:link:skills v1\n      - name: Link skills\n        run: true\n      # /hub:link:skills\n', publish: '  # hub:publish:skills v1\n  skills:\n    runs-on: x\n    steps: [ { run: true } ]\n  # /hub:publish:skills\n' }
  const orders = permutations([brew, vanity, ours]).map((o) => o.reduce((t, a) => cdHub(t, a).text, null))
  assert.equal(new Set(orders).size, 1)
  const [all] = orders
  const marks = all.split('\n').filter((l) => /# hub:(link|publish):/.test(l)).map((l) => l.trim())
  assert.deepEqual(marks, ['# hub:link:brew v1', '# hub:link:skills v1', '# hub:link:vanity v1', '# hub:publish:brew v1', '# hub:publish:skills v1', '# hub:publish:vanity v1'])
  // A newer area of ours is left with a note; an older one or one edited by hand is replaced with a diff.
  const newer = all.replace('# hub:link:skills v1', '# hub:link:skills v2')
  const n = cdHub(newer, ours)
  assert.equal(n.text, newer)
  assert.match(n.notes.join('\n'), /v2, newer than this skill's v1; left as it is/)
  const edited = all.replace('        run: true\n      # /hub:link:skills', '        run: false\n      # /hub:link:skills')
  const e = cdHub(edited, ours)
  assert.equal(e.text, all)
  assert.match(e.notes.join('\n'), /the area of skills replaced:\n-         run: false\n\+         run: true/)
})

test('a broken pair or an area twice is a refusal, and no file is written', () => {
  const skeleton = ASSETS('cd.hub.yml')
  const cases = [
    [skeleton.replace('      # hub:links end\n', ''), /hub:links begin \/ end are not one pair/],
    [skeleton.replace('      # hub:links end\n', '      # hub:link:brew v1\n      # hub:links end\n'), /hub:link:brew is not closed/],
    [skeleton.replace('      # hub:links end\n', '      # hub:link:brew v1\n      # /hub:link:brew\n      # hub:link:brew v1\n      # /hub:link:brew\n      # hub:links end\n'), /the area of brew twice/],
    [skeleton.replace('  # hub:publish end\n', '  # /hub:publish:brew\n  # hub:publish end\n'), /closes no area/],
  ]
  for (const [text, re] of cases) {
    assert.throws(() => cdHub(text, { link: ASSETS('link.region.yml'), publish: ASSETS('publish.region.yml') }), (err) => err instanceof Refusal && re.test(err.message))
    const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.hub.yml': text, '.github/workflows/ci.yml': CI })
    assert.throws(() => connectOnce(repo), /nothing written/)
    assert.equal(readFileSync(join(repo, 'AGENTS.md'), 'utf8'), '# G\n')
    assert.equal(wfText(repo, 'ci.yml'), CI)
    assert.equal(wfText(repo, 'cd.hub.yml'), text)
  }
  // A job hub-check without the pair: refused too.
  assert.throws(() => checkJob('jobs:\n  hub-check:\n    runs-on: x\n', '      # hub:check:skills v1\n      # /hub:check:skills\n', 'ci.yml'), /has no markers # hub:check begin \/ end/)
  assert.equal(areasOf(['a'], 'links', 'f'), null)
})

test('a key after jobs: gets one empty line after the added job', () => {
  const r = checkJob('on: push\njobs:\n  a:\n    runs-on: x\n\n\nenv:\n  A: 1\n', '      # hub:check:skills v1\n      # /hub:check:skills\n', 'ci.yml')
  assert.match(r.text, /^on: push\njobs:\n  a:\n    runs-on: x\n\n  hub-check:\n[\s\S]*      # hub:check end\n\nenv:\n  A: 1\n$/)
})

test('one workflow that releases on tags and runs on pull requests gets both jobs', () => {
  const both = 'on:\n  pull_request:\n  push:\n    tags: [ v* ]\njobs:\n  release:\n    runs-on: x\n    steps:\n      - uses: goreleaser/goreleaser-action@v7\n'
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': both })
  connectOnce(repo)
  const text = wfText(repo, 'cd.yml')
  assert.match(text, /\n  hub:\n[\s\S]*\n  hub-check:\n/)
  assert.ok(!existsSync(join(repo, '.github', 'workflows', 'ci.hub.yml')))
  assert.match(connectOnce(repo), /nothing to change/)
})

test('the job hub is known by its name, and a release job not found is said, not guessed', () => {
  const withHub = RELEASE + '  hub:\n    uses: ./.github/workflows/cd.hub.yml\n'
  assert.equal(hubJob(withHub, 'release', 'cd.yml').changed, false)
  const two = 'on:\n  push:\n    tags: [ v* ]\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: gh release create "$T"\n  b:\n    runs-on: x\n    steps:\n      - uses: softprops/action-gh-release@v2\n'
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': two, '.github/workflows/ci.yml': CI })
  const out = connectOnce(repo)
  assert.match(out, /the job that makes the release is not one in cd\.yml; nothing written/)
  assert.equal(wfText(repo, 'cd.yml'), two)
})

test('a workflow of the old layout that calls the action is named, not changed', () => {
  const old = 'on:\n  push:\n    tags: [ v* ]\njobs:\n  release:\n    runs-on: x\n    steps:\n      - uses: goreleaser/goreleaser-action@v7\n      - uses: octomation/skills-action@v0.2.0\n        with:\n          command: publish\n'
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': old, '.github/workflows/ci.yml': CI })
  const out = connectOnce(repo)
  assert.match(out, /cd\.yml calls octomation\/skills-action outside cd\.hub\.yml and the job hub-check/)
  assert.ok(wfText(repo, 'cd.yml').startsWith(old))
})

test('the repository of the action itself calls it by ./ in its areas, by its worktree origin too', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n', 'action.yml': 'name: x\n', '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  // A worktree: .git is a file, the origin is in the config of the common dir.
  const common = mkdtempSync(join(tmpdir(), 'connect-git-'))
  mkdirSync(join(common, 'worktrees', 'w'), { recursive: true })
  writeFileSync(join(common, 'config'), '[remote "origin"]\n\turl = https://github.com/octomation/skills-action.git\n')
  writeFileSync(join(common, 'worktrees', 'w', 'commondir'), '../..\n')
  rmSync(join(repo, '.git'), { recursive: true })
  writeFileSync(join(repo, '.git'), `gitdir: ${join(common, 'worktrees', 'w')}\n`)
  const out = connectOnce(repo, { tool: 'skills-action', skills: '' })
  assert.match(out, /the repository of octomation\/skills-action itself: its areas call the action by \.\//)
  const texts = [wfText(repo, 'cd.hub.yml'), wfText(repo, 'ci.yml')]
  for (const t of texts) {
    assert.doesNotMatch(t, /octomation\/skills-action@/)
    assert.match(t, /        uses: \.\/\n        with:\n          command: (link|check)\n/)
  }
  assert.equal(texts[0].match(/uses: \.\/\n/g).length, 2)
  assert.match(connectOnce(repo, { tool: 'skills-action', skills: '' }), /nothing to change/)
  // Without action.yml, or under another name, the pin stays.
  const other = repoWith({ 'AGENTS.md': '# G\n', 'action.yml': 'name: x\n' })
  connectOnce(other, { repository: 'acme/skills-action' })
  assert.match(wfText(other, 'cd.hub.yml'), new RegExp(`uses: octomation/skills-action@${SHA} # v${VERSION}\\n`))
  const fork = repoWith({ 'AGENTS.md': '# G\n' })
  connectOnce(fork, { repository: 'octomation/skills-action' })
  assert.doesNotMatch(wfText(fork, 'cd.hub.yml'), /uses: \.\//)
})

test('the pin of the action: the commit of an annotated or a lightweight tag, none without the tag', () => {
  const v = '1.2.3'
  const tagObject = 'a'.repeat(40)
  const commit = 'b'.repeat(40)
  assert.equal(commitOf(`${tagObject}\trefs/tags/v${v}\n${commit}\trefs/tags/v${v}^{}\n`, v), commit)
  assert.equal(commitOf(`${commit}\trefs/tags/v${v}\n`, v), commit)
  assert.equal(commitOf('', v), null)
  assert.equal(commitOf(null, v), null)
  assert.equal(commitOf(`${commit}\trefs/tags/v${v}.1\n`, v), null)
  assert.deepEqual(pinOf([], v, () => `${tagObject}\trefs/tags/v${v}\n${commit}\trefs/tags/v${v}^{}\n`), { pin: `@${commit} # v${v}` })
  const offline = pinOf([], v, () => null)
  assert.equal(offline.pin, `@v${v} # pin: sha after release`)
  assert.match(offline.note, /pinned by the tag/)
})

test('a pin of the same version in the workflows is kept and nothing is asked; another version is resolved', () => {
  const held = 'd'.repeat(40)
  let asked = 0
  const list = () => { asked++; return TAG_LISTING }
  const text = `      - uses: octomation/skills-action@${held} # v${VERSION}\n`
  assert.deepEqual(pinOf([text], VERSION, list), { pin: `@${held} # v${VERSION}` })
  assert.equal(asked, 0)
  assert.deepEqual(pinOf([`      - uses: octomation/skills-action@${held} # v0.0.1\n`], VERSION, list), { pin: `@${SHA} # v${VERSION}` })
  assert.equal(asked, 1)
  // Two different commits for one version: a refusal, neither is overwritten.
  assert.throws(() => pinOf([text, text.replace(held, 'e'.repeat(40))], VERSION, list), /more than one commit/)
  // Only a step of this action counts: not a fork, not a comment.
  const other = [`      - uses: my-octomation/skills-action@${held} # v${VERSION}\n`, `      # uses: octomation/skills-action@${held} # v${VERSION}\n`]
  assert.deepEqual(pinOf(other, VERSION, list), { pin: `@${SHA} # v${VERSION}` })
  assert.deepEqual(pinOf([`    uses: octomation/skills-action@${held} # v${VERSION}\n`], VERSION, list), { pin: `@${held} # v${VERSION}` })
})

test('two commits for one version in the workflows: a refusal, no file written', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  connectOnce(repo)
  const ci = wfText(repo, 'ci.yml').replaceAll(SHA, 'e'.repeat(40))
  writeFileSync(join(repo, '.github', 'workflows', 'ci.yml'), ci)
  const before = ['cd.hub.yml', 'ci.yml', 'cd.yml'].map((f) => wfText(repo, f))
  assert.throws(() => connectOnce(repo, { lsRemote: () => null }), /more than one commit.*nothing written/)
  assert.deepEqual(['cd.hub.yml', 'ci.yml', 'cd.yml'].map((f) => wfText(repo, f)), before)
})

test('connect pins by the commit, keeps a SHA set by hand, and offline pins the tag until run again', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  connectOnce(repo)
  const files = ['cd.hub.yml', 'ci.yml']
  for (const f of files) {
    assert.doesNotMatch(wfText(repo, f), /octomation\/skills-action@v\d/)
    assert.match(wfText(repo, f), new RegExp(`uses: octomation/skills-action@${SHA} # v${VERSION}\\n`))
  }
  assert.equal(wfText(repo, 'cd.hub.yml').split(`@${SHA} # v${VERSION}`).length - 1, 2)
  // A SHA of the same version set by hand stays, with no network.
  const hand = 'f'.repeat(40)
  for (const f of files) writeFileSync(join(repo, '.github', 'workflows', f), wfText(repo, f).replaceAll(SHA, hand))
  const before = files.map((f) => wfText(repo, f))
  assert.match(connectOnce(repo, { lsRemote: () => { throw new Error('no network expected') } }), /nothing to change/)
  assert.deepEqual(files.map((f) => wfText(repo, f)), before)
  // Offline on a fresh repository: the tag, a note; the next run with network pins the commit.
  const fresh = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/ci.yml': CI })
  const out = connectOnce(fresh, { lsRemote: () => null })
  assert.match(out, /pinned by the tag/)
  assert.match(wfText(fresh, 'cd.hub.yml'), new RegExp(`uses: octomation/skills-action@v${VERSION.replaceAll('.', '\\.')} # pin: sha after release\\n`))
  assert.doesNotMatch(wfText(fresh, 'cd.hub.yml'), new RegExp(`skills-action@v${VERSION.replaceAll('.', '\\.')}\\n`), 'never a bare tag')
  connectOnce(fresh)
  assert.match(wfText(fresh, 'cd.hub.yml'), new RegExp(`uses: octomation/skills-action@${SHA} # v${VERSION}\\n`))
  assert.match(connectOnce(fresh), /nothing to change/)
})

test('no SHA is written in the skill: its templates name the version only', () => {
  const dir = new URL('../skills/skills-action/', import.meta.url)
  const texts = ['assets/link.region.yml', 'assets/publish.region.yml', 'assets/check.region.yml', 'scripts/connect.mjs', 'scripts/revoke.mjs', 'SKILL.md'].map((f) => readFileSync(new URL(f, dir), 'utf8'))
  for (const t of texts) assert.doesNotMatch(t, /octomation\/skills-action@[0-9a-f]{7,}/)
  for (const f of ['link', 'publish', 'check']) assert.match(ASSETS(`${f}.region.yml`), new RegExp(`uses: octomation/skills-action@v${VERSION.replaceAll('.', '\\.')}\\n`))
})

test('the inputs of the channel go into the files only as plain values', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n' })
  const base = { repo, tool: 'x', skills: '', hub: 'octolab/skills', repository: 'acme/x', dryRun: true }
  assert.throws(() => run({ ...base, guide: 'http://x.org' }, () => {}), /--guide: an https URL/)
  assert.throws(() => run({ ...base, platforms: 'macos; id' }, () => {}), /--platforms/)
  assert.throws(() => run({ ...base, embedded: 'yes' }, () => {}), /--embedded: true or false/)
  assert.throws(() => run({ ...base, binary: 'a b' }, () => {}), /--binary/)
})

test('connect writes only declared binary agents, in check and publish but never link', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  const opts = { embedded: 'true', binaryAgents: 'codex claude-code' }
  const text = connectOnce(repo, opts)
  assert.match(text, /--binary-agents "codex claude-code"/)
  assert.match(wfText(repo, 'ci.yml'), /binary-agents: codex claude-code/)
  const hub = wfText(repo, 'cd.hub.yml')
  assert.match(hub.split('# hub:publish:skills v1')[1], /binary-agents: codex claude-code/)
  assert.doesNotMatch(hub.split('# hub:publish:skills v1')[0], /binary-agents/)
  assert.match(connectOnce(repo, opts), /nothing to change/)
  assert.throws(() => connectOnce(repo, { binaryAgents: 'codex' }), /requires --embedded/)
  for (const binaryAgents of ['codex codex', 'bad', 'codex $(id)']) {
    assert.throws(() => connectOnce(repo, { ...opts, binaryAgents }), /--binary-agents/)
  }
})

test('the workflow reader: triggers in list form, quoted keys, run blocks', () => {
  assert.deepEqual(parseWorkflow('"on": [push, pull_request]\njobs: {}\n').on, ['push', 'pull_request'])
  const w = parseWorkflow('on: push\njobs:\n  r:\n    runs-on: x\n    steps:\n      - run: |\n          gh release create "$T"\n')
  assert.match(w.jobs[0].steps[0].run, /gh release create/)
})

test('the check command connect prints carries the options of the connection', () => {
  const repo = repoWith({ 'AGENTS.md': '# G\n' })
  const line = (out) => out.split('\n').find((l) => l.includes('octolab-skills.mjs check'))
  const all = connectOnce(repo, { dryRun: true, platforms: 'macos  linux', embedded: 'true', binary: 'mytool', mcp: 'true', guide: 'https://mytool.example.org/docs/?a=1&b=$x' })
  assert.equal(line(all), `  gh api repos/acme/mytool | node <skills-action>/bin/octolab-skills.mjs check --path ${JSON.stringify(repo)} --tool mytool --skills "mytool helper" --platforms "macos linux" --embedded true --binary mytool --mcp true --guide 'https://mytool.example.org/docs/?a=1&b=$x' --repository acme/mytool --repository-file -`)
  // false is the default and is left out; --repository given wins over origin; no --hub flag.
  const plain = connectOnce(repo, { dryRun: true, skills: '', embedded: 'false', mcp: 'false', repository: 'acme/other', hub: 'acme/skills' })
  assert.equal(line(plain), `  gh api repos/acme/other | node <skills-action>/bin/octolab-skills.mjs check --path ${JSON.stringify(repo)} --tool mytool --repository acme/other --repository-file -`)
})

test('the area Check skills of v0.5.0 drops catalog-repository and gains event-file, in place, once', () => {
  const v050 = '      # hub:check:skills v1\n      - name: Check skills\n        if: ${{ !cancelled() }}\n        uses: octomation/skills-action@v0.5.0\n        with:\n          command: check\n          catalog-repository: octolab/skills\n          tool: mytool\n      # /hub:check:skills\n'
  const ci = `on: pull_request\njobs:\n  hub-check:\n    runs-on: x\n    steps:\n      # hub:check begin\n${v050}      # hub:check end\n`
  const next = ASSETS('check.region.yml').replace('__INPUTS__', '          tool: mytool\n')
  assert.match(next, /          command: check\n          event-file: \$\{\{ github\.event_path \}\}\n          tool: mytool\n/)
  const r = checkJob(ci, next, 'ci.yml')
  assert.ok(r.text.includes(next), r.text)
  assert.match(r.notes.join('\n'), /the area of skills replaced:[\s\S]*-           catalog-repository: octolab\/skills[\s\S]*\+           event-file: \$\{\{ github\.event_path \}\}/)
  assert.equal(checkJob(r.text, next, 'ci.yml').changed, false)
})

test('cd.hub.yml: the step that merged the links into an object becomes the one that gathers them into an array; another form is refused', () => {
  const skeleton = ASSETS('cd.hub.yml')
  const merge = /      - name: Merge the links\n        id: merge\n        run: \|\n          shopt -s nullglob\n          files=\(\.hub-links\/\*\.json\)\n          links='\[\]'\n          if \(\(\$\{#files\[@\]\}\)\); then links="\$\(jq -c -s '\.' "\$\{files\[@\]\}"\)"; fi\n          echo "links=\$\{links\}" >> "\$\{GITHUB_OUTPUT\}"\n/
  assert.match(skeleton, merge)
  // The repository's own cd.hub.yml has the same step.
  assert.match(readFileSync(fileURLToPath(new URL('../.github/workflows/cd.hub.yml', import.meta.url)), 'utf8'), merge)
  const old = skeleton.replace(merge, `      - id: merge\n        name: Merge the links\n        run: |\n          mkdir -p .hub-links\n          links=$(jq -cn 'reduce inputs as $l ({}; . + {(input_filename | split("/")[-1] | rtrimstr(".json")): $l})' .hub-links/*.json 2>/dev/null || echo '{}')\n          echo "links=$links" >> "$GITHUB_OUTPUT"\n`)
  assert.notEqual(old, skeleton)
  const empty = { link: '      # hub:link:skills v1\n      # /hub:link:skills\n', publish: '  # hub:publish:skills v1\n  # /hub:publish:skills\n' }
  const r = cdHub(old, empty)
  assert.ok(r.changed)
  assert.match(r.text, merge)
  assert.doesNotMatch(r.text, /reduce inputs/)
  assert.match(r.notes.join('\n'), /cd\.hub\.yml:\d+: the step id: merge gathered the links into an object by channel; replaced/)
  // Again: nothing to change in the step.
  assert.deepEqual(cdHub(r.text, empty).notes.filter((n) => n.includes('id: merge')), [])
  // A step of another form, or none, is a refusal: publish would refuse what it gives.
  const hand = skeleton.replace(merge, `      - id: merge\n        run: echo "links={}" >> "$GITHUB_OUTPUT"\n`)
  assert.throws(() => cdHub(hand, empty), (err) => err instanceof Refusal && /cd\.hub\.yml:\d+: the step id: merge is not the one of the skeleton/.test(err.message))
  assert.throws(() => cdHub(skeleton.replace(merge, ''), empty), /no step id: merge in the job links/)
  // A step id: merge of another job before the links is not this one.
  assert.throws(() => cdHub(skeleton.replace('jobs:\n', 'jobs:\n  other:\n    runs-on: x\n    steps:\n      - id: merge\n        run: true\n').replace(merge, ''), empty), /no step id: merge in the job links/)
  // A comment inside the old step at the level of its dash stays inside it.
  const commented = old.replace("        name: Merge the links\n        run: |\n          mkdir", "        name: Merge the links\n      # a note\n        run: |\n          mkdir")
  assert.notEqual(commented, old)
  const c = cdHub(commented, empty)
  assert.match(c.text, merge)
  assert.doesNotMatch(c.text, /reduce inputs|mkdir -p \.hub-links|a note/)
})

test('the admission command runs: it adds the pair to a gate of the form, creates a missing one, and writes nothing to another form', async (t) => {
  const { admission } = await import('../skills/skills-action/scripts/connect.mjs')
  const cmd = admission('octolab/skills', 'acme/x')
  const ids = { 'acme/x': 42 }
  const good = withFakeGh(cmd, '{"7":"acme/y"}', ids)
  if (good === null) return t.skip('no jq or bash on PATH')
  assert.equal(good.status, 0, good.stderr)
  assert.deepEqual(JSON.parse(good.value), { 7: 'acme/y', 42: 'acme/x' })
  const first = withFakeGh(cmd, null, ids)
  assert.equal(first.status, 0, first.stderr)
  assert.deepEqual(JSON.parse(first.value), { 42: 'acme/x' })
  for (const bad of ['{"x":7}', '{"7":7}', 'null', '[]', '']) {
    const res = withFakeGh(cmd, bad, ids)
    assert.notEqual(res.status, 0, bad)
    assert.equal(res.value, bad, `${bad}: the variable is left as it was`)
  }
  assert.match(withFakeGh(cmd, '{"x":7}', ids).stderr, /PUB_SKILLS is not in the form \{"<repository id>": "owner\/repo"\}/)
})

// A release workflow that dispatches with a tag and calls CI with the ref of
// the tag, and the CI it calls, as v0.4.0 connected them: the jobs hub and
// hub-check of v0.4.0 at the end.
const V040_HUB = "  hub:\n    needs: [ release ]\n    if: ${{ !cancelled() && needs.release.result == 'success' && startsWith(github.ref, 'refs/tags/') }}\n    uses: ./.github/workflows/cd.hub.yml\n    with:\n      tag: ${{ github.ref_name }}\n    secrets: inherit\n"
const V040_CHECKOUT = '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n'
const v040Check = (pin) => `  hub-check:\n    name: Hubs\n    runs-on: ubuntu-24.04\n    steps:\n${V040_CHECKOUT}      # hub:check begin\n      # hub:check:skills v1\n      - name: Check skills\n        if: \${{ !cancelled() }}\n        uses: octomation/skills-action@${pin}\n        with:\n          command: check\n          tool: mytool\n          extra-skills: helper\n      # /hub:check:skills\n      # hub:check end\n`
const DISPATCHED = "name: CD\non:\n  push:\n    tags: [ 'v*' ]\n  workflow_dispatch:\n    inputs:\n      tag:\n        description: The version tag to release.\n        type: string\n        required: true\npermissions:\n  contents: read\njobs:\n  ci:\n    uses: ./.github/workflows/ci.yml\n    with:\n      ref: refs/tags/${{ inputs.tag || github.ref_name }}\n  release:\n    needs: [ ci ]\n    runs-on: ubuntu-24.04\n    permissions:\n      contents: write\n    steps:\n      - env:\n          GH_TOKEN: ${{ github.token }}\n          TAG: ${{ inputs.tag || github.ref_name }}\n        run: gh release create \"${TAG}\" --verify-tag\n\n"
const CALLED = "name: CI\non:\n  pull_request:\n  push:\n    branches: [ main ]\n  workflow_call:\n    inputs:\n      ref:\n        description: The ref to check.\n        type: string\n        required: true\n  workflow_dispatch:\n    inputs:\n      reason:\n        type: string\n        default: manual\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with: { ref: '${{ inputs.ref }}', persist-credentials: false }\n      - run: make test\n\n"

// actionlint checks the workflows of a repository from its root; without
// it on PATH the check is skipped, never passed.
const ACTIONLINT = spawnSync('actionlint', ['-version'], { encoding: 'utf8' }).status === 0
const lint = (t, repo) => {
  if (!ACTIONLINT) return t.diagnostic('actionlint is not installed: the workflows are not linted')
  if (!existsSync(join(repo, '.git', 'HEAD'))) spawnSync('git', ['init', '-q', repo])
  const r = spawnSync('actionlint', ['-no-color', '-shellcheck=', '-pyflakes='], { cwd: repo, encoding: 'utf8' })
  assert.equal(r.status, 0, `actionlint:\n${r.stdout}${r.stderr}`)
}

test('v0.4.0 with a dispatch of the tag: the job hub publishes on it, hub-check checks the ref CI is called with, Check skills names the showcase; once', (t) => {
  // What connect of v0.4.0 wrote is updated in place by a rerun.
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': DISPATCHED + V040_HUB, '.github/workflows/ci.yml': CALLED + v040Check(`${SHA} # v${VERSION}`) })
  const out = connectOnce(repo)
  const cd = wfText(repo, 'cd.yml')
  assert.equal(cd, DISPATCHED + ASSETS('hub-dispatch.job.yml').replaceAll('__JOB__', 'release'))
  assert.match(cd, /    if: \$\{\{ !cancelled\(\) && needs\.release\.result == 'success' && \(startsWith\(github\.ref, 'refs\/tags\/'\) \|\| \(github\.event_name == 'workflow_dispatch' && inputs\.tag != ''\)\) \}\}\n/)
  assert.match(cd, /      tag: \$\{\{ inputs\.tag \|\| github\.ref_name \}\}\n/)
  assert.match(out, /cd\.yml: the job hub also runs on a dispatch with the input tag/)
  const ci = wfText(repo, 'ci.yml')
  assert.ok(ci.startsWith(CALLED), 'the text before the job hub-check stays')
  assert.match(ci, /        with:\n          ref: \$\{\{ inputs\.ref \}\}\n          persist-credentials: false\n      # hub:check begin\n/)
  assert.match(ci, /          command: check\n          event-file: \$\{\{ github\.event_path \}\}\n          tool: mytool\n/)
  assert.match(out, /ci\.yml: the checkout of the job hub-check reads the ref of the input ref:\n\+           ref: \$\{\{ inputs\.ref \}\}/)
  lint(t, repo)
  // Again: nothing changes.
  const before = ['cd.hub.yml', 'cd.yml', 'ci.yml'].map((f) => wfText(repo, f))
  assert.match(connectOnce(repo), /nothing to change/)
  assert.deepEqual(['cd.hub.yml', 'cd.yml', 'ci.yml'].map((f) => wfText(repo, f)), before)
})

test('v0.4.0 without a tag input: the jobs hub and hub-check stay as v0.4.0 wrote them, Check skills gains the event and the complete list', (t) => {
  const release = RELEASE.replace("  workflow_dispatch:\n", "  workflow_dispatch:\n    inputs:\n      reason:\n        type: string\n        default: manual\n")
  const ci = CI.replace('    branches: [ main ]\n', '    branches: [ main ]\n  workflow_dispatch:\n    inputs:\n      reason:\n        type: string\n        default: manual\n')
  const v040 = { cd: release + '\n' + V040_HUB, ci: ci.trimEnd() + '\n\n' + v040Check(`${SHA} # v${VERSION}`) }
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': v040.cd, '.github/workflows/ci.yml': v040.ci })
  const out = connectOnce(repo)
  assert.equal(wfText(repo, 'cd.yml'), v040.cd)
  assert.equal(V040_HUB, ASSETS('hub.job.yml').replaceAll('__JOB__', 'release'), 'the job hub without a tag input is the text of v0.4.0')
  assert.equal(wfText(repo, 'ci.yml'), v040.ci.replace('extra-skills: helper', 'skills: mytool helper').replace('          command: check\n', '          command: check\n          event-file: ${{ github.event_path }}\n'))
  assert.doesNotMatch(out, /job hub|checkout of the job hub-check/)
  lint(t, repo)
  assert.match(connectOnce(repo), /nothing to change/)
  // A fresh connection of such a repository writes the same jobs.
  const fresh = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': release, '.github/workflows/ci.yml': ci })
  connectOnce(fresh)
  assert.equal(wfText(fresh, 'cd.yml'), v040.cd)
  assert.match(wfText(fresh, 'ci.yml'), new RegExp(`\\n${V040_CHECKOUT.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}      # hub:check begin\\n`))
})

test('a fresh connection with a dispatch of the tag writes the job hub for it, and hub-check reads the input tag of CI', (t) => {
  const ci = CI.replace('    branches: [ main ]\n', '    branches: [ main ]\n  workflow_dispatch:\n    inputs:\n      tag:\n        type: string\n        default: \'\'\n')
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': DISPATCHED.replace('  ci:\n    uses: ./.github/workflows/ci.yml\n    with:\n      ref: refs/tags/${{ inputs.tag || github.ref_name }}\n', '').replace('    needs: [ ci ]\n', ''), '.github/workflows/ci.yml': ci })
  const out = connectOnce(repo)
  assert.match(wfText(repo, 'cd.yml'), /\n  hub:\n    needs: \[ release \]\n    if: .*inputs\.tag != ''\)\) \}\}\n[\s\S]*      tag: \$\{\{ inputs\.tag \|\| github\.ref_name \}\}\n/)
  assert.match(wfText(repo, 'ci.yml'), /          ref: \$\{\{ inputs\.tag \}\}\n          persist-credentials: false\n      # hub:check begin\n/)
  assert.match(out, /the job hub added after release/)
  lint(t, repo)
  assert.match(connectOnce(repo), /nothing to change/)
})

test('the checkout of hub-check: an input gone drops its ref, both inputs or a step by hand are left with a note', () => {
  const area = ASSETS('check.region.yml').replace('__INPUTS__', '          tool: mytool\n')
  const job = (checkout) => `on: pull_request\njobs:\n  hub-check:\n    runs-on: x\n    steps:\n${checkout}      # hub:check begin\n${area}      # hub:check end\n`
  const withRef = V040_CHECKOUT.replace('        with:\n', '        with:\n          ref: ${{ inputs.tag }}\n')
  // The workflow no longer declares the input: the ref of the event, no undeclared input.
  const gone = checkJob(job(withRef), area, 'ci.yml', null)
  assert.equal(gone.text, job(V040_CHECKOUT))
  assert.match(gone.notes.join('\n'), /reads the ref of the event:\n-           ref: \$\{\{ inputs\.tag \}\}/)
  // Another input: the ref follows it.
  assert.equal(checkJob(job(withRef), area, 'ci.yml', 'ref').text, job(withRef.replace('inputs.tag', 'inputs.ref')))
  // A checkout written by hand stays; a note when it should read an input.
  const hand = V040_CHECKOUT.replace('          persist-credentials: false\n', '          persist-credentials: false\n          fetch-depth: 0\n')
  const h = checkJob(job(hand), area, 'ci.yml', 'ref')
  assert.equal(h.text, job(hand))
  assert.match(h.notes.join('\n'), /the checkout of the job hub-check is not the one of the skeleton; left as it is: give it ref: \$\{\{ inputs\.ref \}\}/)
  assert.deepEqual(checkJob(job(hand), area, 'ci.yml', null).notes, [])
  // Both ref and tag declared: which carries the tag is not known; the ref of the event.
  const both = CALLED.replace('      reason:\n', '      tag:\n        type: string\n      reason:\n')
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/ci.yml': both })
  const out = connectOnce(repo)
  assert.match(out, /ci\.yml declares both inputs ref and tag; the checkout of the job hub-check reads the ref of the event/)
  assert.match(wfText(repo, 'ci.yml'), new RegExp(`\\n${V040_CHECKOUT.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}      # hub:check begin\\n`))
})

test('a job hub written by hand stays; with a dispatch of the tag the note says how it publishes on it', () => {
  const hand = V040_HUB.replace("startsWith(github.ref, 'refs/tags/')", "github.ref_type == 'tag'")
  const r = hubJob(DISPATCHED + hand, null, 'cd.yml', true)
  assert.equal(r.text, DISPATCHED + hand)
  assert.match(r.notes.join('\n'), /cd\.yml: the job hub is not one the skill writes; left as it is: for a dispatch with the input tag to publish/)
  assert.deepEqual(hubJob(DISPATCHED + hand, null, 'cd.yml', false).notes, [])
  // A job hub of the dispatch form in a workflow that lost its input goes back to a tag push only.
  const back = hubJob(DISPATCHED + ASSETS('hub-dispatch.job.yml').replaceAll('__JOB__', 'release'), null, 'cd.yml', false)
  assert.equal(back.text, DISPATCHED + V040_HUB)
  assert.match(back.notes.join('\n'), /the job hub runs on a tag only/)
  // The job hub keeps what follows it: another job, a comment of that job.
  const after = '  # the last job\n  last:\n    runs-on: x\n    steps:\n      - run: true\n'
  const mid = hubJob(DISPATCHED + V040_HUB + '\n' + after, null, 'cd.yml', true)
  assert.equal(mid.text, DISPATCHED + ASSETS('hub-dispatch.job.yml').replaceAll('__JOB__', 'release') + '\n' + after)
})

test('the workflow reader: the inputs of workflow_call and workflow_dispatch', () => {
  const w = parseWorkflow(CALLED)
  assert.deepEqual(w.inputs, { workflow_call: ['ref'], workflow_dispatch: ['reason'] })
  assert.deepEqual(parseWorkflow('on: [push]\njobs: {}\n').inputs, {})
  assert.deepEqual(parseWorkflow('on:\n  workflow_dispatch:\njobs: {}\n').inputs, {})
})

// The inputs of DISPATCHED and CALLED in flow style: on the line of inputs:,
// on the line of the event, in a one-line on:.
const DISPATCH_BLOCK = '  workflow_dispatch:\n    inputs:\n      tag:\n        description: The version tag to release.\n        type: string\n        required: true\n'
const CALL_BLOCK = '  workflow_call:\n    inputs:\n      ref:\n        description: The ref to check.\n        type: string\n        required: true\n'
const FLOW = {
  dispatch: (w) => w.replace(DISPATCH_BLOCK, '  workflow_dispatch:\n    inputs: {tag: {type: string, required: true}}\n'),
  dispatchEvent: (w) => w.replace(DISPATCH_BLOCK, '  workflow_dispatch: { inputs: { tag: { type: string } } }\n'),
  call: (w) => w.replace(CALL_BLOCK, '  workflow_call:\n    inputs: { ref: { type: string, required: true } } # the ref to check\n'),
  callEvent: (w) => w.replace(CALL_BLOCK, '  workflow_call: {inputs: {ref: {type: string}}}\n'),
}

test('the workflow reader: inputs in flow style are unread, with their line, never absent; block inputs as before', () => {
  for (const [name, at] of [['dispatch', 6], ['dispatchEvent', 5]]) {
    const w = parseWorkflow(FLOW[name](DISPATCHED))
    assert.deepEqual([w.inputs, w.unread], [{}, { workflow_dispatch: at }], name)
  }
  for (const [name, at] of [['call', 7], ['callEvent', 6]]) {
    const w = parseWorkflow(FLOW[name](CALLED))
    assert.deepEqual([w.inputs, w.unread], [{ workflow_dispatch: ['reason'] }, { workflow_call: at }], name)
  }
  const on = parseWorkflow("on: { push: { tags: [ 'v*' ] }, workflow_dispatch: { inputs: { tag: { type: string } } } }\njobs: {}\n")
  assert.deepEqual([on.inputs, on.unread], [{}, { workflow_dispatch: 1 }])
  // block inputs, an input in flow style under a block inputs:, and events without inputs: nothing unread
  assert.deepEqual(parseWorkflow(DISPATCHED).unread, {})
  assert.deepEqual(parseWorkflow(CALLED).unread, {})
  const inner = parseWorkflow('on:\n  workflow_dispatch:\n    inputs:\n      tag: { type: string }\njobs: {}\n')
  assert.deepEqual([inner.inputs, inner.unread], [{ workflow_dispatch: ['tag'] }, {}])
  for (const v of ['', ' {}', ' null', ' # by hand', ' { }']) assert.deepEqual(parseWorkflow(`on:\n  workflow_dispatch:${v}\n  workflow_call:\n    inputs: {}\njobs: {}\n`).unread, {}, v)
})

test('inputs in flow style: a first connection writes the jobs of v0.4.0 with a note, a rerun leaves the jobs it finds as they are', (t) => {
  const release = DISPATCHED.replace('  ci:\n    uses: ./.github/workflows/ci.yml\n    with:\n      ref: refs/tags/${{ inputs.tag || github.ref_name }}\n', '').replace('    needs: [ ci ]\n', '')
  const V040_HUB_AT = new RegExp(`\\n${V040_CHECKOUT.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}      # hub:check begin\\n`)
  for (const [d, c] of [['dispatch', 'call'], ['dispatchEvent', 'callEvent']]) {
    // first connection: the job hub of a tag push and the checkout without ref, as v0.4.0 wrote them
    const cd = FLOW[d](release)
    const ci = FLOW[c](CALLED)
    const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': cd, '.github/workflows/ci.yml': ci })
    const out = connectOnce(repo)
    assert.equal(wfText(repo, 'cd.yml'), cd + V040_HUB, d)
    assert.match(wfText(repo, 'ci.yml'), V040_HUB_AT, c)
    const cdLine = parseWorkflow(cd).unread.workflow_dispatch
    const ciLine = parseWorkflow(ci).unread.workflow_call
    assert.ok(out.includes(`.github/workflows/cd.yml:${cdLine}: the inputs of workflow_dispatch are written in flow style, which the skill does not read; the job hub runs on a tag push only`), out)
    assert.ok(out.includes(`.github/workflows/ci.yml:${ciLine}: the inputs of workflow_call or workflow_dispatch are written in flow style, which the skill does not read; the checkout of the job hub-check is left as it is`), out)
    lint(t, repo)
    assert.match(connectOnce(repo), /nothing to change/)
  }
  // a rerun after the inputs became flow mappings: the job hub of the dispatch and the checkout with ref stay
  const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/cd.yml': release, '.github/workflows/ci.yml': CALLED })
  connectOnce(repo)
  const block = { cd: wfText(repo, 'cd.yml'), ci: wfText(repo, 'ci.yml') }
  assert.match(block.cd, /      tag: \$\{\{ inputs\.tag \|\| github\.ref_name \}\}\n/)
  assert.match(block.ci, /          ref: \$\{\{ inputs\.ref \}\}\n/)
  for (const [d, c] of [['dispatch', 'call'], ['dispatchEvent', 'callEvent']]) {
    const flow = { cd: FLOW[d](block.cd), ci: FLOW[c](block.ci) }
    writeFileSync(join(repo, '.github/workflows/cd.yml'), flow.cd)
    writeFileSync(join(repo, '.github/workflows/ci.yml'), flow.ci)
    const out = connectOnce(repo)
    assert.equal(wfText(repo, 'cd.yml'), flow.cd, d)
    assert.equal(wfText(repo, 'ci.yml'), flow.ci, c)
    assert.match(out, /cd\.yml:\d+: the inputs of workflow_dispatch are written in flow style, which the skill does not read; the job hub is left as it is/)
    assert.match(out, /ci\.yml:\d+: the inputs of workflow_call or workflow_dispatch are written in flow style, which the skill does not read; the checkout of the job hub-check is left as it is/)
    assert.match(out, /nothing to change/)
  }
  // the same in hubJob: a job hub of either form stays, a hand-written one too
  for (const form of [V040_HUB, ASSETS('hub-dispatch.job.yml').replaceAll('__JOB__', 'release')]) {
    const r = hubJob(DISPATCHED + form, null, 'cd.yml', { unknown: 'cd.yml:5' })
    assert.deepEqual([r.text, r.changed], [DISPATCHED + form, false])
  }
})

test('a ref of its own in the checkout of hub-check is never changed: with an input of its own, with a declared tag too', () => {
  for (const extra of ['', '      tag:\n        type: string\n']) {
    const ci = CALLED.replace('      ref:\n        description: The ref to check.\n', '      source_ref:\n        description: The ref to check.\n').replace("ref: '${{ inputs.ref }}'", "ref: '${{ inputs.source_ref }}'").replace('      reason:\n', `${extra}      reason:\n`)
    const own = V040_CHECKOUT.replace('        with:\n', '        with:\n          ref: ${{ inputs.source_ref }}\n')
    const text = ci + v040Check(`${SHA} # v${VERSION}`).replace(V040_CHECKOUT, own)
    const repo = repoWith({ 'AGENTS.md': '# G\n', '.github/workflows/ci.yml': text })
    const out = connectOnce(repo)
    const after = wfText(repo, 'ci.yml')
    assert.ok(after.includes(`${own}      # hub:check begin\n`), after)
    assert.match(out, /ci\.yml: the checkout of the job hub-check reads a ref of its own; left as it is/)
    const before = wfText(repo, 'ci.yml')
    assert.match(connectOnce(repo), /nothing to change/)
    assert.equal(wfText(repo, 'ci.yml'), before)
  }
})
