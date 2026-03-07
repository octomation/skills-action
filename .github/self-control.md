# Self-control

Open checks that outlive a working session: things to look at later, decisions
that are waiting, and follow-ups that still need an issue. Each item says when
to look, what proves it and what to do if it fails. An item is removed once it
is proven or moved into an issue.

## Watch

### Ordered skills in consumer workflows

- [ ] **When maintainer and reminders adopt [SKLA-7](issues/SKLA-7.md)**, verify that Check skills, Link skills and Publish skills in each repository use the same v0.6.1 or later commit and the same ordered `skills` list. Expect `cli review release contribute` for maintainer and `reminders sync` for reminders. Confirm that Select stable skill checks reads the first skill's `SKILL.md` and that the check still honors `steps.skills-check.outputs.enabled`. If any step differs, update all three together and rerun CI before releasing that tool.

### Dependabot updates of Hugs

- [ ] **On the first reader-only Hugs PR** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify that CI checks the three local publications with the proposed reader. Expect an open PR with just the bot commit, with `main` unchanged. Investigate any ref write before accepting the PR.
- [ ] **On the first package-changing Dependabot PR under `attach`** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify the signed child, lock and bundles, vet with the pin from octolab/skills, CI on the child SHA and cleanup of the temporary branch. Confirm the PR stays open with the signed child on its branch and `main` stays unchanged. Inspect failures before retrying and rebase the PR if main moved.

### Dependencies of the site

- [ ] **On the first Nextra release after 4.6.1** (shuding/nextra#4990), check whether the dependency ranges allow removing the katex and minimatch overrides. Remove each override only if the resolved versions are safe, `npm audit` in `docs/` is clean and the site builds. Otherwise keep it and record which dependency still needs it.

Overrides in `docs/package.json`:

| Package | Override | Why |
| --- | --- | --- |
| katex | `^0.18.2` | advisories below 0.18.2; Nextra and mermaid ask for 0.16 |
| minimatch | `^11.0.1` | advisories below 11.0.1; Nextra → ts-morph asks for 10 |
| @xmldom/xmldom | `^0.9.12` under `speech-rule-engine@4.1.4` | advisories of the version speech-rule-engine asks for |

### The announcement in the hub workflow

- [ ] **When octolab/hugs#100 and octomation/changelog-action#11 are
  released**: run connect of the changelog skill here. Until then the job
  `changelog` of `cd.hub.yml`, the region `hub:publish:changelog`, is kept
  by hand, and the skill of v0.4.1 refuses to connect a project whose hub
  workflow holds it. Proven when connect leaves the region as it is or
  rewrites it, and the workflow `Hubs` run by hand from `main` for the
  newest tag announces nothing new.

## Checks by occasion

Not open work: what to check each time the occasion comes.

### After Dependabot fails or a security alert opens

A security update of a transitive dependency of `docs/` fails with
`security_update_not_possible` when its parent pins an older range.

- [ ] **Lift it with `overrides`** in `docs/package.json`, then `npm install`
  and `npm audit` in `docs/`, and build the site. Proven when `npm ls <name>`
  shows the patched version and the site builds; add a row to the table of
  overrides above.
- [ ] **When an override cannot be lifted** (the site breaks), dismiss the
  alert as a tolerable risk with the reason and the upstream issue, and say
  so in the table.
