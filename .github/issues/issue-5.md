---
code: null
id: I_kwDOVOU7GM8AAAABj1w0EA
databaseId: 6700151824
number: 5
url: https://github.com/octomation/skills-action/issues/5
title: "publish: gate by PUB_SKILLS and publish the tool's record from its repository"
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
stateReason: COMPLETED
duplicateOf: null
createdAt: 2026-11-30T15:44:01Z
updatedAt: 2026-12-06T18:15:32Z
lastEditedAt: 2026-12-06T18:15:24Z
closedAt: 2026-12-06T17:17:50Z
---

# publish: gate by PUB_SKILLS and publish the tool's record from its repository

## Motivation

`catalog.json` in octolab/skills held two things at once: the gate that says which repository may publish which tool, and the metadata of each tool (description, homepage, license, keywords, extra skills). Both changed only with a reviewed push to the catalog, so admitting a new tool waited for a commit there, a tool the catalog did not know yet failed its release, and renaming or repositioning a tool meant editing it twice: in the tool's own repository and in the catalog.

Split them, as every OctoLab hub and its publisher do under one contract (the hub redesign, stage 7):

- The gate is one Actions variable of the hub's organization, `PUB_SKILLS` = `{"<name>": <repository id>}`, visible to the hub only. An owner admits the tool and each extra skill for the repository's stable id, so a rename keeps the admission. Before it reads anything of the tool, `publish` reads the gate with the token it already holds: the GitHub App OctoLab Releaser gets Variables: read, and the token is minted without `permission-*` inputs. A name that is not admitted, or admitted for another repository, is refused with the one command that admits it.
- The card of the tool comes from the tool itself at each publication, never from an input or from `catalog.json`: the description, website, license and topics of the repository (the axes `kind--`, `theme--`, `family--`, `status--`), the title and first paragraph of `README.md`, `docs/public/thumb.png` and `icon.svg`, and the slogan of the release. The inputs carry only what is specific to skills: `extra-skills`, `platforms`, `embedded`, `binary`, `mcp`, `guide`.
- The publication writes the tool's record, `catalog/<tool>/index.json` of schema 2, its picture, the file of the version in `history/<tool>/`, `plugin.json` and the tool's entry of `marketplace.json`, in the same commit as `plugins/<tool>/`, with the trailer `Published-by:`.

The catalog side of the change is octolab/skills#6.

## PoC

The job `skills` of the publisher's `cd.hub.yml`, which the skill `skills-action` writes:

```yaml
- name: Publish skills
  uses: octomation/skills-action@<sha> # v0.3.0
  with:
    command: publish
    tag: ${{ needs.tag.outputs.tag }}
    links: ${{ needs.links.outputs.links }}
    catalog-repository: octolab/skills
    token: ${{ steps.hub-token.outputs.token }}
    tool: reminders
    extra-skills: sync
```

The admission, run once by an owner of octolab; the value stays in shell variables:

```bash
id=$(gh api repos/tact-app/reminders --jq .id) && cur=$(gh variable get PUB_SKILLS --org octolab) && gate=$(printf '%s' "$cur" | jq -c --argjson id "$id" '. + {"reminders": $id, "sync": $id}') && gh variable set PUB_SKILLS --org octolab --visibility selected --repos skills --body "$gate"
```

## Acceptance criteria

- [x] `publish` admits a name only when `PUB_SKILLS`, read at run time with the hub token, maps it to the id of the calling repository; a name not admitted, or admitted for another repository, is refused before anything is written, with the command that admits it.
- [x] The hub token needs Contents: write and Variables: read, minted without `permission-*` inputs; a token that may not read the gate fails the publication.
- [x] The card comes from the repository, its release and the files at the tag; `catalog.json` is not read. A field in a wrong form is written as `null` with a warning, never a refusal.
- [x] The publication writes `catalog/<tool>/index.json`, its picture and `history/<tool>/vX.Y.Z.json` in the same commit as the plugin, with `plugin.json` and the tool's entry of `marketplace.json` by the rule.
- [x] `check` shows the preview of the record before the tag and refuses where `publish` would refuse or write `null`; the hub checks itself with `vet`.
- [x] README, AGENTS.md and the site describe the gate, the record and the move from `catalog.json` (Migrating from v0.2).

## Out of scope

- Moving octolab/skills itself to the gate and the records: octolab/skills#6.
- The other hubs and their publishers: install-action, vanity-action and brew-action follow the same contract.
- Changing how skills are read, checked or digested.

<!-- 2026-12-06T17:17Z https://github.com/octomation/skills-action/issues/5#issuecomment-7461475565
Superseded by v0.3.0 (https://github.com/octomation/skills-action/releases/tag/v0.3.0), which reaches the goal another way: one gate per hub, `PUB_SKILLS` = `{"<name>": <repository id>}`, instead of a variable per publisher; the record is built from the repository itself (description, website, topics, README, `docs/public/thumb.png`) instead of `.github/card.json`; `catalog.json` is not read. See https://skills-action.octolab.org/migrate/.
-->

<!-- 2026-12-06T18:11Z https://github.com/octomation/skills-action/issues/5#issuecomment-7462324234
The description is rewritten to the design that v0.3.0 shipped (https://github.com/octomation/skills-action/releases/tag/v0.3.0), and the issue is closed as completed: the earlier text proposed a variable per publisher and a manifest .github/card.json, which the hub redesign replaced.
-->
