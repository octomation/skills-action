---
code: null
id: I_kwDOVOU7GM8AAAABj1w0EA
databaseId: 6700151824
number: 5
url: https://github.com/octomation/skills-action/issues/5
title: "publish: gate by a property of the catalog and push the tool's metadata"
issueType: Feature
labels:
  - "effort: medium"
  - "impact: medium"
  - "scope: code"
  - "scope: docs"
  - "scope: test"
  - "type: feature"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-11-30T15:44:01Z
updatedAt: 2026-11-30T15:44:50Z
lastEditedAt: 2026-11-30T15:44:50Z
closedAt: null
---

# publish: gate by a property of the catalog and push the tool's metadata

## Motivation

`catalog.json` in octolab/skills holds two things at once: the gate that says which repository may publish which tool, and the metadata of each tool (description, homepage, license, keywords, extra skills). Both change only with a reviewed push to the catalog, so admitting a new tool or removing one waits for a commit there, and renaming or repositioning a tool means editing it twice: in the tool's own repository and in the catalog.

Split them. The gate becomes a custom property of the catalog repository that the owner edits in the GitHub interface, effective at once, with no push or deploy. The metadata comes with each publication from the tool itself: its GitHub repository (description, homepage, topics, license) or the inputs of the action, as octomation's notify action takes its message. Values of repository custom properties are readable with the Metadata permission alone (`GET /repos/{owner}/{repo}/properties/values`), so the App token the action already mints, and the catalog's own `GITHUB_TOKEN`, are enough.

The catalog side of the change is octolab/skills#6, which this task unblocks.

## PoC

```yaml
# the tool's release workflow, unchanged apart from optional overrides
- uses: octomation/skills-action@v0.3.0
  with:
    tool: reminders
    token: ${{ steps.catalog.outputs.token }}
    # optional, defaults read from the tool's repository on GitHub
    description: Teach your coding agent to read and change Markdown reminders
    keywords: reminders, markdown, obsidian
```

```bash
# the gate, set by the owner in octolab/skills → Settings → Custom properties
$ gh api repos/octolab/skills/properties/values -q '.[] | select(.property_name=="skills-publishers").value'
["indexit=octopot/indexit","maintainer=octomation/maintainer","reminders=tact-app/reminders"]
```

## Acceptance criteria

- [ ] `publish` admits a tool only when the catalog's gate property lists `tool=owner/repo` for the calling repository, read at run time; an unlisted tool or another repository fails before anything is written, with a message naming the property to set.
- [ ] Removing a tool from the property stops its next publication without a change to the catalog's files.
- [ ] `publish` writes the tool's metadata (description, homepage, license, keywords, extra skills) into the catalog with the publication, from the action's inputs or else from the tool's GitHub repository; a later publication updates it.
- [ ] `check` validates a catalog whose gate is the property and whose metadata came from publications, and still validates a catalog that keeps `catalog.json` during the move.
- [ ] The token needs no permission beyond Contents: write and Metadata: read on the catalog.
- [ ] README and AGENTS.md describe the gate, the metadata inputs and the move from `catalog.json`.

## Out of scope

- Moving octolab/skills itself to the new gate: octolab/skills#6.
- Changing how skills are read, checked or digested.
