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
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-09T10:41:24Z
updatedAt: 2026-12-25T11:04:44Z
lastEditedAt: 2026-12-25T11:04:44Z
closedAt: null
---

# record: write the card in schema 1, the one schema of every hub

## Motivation

Since v0.3.0, its first record of a tool, the action writes the card `catalog/<name>/index.json` as `schema: 2` (`schema/record.cue`), although no earlier form of that card ever existed: the number was taken to match install-action and brew-action. [octolab/skills](https://github.com/octolab/skills) has seven records, all of `schema: 2`.

The hubs of the line read one another's records, and [octolab/hugs](https://github.com/octolab/hugs) builds its pages from all of them. Today the number says different things in different hubs: [vanity-action](https://github.com/octomation/vanity-action) and [changelog-action](https://github.com/octomation/changelog-action) write `schema: 1`, the common core of the hubs is labelled version 1 in every schema that carries it, while install-action, brew-action and skills-action write the same core as `schema: 2`. Every reader then keeps a table of which number means what in which hub. The line moves to one rule: the card of every hub is `schema: 1`, and a number above 1 means a real change of the shape that every hub makes together. The move also adds fields: the shape of the card grows within schema 1, by fields that a reader of schema 1 may ignore.

The catalog sites of the line also move onto one build, the build of octolab/hugs, and that build knows no hub by name: what a page of a catalog shows comes from the records. Today the build repeats the rule of addresses and commands of every hub, and the copies already drift: the command of brew is written with `--formula` by the sites and without it by brew-action, the command of the skills binary differs between skills-action and the build, and the `wget` way of install exists only in the build. The action already computes the link of a release for its neighbours with `link`; the card now carries that link for itself, and the file of a version carries the command that installs that version. A record that the action can see is behind its source stops the catalog's check instead of being shown softly.

## PoC

```console
$ jq .schema catalog/maintainer/index.json
1
```

## Acceptance criteria

- [ ] `publish` writes the card as `schema: 1` with the fields of today's `schema: 2`; `schema/record.cue` names one form of the card, and the documentation, the skill and the release note say so.
- [ ] The check of a catalog accepts a card of `schema: 1` and refuses a card of `schema: 2` with a message that names the fix: publish again, or the one command that rewrites the card.
- [ ] The seven cards of octolab/skills move to `schema: 1` in one commit, and the catalog site of that repository (`docs/hub/read.mjs` and its tests) reads them; its check in CI passes with the new release pinned.
- [x] The build of octolab/hugs expects `schema: 1` for the skills records, and its copy of the records is taken again after the move.
- [x] The plugins and skills the catalog serves stay the same byte for byte; only `index.json` and the files of `history/` change.
- [ ] The move lands together with the same move in vanity-action (https://github.com/octomation/vanity-action/issues/9), install-action (https://github.com/octomation/install-action/issues/11) and brew-action (https://github.com/octomation/brew-action/issues/9), so that no catalog site reads two meanings of one number.
- [ ] The card carries its own link: `url` of the page and the commands of every way, `claude`, `codex`, `skills` and `binary` when the tool embeds the skills, each whole; `link` gives the neighbours the same commands.
- [x] The card carries the `digest` of what it installs, the one the provenance file holds today.
- [ ] `history/<name>/<tag>.json` carries the command that installs that version, `claude plugin marketplace add octolab/skills#<tool>--v<X.Y.Z>` and its equivalents.
- [x] `check` refuses a record that is behind `plugins/` and its provenance, and names the fix.

## Out of scope

- The number of the files of `history/<name>/` and of the provenance file: they are `schema: 1` already.
- The names of the new fields: the action chooses and documents them; the build of octolab/hugs reads what the action documents.
- The build of octolab/hugs and the catalog sites: they move in their own repositories once the records carry the link.
- vanity-action and changelog-action: they write `schema: 1` already.
