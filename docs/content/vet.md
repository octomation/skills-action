---
title: "Vet a hub checkout"
description: "Check a skills hub checkout with skills-action vet: every card and history file against schema/record.cue and the rule of addresses, provenance.json, plugin.json and marketplace.json against the card, in the transition or the strict mode; and rewrite, which brings the cards of schema 2 to schema 1."
---

# Vet a hub checkout

`vet` checks the files of a hub checkout against `schema/record.cue` of the
action and against each other. It reads files only: no token, no API, no git.
The hub's CI runs it on every change, and [`describe`](/describe/) runs it
on the checkout it has written.

```yaml
- name: Check the hub
  uses: octomation/skills-action@v0.3.4
  with:
    command: vet
    mode: transition
```

It needs `cue` v0.18.0. `CUE_BIN` names the binary to use; without it, the
action takes `cue` from `PATH` when that is exactly v0.18.0, and otherwise
downloads `cue` v0.18.0 from its release and checks the archive against
the sha256 pinned in the action, on Linux and macOS, x64 and arm64.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `vet` |
| `path` | `.` | the hub checkout |
| `mode` | `transition` | `transition` or `strict`; see [Modes](#modes) |

`vet` has no outputs: it prints a `warning:` line per warning, a `FAIL` line
per problem and a summary, and fails the step on any problem. The hub
octolab/skills as v0.3.3 left it, before its [rewrite](#rewrite), in part:

```text
FAIL catalog/indexit/index.json: a card of schema 2, which skills-action v0.3.0 to v0.3.3 wrote; the card is schema 1 now, with its digest and link: publish indexit again, or rewrite the hub: octolab-skills rewrite --root <hub checkout>
FAIL history/indexit/v0.4.2.json: no install, the commands of its version, which skills-action v0.3.0 to v0.3.3 did not write; rewrite the hub: octolab-skills rewrite --root <hub checkout>
FAIL 38 problem(s); 0 cards (0 published, 0 derived), 7 plugins, 9 skill folders hashed, 31 history files, 31 tags, 7 marketplace entries, mode transition
```

and after it:

```text
OK 7 cards (4 published, 3 derived), 7 plugins, 9 skill folders hashed, 31 history files, 31 tags, 7 marketplace entries, mode transition
```

## What it checks

- Every `catalog/<tool>/index.json`: a card of `schema: 1`, `cue vet -c`
  against `#Record`, which holds every command of `link` to its form with
  the card's name and skills; the card's name equals its folder; its `link`
  is the one [the rule of addresses](/record/#the-link) gives at the hub of
  its `url`; every file it reads is a JSON object. A card of schema 2 is
  refused with its fix, [rewrite](#rewrite) or a publication again, and so
  is a hand-written record of hub-kit (`describe`, or a publication again).
- `catalog/<tool>/thumb.png`, when the record names it: a PNG whose first
  chunk is `IHDR` of 2400×1260 or 1200×630, at most 2 MiB.
- Every `plugins/<tool>/provenance.json` against `#Provenance`, and every
  skill folder it lists hashed (`octolab-skill-sha256-v1`) to its recorded
  digest, with no folder it doesn't list. The card's `tag` and `sha` equal
  the provenance's: a card behind it is refused, and the fix is a
  publication again of the tool (its `Hubs` workflow, run by hand with an
  empty tag). When they are equal, so are the list of skills and the card's
  `digest` and `digest.value` of the provenance.
- `plugin.json` under a card against `#Plugin` and
  [the rule](/record/#pluginjson-and-the-marketplace-entry), except
  `keywords`, which need the API. A wrong `name` or `repository` is an error
  in both modes.
- `.claude-plugin/marketplace.json` against `#Marketplace`: one entry per
  folder of `plugins/`, none extra or repeated, `source` by the rule, and a
  `description` equal to that of the tool's main `SKILL.md`. The header
  belongs to the hub and is not checked.

- Every `history/<tool>/<tag>.json` against `#History`: the file is named
  by its `tag`, names the tool first in `skills`, its `repository_id` is the
  record's, its `install` is the commands the rule gives for that version at
  the hub of the card (for a tool without a card, at the hub the checkout
  is: the hub of the other cards, else of its `origin`, else the one hub
  with a site), and the file of the
  record's version equals the record in the fields they share
  (`repository_id`, `tag`, `sha`, `published_at`, `slogan`, `links`,
  `notes` against the record's `neighbors.changelog` `{url, slogan}`,
  `profile`, `publisher`, the names of the skills and
  `tool_version_range`). A history
  without `plugins/<tool>/` is an error: a revoked tool takes its history
  with it. A record without the file of its version is a warning: a
  publisher on an old pin writes none.
- The hub's tags, when the checkout is the hub's repository and has
  `<tool>--v*` tags: each is `<tool>--v<version>`, and the version of every
  `provenance.json` has its tag. A checkout without tags gets a warning; check
  out with `fetch-depth: 0`.

## Modes

`transition` accepts what a hub holds while old pins of v0.1 and v0.2 still
publish; `strict` accepts the new rule only, once every tool has a card and
`catalog.json` lost its `tools`. A card is schema 1 in both modes.

| | `transition` (default) | `strict` |
| :-- | :-- | :-- |
| a card of schema 2, or a hand-written record | error, naming the fix | error, naming the fix |
| a folder `plugins/<tool>/` without a record | warning | error |
| a description in `marketplace.json` equal to `tools[<tool>].description` of `catalog.json` | warning: the tool's next publication restores it | error |
| `plugin.json` off the rule under a `derived` record (an old pin wrote it) | warning: the tool's next publication restores it | error |
| `plugin.json` off the rule under a `published` record (the new action wrote it) | error | error |
| a wrong `name` or `repository` in `plugin.json` | error; the name of `provenance.json` and another case are allowed | error; exactly `https://github.com/<repository of the record>` |
| a card behind `provenance.json`, `published` or `derived` | error: publish the tool again | error |
| `catalog.json` | only `tools[*].description` is read | not read |

A tool published by an old pin after its card was written turns the hub's CI
red in both modes: the card is behind the artifact, and the old pin writes
`plugin.json` with the author OctoLab, off the rule under a `published`
card, until the tool publishes again with this version: see
[Running it again](/publish/#running-it-again).

## Rewrite

`rewrite` brings the cards and the history files of a hub checkout to the
form of this version, in place and offline: a card of schema 2 becomes
schema 1 with the `digest` of `provenance.json` and its
[link](/record/#the-link), and every `history/<tool>/<tag>.json` gets
`install`. The plugins, the skills, `plugin.json` and `marketplace.json` stay
byte for byte. The hub is `--repository`, else the `origin` of the checkout;
a hub without a known site is refused.

```bash
npx --yes github:octomation/skills-action#v0.3.4 rewrite --root . --repository octolab/skills
npx --yes github:octomation/skills-action#v0.3.4 vet . --mode transition
```

It leaves, and names, a card behind its `provenance.json` (publish that tool
again), a card of another tool than its folder, a folder that is not a name,
a file of the history of another tool or tag, and anything that is not a
regular file or a directory: it follows no symbolic link and writes nothing
outside `--root`. It exits 1 when it left anything. A second run writes
nothing.

## Without the action

`vet` runs from a copy of the folder `schema/` alone, with `cue` v0.18.0 on
`PATH` or its path in `CUE_BIN`:

```bash
node schema/vet.mjs ../skills --mode strict
```

The definitions also work with `cue vet` directly: `#Record`, `#Provenance`,
`#Plugin`, `#Marketplace`, `#Gate`, `#History`, `#Link` and `#LinksFile`.
`#Record` and `#History` pin every command of a card and of a version to
its form, so a reader that runs only `cue vet` takes no other command; the
site of a hub and the name of its marketplace are a pattern there, and
`vet` holds them to the rule of the hub:

```bash
cue vet -c -d '#Record' schema/record.cue catalog/indexit/index.json
```

## The hub's CI

`vet` replaces the catalog part of the old `check`. `claude plugin validate`
and the hashing of the payloads are separate commands of the same package:

```yaml
- name: Check the hub
  uses: octomation/skills-action@v0.3.4
  with:
    command: vet
- name: Validate the plugins with Claude Code
  run: npx --yes github:octomation/skills-action#v0.3.4 claude-validate
- name: Inspect every published plugin
  run: |
    shopt -s nullglob
    for dir in plugins/*/; do
      npx --yes github:octomation/skills-action#v0.3.4 inspect "$(basename "${dir}")"
    done
```

`<sha>` is the commit of the release tag, the same in every line.

`claude-validate` runs `claude plugin validate --json` on the hub and on
every published plugin and fails on any error or warning; it needs `claude`
on `PATH`.

## The command

The same code runs as a command, with Node.js 22 or later and no npm
dependencies:

```text
octolab-skills check                                 the working copy before the tag; see Check
octolab-skills publish                               a released tag into the hub (the action's environment)
octolab-skills link [--hub <hub>]                    the link of a tool, or of every tool of a hub checkout; see Link
octolab-skills describe <hub> [options]              the first fill of a hub checkout, once, by its owner; see Describe
octolab-skills rewrite [--root <hub>] [--repository owner/name]  the cards and the history of a hub checkout in this version's form, in place; see Rewrite
octolab-skills vet <hub> [--mode transition|strict]  the hub checkout against the schema; needs cue
octolab-skills claude-validate                       claude plugin validate on the hub checkout; needs claude
octolab-skills inspect <tool>                        the published record of a tool as JSON, offline
octolab-skills discovery <hub> <listing.json>        what the skills CLI finds against what the hub publishes
```

`claude-validate` and `inspect` work on the current directory.
