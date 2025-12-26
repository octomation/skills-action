---
code: null
id: I_kwDOVOU7GM8AAAABj1w0EA
databaseId: 6700151824
number: 5
url: https://github.com/octomation/skills-action/issues/5
title: "publish: gate by an organization variable and publish the tool's record"
issueType: Feature
labels:
  - "type: feature"
  - "scope: code"
  - "scope: docs"
  - "scope: test"
  - "impact: medium"
  - "effort: medium"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: CLOSED
stateReason: NOT_PLANNED
duplicateOf: null
createdAt: 2026-11-30T15:44:01Z
updatedAt: 2026-12-06T17:17:50Z
lastEditedAt: 2026-12-01T12:46:43Z
closedAt: 2026-12-06T17:17:50Z
---

# publish: gate by an organization variable and publish the tool's record

## Motivation

`catalog.json` in octolab/skills holds two things at once: the gate that says which repository may publish which tool, and the metadata of each tool (description, homepage, license, keywords, extra skills). Both change only with a reviewed push to the catalog, so admitting a new tool waits for a commit there, a tool the catalog does not know yet fails its release, and renaming or repositioning a tool means editing it twice: in the tool's own repository and in the catalog.

Split them, as every OctoLab hub and its publisher do under one contract, the shared module hub-kit copied byte for byte into each of them:

- The gate is one Actions variable of the organization octolab per publisher, `PUB_<NAME>` = `<name>=<owner>/<repo>`, visibility `selected`. The repositories it is shared with are the hubs that admit it. The owner admits a tool with one call that reads nothing first and commits nothing to a hub; edits of different variables never collide. Before it writes anything, `publish` lists the organization variables shared with the catalog with the token it already holds: `GET /repos/{owner}/{repo}/actions/organization-variables` needs the repository permission Variables (read), so the App OctoLab Releaser gets it and the token is minted without `permission-*` inputs. A token that may not read the gate (401, 403) fails; an outage of the API is a warning, never a refusal. A custom property of the catalog, the first idea here, would make every edit read and rewrite the whole list.
- The metadata comes with each publication from the tool itself: `.github/card.json`, one manifest per project for every hub, read at the release tag. Its `hubs.skills` section carries what `catalog.json` held (`skill`, `extra-skills`, `description`, `keywords`) and what the catalog's site shows (`binary`, `embedded`, `guide`, `install`, a line per skill); homepage and license come from the tool's repository on GitHub.
- The publication writes the tool's record, `catalog/<tool>/index.json` in the canonical form of the contract, with `icon.svg` and `og.png` when they pass their checks, in the same commit as `plugins/<tool>/`. The commit carries the trailers `Source:` and `Publisher:`, by which the hub tells a publication from a commit that went around the action.

The catalog side of the change is octolab/skills#6: it accepts `catalog/` before any tool writes there, and drops `tools` from `catalog.json` last.

## PoC

The tool's release workflow does not change, apart from the pin:

```yaml
- uses: octomation/skills-action@v0.3.0
  with:
    tool: reminders
    token: ${{ steps.catalog.outputs.token }}
```

The gate, set once by an owner of octolab, and what the action reads with the catalog token:

```bash
$ gh api -X POST orgs/octolab/actions/variables -f name=PUB_REMINDERS -f value=reminders=tact-app/reminders -f visibility=selected
$ gh api -X PUT orgs/octolab/actions/variables/PUB_REMINDERS/repositories/$(gh api repos/octolab/skills -q .id)
$ gh api repos/octolab/skills/actions/organization-variables -q '.variables[] | select(.name=="PUB_REMINDERS").value'
reminders=tact-app/reminders
```

The part of `tact-app/reminders/.github/card.json` that this action reads:

```json
{
  "schema": 1,
  "title": "Tact Reminders",
  "emoji": "📅",
  "tagline": "See every deadline coming.",
  "summary": "Keep reminders as Markdown notes with a window from start to due.",
  "kind": "service",
  "status": "active",
  "icon": "docs/public/icon.svg",
  "og": "docs/public/og.png",
  "hubs": {
    "skills": { "skill": "skills/reminders", "extra-skills": ["sync"], "keywords": ["reminders", "markdown"] }
  }
}
```

## Acceptance criteria

- [ ] `publish` admits a tool only when an organization variable shared with the catalog holds `tool=owner/repo` of the calling repository, read at run time; an unlisted tool or another repository fails before anything is read from the tool or written, with an error that names the variable and the two commands that admit it.
- [ ] Closing the variable to the catalog stops the tool's next publication without a change to the catalog's files; a gate that can't be read is a warning, not a refusal.
- [ ] While `catalog.json` registers the tool, it wins as before; otherwise the tool's skills, description and keywords come from `hubs.skills` of its `.github/card.json` at the release tag, and its homepage and license from its repository on GitHub. Without a manifest, an admitted tool still publishes its main skill from `skills/<tool>`, described by its repository, with a warning and no record.
- [ ] The publication writes `catalog/<tool>/index.json`, and `icon.svg` and `og.png` when they pass their checks, in the same commit as the plugin; without a manifest it publishes the plugin with a warning and no record. The commit carries the trailers `Source:` and `Publisher:`.
- [ ] A skill name that another plugin published is refused before anything is written, and `check` reports the same.
- [ ] `check` validates `catalog/`: a broken or missing record of a publisher is a warning, one the maintainer owns an error, ownership decided without trusting the damaged record; a plugin that `catalog.json` lacks is no error; a catalog that keeps `catalog.json` during the move stays valid.
- [ ] The catalog token needs Contents: write and Variables: read, minted without `permission-*` inputs; a token that may not read the gate fails the publication.
- [ ] README, AGENTS.md and the site describe the gate, the manifest, the record and the move from `catalog.json`.

## Out of scope

- Moving octolab/skills itself to the gate and the records: octolab/skills#6.
- Creating the variables of today's publishers: the owner runs the seeding script of the hub contract.
- The other hubs and their publishers: install-action, vanity-action and brew-action follow the same contract.
- Changing how skills are read, checked or digested.

<!-- 2026-12-06T17:17Z https://github.com/octomation/skills-action/issues/5#issuecomment-7461475565
Superseded by v0.3.0 (https://github.com/octomation/skills-action/releases/tag/v0.3.0), which reaches the goal another way: one gate per hub, `PUB_SKILLS` = `{"<name>": <repository id>}`, instead of a variable per publisher; the record is built from the repository itself (description, website, topics, README, `docs/public/thumb.png`) instead of `.github/card.json`; `catalog.json` is not read. See https://skills-action.octolab.org/migrate/.
-->
