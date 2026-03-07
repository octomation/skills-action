---
code: SKLA-6
id: I_kwDOVOU7GM8AAAABmt_Jtg
databaseId: 6893324726
number: 11
url: https://github.com/octomation/skills-action/issues/11
title: "record: write the card in schema 1, the one schema of every hub"
issueType: Feature
labels:
  - "type: feature"
  - "scope: code"
  - "scope: docs"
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
createdAt: 2026-12-09T10:41:24Z
updatedAt: 2026-12-29T06:54:45Z
lastEditedAt: 2026-12-29T06:54:39Z
closedAt: 2026-12-29T06:54:45Z
---

# record: write the card in schema 1, the one schema of every hub

## Motivation

The first skills cards used `schema: 2` even though they shared the same core as schema 1 in the other hubs. Use one contract for the catalog and version history so that publishers and readers agree on what each record means.

## Contract

[Hugs contract 1](https://github.com/octomation/skills-action/releases/tag/v0.3.4) superseded the original proposal to store page URLs and install commands in records. The action publishes facts and returns a `#SkillsRef` to other channels. Hugs builds the page and install commands from those facts, including commands for a specific version.

## Acceptance criteria

- [x] Publish `catalog/<tool>/index.json` as `#SkillsRecord` with `schema: 1`, `type: "skills"` and the primary skill digest from provenance. Write each version as `#SkillsVersion`.
- [x] Migrate all seven original cards in [one showcase commit](https://github.com/octolab/skills/commit/8a050a2517304d715d7b962f8cf6b7a42e3f427b) without changing plugin, skill or marketplace bytes. [Adopt contract 1](https://github.com/octolab/skills/commit/60a6f06acb18d2933d6ed3700c1b35e0670b93f7) and verify the [showcase build](https://github.com/octolab/skills/actions/runs/52466131209).
- [x] Align the records with the contract used by [vanity-action](https://github.com/octomation/vanity-action/commit/a6405b31642a3c1911a3e379a8ae36abcba11145), [install-action](https://github.com/octomation/install-action/commit/33a1d05408df5a829d599b27c2cf302167dce813) and [brew-action](https://github.com/octomation/brew-action/commit/f5402cdd9e7252fd13cea03d8269293aa40519b5).
- [x] Check the published card against the installed skills and their provenance. Accept schema 1 and reject schema 2.

## Migration result

All nine cards in the [verified showcase snapshot](https://github.com/octolab/skills/tree/70cea50299f0114c12a97a531d28b2cbd3ee47b3/catalog) use schema 1. The original request for a schema 2 migration hint is obsolete. A negative test on a disposable copy confirmed that `vet` rejects a card deliberately changed to schema 2.

## Out of scope

- Changing the schema of provenance or rewriting frozen skill payloads.
- Storing rendered commands or page addresses in cards and history.
