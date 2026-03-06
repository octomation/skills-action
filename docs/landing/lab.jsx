'use client'

// Interactive engineering workbench for skills-action:
// 1. Live SKILL.md frontmatter validator (version, summary <=160, platforms)
// 2. Multi-skill plugin bundler (actuates 3D Codex wafers on toggle!)
// 3. 6-state replay & immutability decision matrix
import { useMemo, useState } from 'react'
import { useStage } from '../kit/stage.jsx'
import { onTabKeyDown } from '../kit/tabs.jsx'

const TAB_IDS = ['validator', 'bundler', 'replay']

const MAIN_SKILL = {
  id: 'rocket',
  path: 'skills/rocket',
  digest: 'sha256:0752d6848d948476e993d94c3571bbe075fece0bd48a02dbceb75f20cd22b3dc',
}

const EXTRAS = [
  {
    id: 'rocket-review',
    path: 'skills/rocket-review',
    summary: 'Structured PR & diff review workflow',
    digest: 'sha256:8f4c2e9176b14009d8f3a154b9e2c1708a5d6c31f0029b4a71e83c20b9f441a0',
  },
  {
    id: 'rocket-migrate',
    path: 'skills/rocket-migrate',
    summary: 'Automated config & marker upgrades',
    digest: 'sha256:3a19b704e5d281f609c44b87a210e5f39184c6d072b3a915e408f261d79ac82e',
  },
]

const ALLOWED_PLATFORMS = ['macos', 'linux', 'windows']

// Mirrors scripts/record.mjs parsePlatforms + skillMeta & scripts/check.mjs:
// - Duplicate or unknown platform, or malformed summary (>160 chars / collapsed spaces) is a form-error:
//   check refuses (ok: false), publish writes null with ::warning::
// - Missing summary (no-summary) or missing platforms (no-platforms) is a warning:
//   both check and publish accept (ok: true) with ::warning:: and write null
// - Wrong name or version is a hard contract error (both check and publish refuse)
function checkFrontmatter({ name, version, summary, platforms }, folder = 'rocket', tagVersion = '1.2.0') {
  const errors = []
  const warnings = []
  const trimmedName = name.trim()
  if (trimmedName !== folder) {
    errors.push(`SKILL.md name: must be ${folder}`)
  }
  if (version.trim() !== tagVersion) {
    errors.push(`metadata.version "${version.trim()}" must equal release tag without v ("${tagVersion}")`)
  }

  const rawSummary = summary.trim()
  const isSingleLine = !/[\r\n]/.test(summary) && !/\s{2,}/.test(rawSummary)
  const runeLen = [...rawSummary].length
  if (!rawSummary) {
    warnings.push('no-summary: SKILL.md has no metadata.summary (check passes with ::warning::; publish writes null)')
  } else if (!isSingleLine || runeLen > 160) {
    errors.push(`metadata.summary must be one line of at most 160 characters (got ${runeLen})`)
  }

  const platList = platforms.split(/[ \t\n]+/).filter(Boolean)
  if (!platforms.trim()) {
    warnings.push('no-platforms: SKILL.md has no metadata.platforms (check passes with ::warning::; the hub shows none)')
  } else if (platList.some(p => !ALLOWED_PLATFORMS.includes(p))) {
    errors.push(`metadata.platforms must name ${ALLOWED_PLATFORMS.join(', ')}, separated by spaces`)
  } else if (new Set(platList).size !== platList.length) {
    errors.push('metadata.platforms repeats a platform; parsePlatforms rejects duplicates')
  }

  return {
    tone: errors.length ? 'fail' : warnings.length ? 'note' : 'ok',
    errors,
    warnings,
    runeLen,
    platList,
  }
}

// Mirrors scripts/lib.mjs provenanceRecord() & schema/inventory.cue #Provenance
function buildProvenanceJson(skills) {
  const main = skills[0]
  const record = {
    schema: 1,
    tool: 'rocket',
    version: '1.2.0',
    source: {
      repository: 'acme/rocket',
      tag: 'v1.2.0',
      commit: '5b7a9aba9e46ca6d6382553aff33fee77268ddfd',
      path: main.path,
    },
    digest: {
      algorithm: 'octolab-skill-sha256-v1',
      value: main.digest,
    },
    ...(skills.length > 1 || main.id !== 'rocket'
      ? {
          skills: Object.fromEntries(skills.map(s => [s.id, { path: s.path, digest: s.digest }])),
        }
      : {}),
    publisher: 'octomation/skills-action@v0.6.1',
  }
  return `${JSON.stringify(record, null, 2)}\n`
}

const REPLAYS = [
  {
    id: 'fresh',
    label: 'Fresh release tag',
    tone: 'ok',
    decision: 'publish',
    changed: 'true',
    state: 'octolab/skills has no v1.2.0 for rocket yet.',
    log: 'chore(rocket): publish v1.2.0 · tagged rocket--v1.2.0',
    result: 'Writes plugins/rocket/, provenance.json, catalog/rocket/index.json and history/rocket/v1.2.0.json.',
  },
  {
    id: 'noop',
    label: 'Same tag, nothing changed',
    tone: 'ok',
    decision: 'unchanged',
    changed: 'false',
    state: 'Skill digests and repository metadata match what octolab/skills already holds.',
    log: 'rocket v1.2.0 is already published with identical digests and card',
    result: 'Zero commits, green exit. Safe to rerun failed sibling jobs.',
  },
  {
    id: 'card',
    label: 'Same tag, repo card updated',
    tone: 'ok',
    decision: 'publish (card)',
    changed: 'true',
    state: 'Repository topics or description changed on GitHub; SKILL.md files at the tag have identical sha256 digests.',
    log: 'chore(rocket): publish v1.2.0 again · refreshes card & neighbors, keeps skills untouched',
    result: 'Updates catalog/rocket/index.json without moving rocket--v1.2.0 or altering released skill files.',
  },
  {
    id: 'older',
    label: 'Older historical tag',
    tone: 'note',
    decision: 'history',
    changed: 'true',
    state: 'Showcase holds v1.3.0; operator dispatches Hubs workflow for previously published v1.2.0.',
    log: 'refreshes history/rocket/v1.2.0.json only; active plugin stays on v1.3.0',
    result: 'Updates historical metadata while keeping the active marketplace plugin on the newest version.',
  },
  {
    id: 'pre',
    label: 'Prerelease -rc.1',
    tone: 'note',
    decision: 'skip',
    changed: 'false',
    state: 'Tag is v1.3.0-rc.1.',
    log: '::notice::v1.3.0-rc.1 is a pre-release: skipped cleanly',
    result: 'Green exit with zero writes.',
  },
  {
    id: 'tamper',
    label: 'Same tag, altered skill bytes',
    tone: 'fail',
    decision: 'refused: frozen',
    changed: 'false',
    state: 'Skill folder digest disagrees with the published provenance.json of v1.2.0.',
    log: '::error::rocket v1.2.0 is frozen in octolab/skills; ship skill changes in v1.2.1',
    result: 'Cryptographic immutability: published skill bytes never change under an existing version.',
  },
]

export function Lab() {
  const stage = useStage()
  const [tab, setTab] = useState('validator')
  const [fm, setFm] = useState({
    name: 'rocket',
    version: '1.2.0',
    summary: 'Starts and stops local project services from the terminal.',
    platforms: 'macos linux',
  })
  const [selected, setSelected] = useState(['rocket-review'])
  const [mcp, setMcp] = useState(false)
  const [caseId, setCaseId] = useState('fresh')

  const verdict = useMemo(() => checkFrontmatter(fm, 'rocket', '1.2.0'), [fm])

  const toggleExtra = id => {
    setSelected(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
    stage?.pulse(0.95)
  }

  const current = REPLAYS.find(r => r.id === caseId)
  const pickCase = item => {
    setCaseId(item.id)
    stage?.pulse(item.tone === 'ok' ? 0.85 : 0.4)
  }

  const allSkills = useMemo(
    () => [MAIN_SKILL, ...selected.map(id => EXTRAS.find(e => e.id === id))],
    [selected],
  )
  const provenanceJson = useMemo(() => buildProvenanceJson(allSkills), [allSkills])

  return (
    <div className="lab-card">
      <div
        className="lab-modes"
        role="tablist"
        aria-label="skills-action engineering workbench"
        onKeyDown={e => onTabKeyDown(e, TAB_IDS, tab, setTab, 'skills-lab')}
      >
        <button
          id="skills-lab-tab-validator"
          type="button"
          role="tab"
          tabIndex={tab === 'validator' ? 0 : -1}
          aria-selected={tab === 'validator'}
          aria-controls="skills-lab-panel-validator"
          onClick={() => setTab('validator')}
        >
          SKILL.md Validator
        </button>
        <button
          id="skills-lab-tab-bundler"
          type="button"
          role="tab"
          tabIndex={tab === 'bundler' ? 0 : -1}
          aria-selected={tab === 'bundler'}
          aria-controls="skills-lab-panel-bundler"
          onClick={() => setTab('bundler')}
        >
          Plugin Bundler
        </button>
        <button
          id="skills-lab-tab-replay"
          type="button"
          role="tab"
          tabIndex={tab === 'replay' ? 0 : -1}
          aria-selected={tab === 'replay'}
          aria-controls="skills-lab-panel-replay"
          onClick={() => setTab('replay')}
        >
          Freeze &amp; Replay Matrix (6)
        </button>
      </div>

      <div
        id="skills-lab-panel-validator"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="skills-lab-tab-validator"
        hidden={tab !== 'validator'}
      >
          <div className="lab-summary">
            <label className="lab-input">
              <span>name (skills/rocket/SKILL.md)</span>
              <input value={fm.name} onChange={e => setFm({ ...fm, name: e.target.value })} spellCheck="false" />
            </label>
            <label className="lab-input">
              <span>metadata.version (tag v1.2.0)</span>
              <input value={fm.version} onChange={e => setFm({ ...fm, version: e.target.value })} spellCheck="false" />
            </label>
            <label className="lab-input">
              <span>metadata.platforms</span>
              <input value={fm.platforms} onChange={e => setFm({ ...fm, platforms: e.target.value })} spellCheck="false" />
            </label>
          </div>

          <label className="lab-input">
            <span>metadata.summary ({verdict.runeLen}/160 characters)</span>
            <input value={fm.summary} onChange={e => setFm({ ...fm, summary: e.target.value })} spellCheck="false" />
          </label>

          <div className="lab-log" data-tone={verdict.tone}>
            <code>
              {verdict.tone === 'ok'
                ? `✓ Accepted by check & publish for skills/rocket/SKILL.md · platforms: [${verdict.platList.join(', ')}]`
                : verdict.tone === 'note'
                  ? `✓ Accepted by check & publish with warning: ${verdict.warnings.join(' · ')}`
                  : `✕ Refused: ${[...verdict.errors, ...verdict.warnings].join(' · ')}`}
            </code>
          </div>
      </div>

      <div
        id="skills-lab-panel-bundler"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="skills-lab-tab-bundler"
        hidden={tab !== 'bundler'}
      >
          <div className="lab-pills" role="group" aria-label="Toggle extra skills and surface flags">
            {EXTRAS.map(extra => (
              <button
                key={extra.id}
                type="button"
                className="lab-pill"
                data-tone="ok"
                aria-pressed={selected.includes(extra.id)}
                onClick={() => toggleExtra(extra.id)}
              >
                <i aria-hidden="true" />
                {extra.id}
              </button>
            ))}
            <button
              type="button"
              className="lab-pill"
              data-tone="note"
              aria-pressed={mcp}
              onClick={() => {
                setMcp(!mcp)
                stage?.pulse(0.75)
              }}
            >
              <i aria-hidden="true" />
              surface.mcp: {String(mcp)}
            </button>
          </div>

          <div className="lab-slots" aria-label="Active optical plugin wafers">
            <span className="lab-slot" data-active="">
              <i aria-hidden="true" />
              wafer: rocket (primary)
            </span>
            {EXTRAS.map(extra => {
              const on = selected.includes(extra.id)
              return (
                <span key={extra.id} className="lab-slot" data-active={on ? '' : undefined}>
                  <i aria-hidden="true" />
                  wafer: {extra.id} ({on ? 'bundled' : 'off'})
                </span>
              )
            })}
            <span className="lab-slot" data-active={mcp ? '' : undefined}>
              <i aria-hidden="true" />
              MCP surface: {mcp ? 'enabled' : 'off'}
            </span>
          </div>

          <ul className="lab-grid-list" aria-label="Bundled plugin skills">
            {allSkills.map(s => (
              <li key={s.id} data-on="">
                <span>
                  <code>{s.path}/SKILL.md</code> → plugin skill <code>rocket:{s.id}</code>
                </span>
                <b>{`${s.digest.slice(0, 15)}…${s.digest.slice(-4)}`}</b>
              </li>
            ))}
          </ul>

          <div className="lab-summary">
            <div>
              <span>Card surface (catalog/rocket/index.json)</span>
              <b>{`{ embedded: true, binary: "rocket", mcp: ${mcp} }`}</b>
            </div>
            <div>
              <span>Provenance skills key</span>
              <b data-tone={allSkills.length > 1 ? 'ok' : 'note'}>
                {allSkills.length > 1 ? `map of ${allSkills.length} skills` : 'omitted (one same-name skill)'}
              </b>
            </div>
          </div>

          <p className="micro-label">plugins/rocket/provenance.json · #Provenance (schema 1)</p>
          <pre className="lab-code" tabIndex={0}>
            <code>{provenanceJson}</code>
          </pre>
      </div>

      <div
        id="skills-lab-panel-replay"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="skills-lab-tab-replay"
        hidden={tab !== 'replay'}
      >
          <div className="lab-pills" role="group" aria-label="Replay scenario">
            {REPLAYS.map(item => (
              <button key={item.id} type="button" className="lab-pill" data-tone={item.tone} aria-pressed={item.id === caseId} onClick={() => pickCase(item)}>
                <i aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>

          <p className="lab-state">{current.state}</p>
          <div className="lab-log" data-tone={current.tone}>
            <code>{current.log}</code>
          </div>
          <div className="lab-summary">
            <div>
              <span>Plugin</span>
              <b>plugins/rocket/</b>
            </div>
            <div>
              <span>Decision</span>
              <b data-tone={current.tone}>{current.decision}</b>
            </div>
            <div>
              <span>Changed</span>
              <b>{current.changed}</b>
            </div>
          </div>
          <p className="lab-result">{current.result}</p>
      </div>
    </div>
  )
}
