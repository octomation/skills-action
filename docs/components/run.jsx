'use client'

// The hero of the landing page: one run of the action for each command, as a
// workflow log of the current release. Its data is that of the dry run of
// v0.3.0 (the target state of the hub): indexit v0.4.2, maintainer v0.6.2 and
// reminders v0.1.0 as the hub would hold them. The shared .workflow-* styles come from
// globals.css; the log is in app/landing.css.
import { useEffect, useRef, useState } from 'react'

const RUNS = {
  publish: {
    label: 'Publish',
    hint: '01',
    job: 'octopot/indexit · skills',
    yaml: [
      ['uses', 'octomation/skills-action@v0.3.0 # pin: sha after release'],
      ['with', null],
      ['  command', 'publish'],
      ['  tag', '${{ needs.tag.outputs.tag }}'],
      ['  links', '${{ needs.links.outputs.links }}'],
      ['  catalog-repository', 'octolab/skills'],
      ['  token', '${{ steps.hub-token.outputs.token }}'],
      ['  tool', 'indexit'],
      ['  platforms', 'macos linux'],
    ],
    steps: [
      ['gate', 'PUB_SKILLS admits indexit for octopot/indexit'],
      ['tag', 'v0.4.2 annotated, signed, verified by GitHub'],
      ['release', 'v0.4.2 published, not a pre-release'],
      ['skill', 'skills/indexit valid, metadata.version 0.4.2'],
      ['record', 'catalog/indexit/index.json, published, with thumb.png'],
      ['commit', 'chore(indexit): publish v0.4.2 · Published-by'],
      ['hub', 'indexit--v0.4.2 tagged, verified'],
    ],
    outputs: [
      ['changed', 'true'],
      ['catalog-tag', 'indexit--v0.4.2'],
      ['payload-digest', 'sha256:d6313ee1…bec87'],
    ],
    footer: 'one signed commit · one tag · frozen',
  },
  check: {
    label: 'Check',
    hint: '02',
    job: 'octopot/indexit · Hubs check',
    yaml: [
      ['uses', 'octomation/skills-action@v0.3.0 # pin: sha after release'],
      ['with', null],
      ['  command', 'check'],
      ['  tool', 'indexit'],
      ['  platforms', 'macos linux'],
    ],
    steps: [
      ['skill', 'skills/indexit valid, metadata.version 0.4.2'],
      ['project', 'name, about and kind from the repository'],
      ['readme', 'title and description from README.md'],
      ['thumb', 'docs/public/thumb.png within the limits'],
      ['platforms', 'macos linux'],
    ],
    log: 'the record would be full: no refusals, no warnings',
    footer: 'before the tag · the same code as publish',
  },
  again: {
    label: 'Again',
    hint: '03',
    job: 'octomation/maintainer · Hubs · skills',
    yaml: [
      ['uses', 'octomation/skills-action@v0.3.0 # pin: sha after release'],
      ['with', null],
      ['  command', 'publish'],
      ['  tag', '${{ needs.tag.outputs.tag }}'],
      ['  links', '${{ needs.links.outputs.links }}'],
      ['  catalog-repository', 'octolab/skills'],
      ['  token', '${{ steps.hub-token.outputs.token }}'],
      ['  tool', 'maintainer'],
      ['  extra-skills', 'review'],
      ['  platforms', 'macos linux'],
      ['  embedded', "'true'"],
    ],
    steps: [
      ['tag', 'v0.6.2, the version the hub holds'],
      ['artifact', 'skills/maintainer, skills/review: the same digests, left as they are'],
      ['record', 'derived → published, with neighbors brew, install, vanity'],
      ['history', 'history/maintainer/v0.6.2.json, listed_at kept'],
      ['commit', 'chore(maintainer): publish v0.6.2 again · 2 files'],
    ],
    outputs: [
      ['changed', 'true'],
      ['catalog-tag', 'maintainer--v0.6.2, not moved'],
    ],
    footer: 'by hand · the card again, no new release',
  },
}

// The step as it goes into a workflow's list of steps.
function yamlText(run) {
  return run.yaml.map(([k, v], i) => `${i ? '  ' : '- '}${v === null ? `${k}:` : `${k}: ${v}`}`).join('\n')
}

export function Run() {
  const [name, setName] = useState('publish')
  const [copied, setCopied] = useState('')
  const timer = useRef(null)
  const run = RUNS[name]
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(yamlText(run))
      setCopied('copied')
    } catch {
      setCopied('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(''), 1600)
  }

  return (
    <div className="workflow-demo run-demo">
      <div className="workflow-switch" role="group" aria-label="Command">
        {Object.entries(RUNS).map(([key, r]) => (
          <button key={key} type="button" aria-pressed={key === name} onClick={() => { setName(key); setCopied('') }}>
            {r.hint}<b>{r.label}</b>
          </button>
        ))}
      </div>
      <div className="workflow-terminal">
        <div className="workflow-title">
          <span><span aria-hidden="true">● ● ●</span>{run.job}</span>
          <span>{name.toUpperCase()}</span>
        </div>
        <div className="workflow-command-row">
          <pre className="workflow-command">
            {run.yaml.map(([k, v]) => (
              <span key={k} className="run-yaml">
                <span>{k}:</span>{v === null ? '' : ` ${v}`}{'\n'}
              </span>
            ))}
          </pre>
          <button type="button" className="workflow-copy" onClick={copy} aria-label="Copy the step">
            {copied || 'copy'}
          </button>
        </div>
        <div className="workflow-body">
          <ol className="run-log" key={name} aria-label={`${run.label} steps`}>
            {run.steps.map(([key, text], i) => (
              <li key={key} style={{ '--i': i }}>
                <span className="run-mark" aria-hidden="true">✓</span>
                <span className="run-key">{key}</span>
                <span className="run-text">{text}</span>
              </li>
            ))}
          </ol>
          {run.outputs ? (
            <div className="run-outputs" key={`${name}-out`} style={{ '--i': run.steps.length }}>
              <p className="run-outputs-title" id={`run-outputs-${name}`}>Step outputs</p>
              <dl aria-labelledby={`run-outputs-${name}`}>
                {run.outputs.map(([key, value]) => (
                  <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                ))}
              </dl>
            </div>
          ) : (
            <div className="run-outputs" key={`${name}-out`} style={{ '--i': run.steps.length }}>
              <p className="run-outputs-title">Log, no outputs</p>
              <p className="run-log-line">{run.log}</p>
            </div>
          )}
        </div>
        <div className="workflow-footer">
          <span className="run-footer">{run.footer}</span>
        </div>
      </div>
      <p className="demo-sr-only" aria-live="polite">{copied === 'copied' ? 'Copied to the clipboard.' : copied === 'failed' ? 'Copy failed.' : ''}</p>
    </div>
  )
}
