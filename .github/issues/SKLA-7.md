---
code: SKLA-7
id: I_kwDOVOU7GM8AAAABtW4Q3Q
databaseId: 7338856669
number: 18
url: https://github.com/octomation/skills-action/issues/18
title: "skills: separate plugin identity from the ordered list of skills"
issueType: Feature
labels: []
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: CLOSED
stateReason: COMPLETED
duplicateOf: null
createdAt: 2026-12-28T17:51:26Z
updatedAt: 2026-12-28T18:04:30Z
lastEditedAt: null
closedAt: 2026-12-28T18:04:30Z
---

# skills: separate plugin identity from the ordered list of skills

## Motivation

The name of a versioned plugin currently doubles as the name of its first skill. Maintainer needs a CLI guide alongside three other skills without changing the plugin, catalog URL, admission, release tag or the bytes embedded in the binary. Coordinate with octolab/hugs HUGS-104 and octomation/maintainer MAIN-210.

## Contract

```yaml
tool: maintainer
skills: cli review release contribute
```

The first skill is primary. Omitting skills means the single same-name skill. A single different name is valid. Names are unique within a plugin. The new action removes extra-skills outright. Migrate reminders to tool reminders and skills "reminders sync". No changes to already released artifacts. Publish as a breaking patch v0.6.1 by explicit owner decision.

## Acceptance criteria

- [x] Replace extra-skills, extraSkills and --extra-skills across the action, CLI, scripts, docs, workflow templates and skill with one ordered skills input. No deprecated alias. Reject obsolete calls where visible. Avoid silent partial publication. Validate names and duplicates, preserve order and use tool alone when skills is omitted.
- [x] Check, link and publish agree. A skill name equals its folder, metadata.tool remains the tool. Use the first skill for primary metadata, digest, source path and description. Preserve order and names for one renamed skill and many. Keep authorization, tag and plugin ownership tied to tool.
- [x] Adapt provenance, inspect, describe, vet, history, discovery, bundles and replay. Keep frozen versions readable without supporting obsolete action inputs. Require ref to match the tool directory and tag. Test malformed data and previous releases.
- [x] Consume the coordinated Hugs schema. Regenerate dist and verify the actual bundled action. Test both example workflows, current catalog, tag replay, install and failure cases offline. Document migration, including reminders, and any final dependency repin after Hugs publishes.
- [x] Prepare the patch locally with release notes, updated version references, tests, and instructions for the owner's release handoff.

## Out of scope

Publishing, tagging, remote changes, editing another project or rewriting old catalog tags.
