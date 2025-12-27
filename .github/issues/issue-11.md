---
code: null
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
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-09T10:41:24Z
updatedAt: 2026-12-09T10:42:42Z
lastEditedAt: 2026-12-09T10:42:42Z
closedAt: null
---

# record: write the card in schema 1, the one schema of every hub

## Motivation

Since v0.3.0, its first record of a tool, the action writes the card `catalog/<name>/index.json` as `schema: 2` (`schema/record.cue`), although no earlier form of that card ever existed: the number was taken to match install-action and brew-action. [octolab/skills](https://github.com/octolab/skills) has seven records, all of `schema: 2`.

The hubs of the line read one another's records, and [octolab/hugs](https://github.com/octolab/hugs) builds its pages from all of them. Today the number says different things in different hubs: [vanity-action](https://github.com/octomation/vanity-action) and [changelog-action](https://github.com/octomation/changelog-action) write `schema: 1`, the common core of the hubs is labelled version 1 in every schema that carries it, while install-action, brew-action and skills-action write the same core as `schema: 2`. Every reader then keeps a table of which number means what in which hub. The line moves to one rule: the card of every hub is `schema: 1`, and a number above 1 means a real change of the shape that every hub makes together.

## PoC

```console
$ jq .schema catalog/maintainer/index.json
1
```

## Acceptance criteria

- [ ] `publish` writes the card as `schema: 1` with the fields of today's `schema: 2`; `schema/record.cue` names one form of the card, and the documentation, the skill and the release note say so.
- [ ] The check of a catalog accepts a card of `schema: 1` and refuses a card of `schema: 2` with a message that names the fix: publish again, or the one command that rewrites the card.
- [ ] The seven cards of octolab/skills move to `schema: 1` in one commit, and the catalog site of that repository (`docs/hub/read.mjs` and its tests) reads them; its check in CI passes with the new release pinned.
- [ ] The build of octolab/hugs expects `schema: 1` for the skills records, and its copy of the records is taken again after the move.
- [ ] The plugins and skills the catalog serves stay the same byte for byte; only `index.json` changes.
- [ ] The move lands together with the same move in install-action (https://github.com/octomation/install-action/issues/11) and brew-action (https://github.com/octomation/brew-action/issues/9), so that no catalog site reads two meanings of one number.

## Out of scope

- The files of `history/<name>/` and the provenance file: they are `schema: 1` already.
- The fields of the card: this is a change of the number, not of the shape.
- vanity-action and changelog-action: they write `schema: 1` already.
