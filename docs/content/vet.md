---
title: "Vet a hub checkout"
description: "Check a skills hub checkout with skills-action vet: every record and history file against schema/record.cue, provenance.json, plugin.json and marketplace.json against the record, in the transition or the strict mode."
---

# Vet a hub checkout

`vet` checks the files of a hub checkout against `schema/record.cue` of the
action and against each other. It reads files only: no token, no API, no git.
The hub's CI runs it on every change, and [`describe`](/describe/) runs it
on the checkout it has written.

```yaml
- name: Check the hub
  uses: octomation/skills-action@v0.3.3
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
per problem and a summary, and fails the step on any problem. A hub of three
hand-written records, before its first `describe`:

```text
warning: .claude-plugin/marketplace.json: indexit has the description of catalog.json; the next publication of indexit restores the rule
warning: .claude-plugin/marketplace.json: maintainer has the description of catalog.json; the next publication of maintainer restores the rule
warning: .claude-plugin/marketplace.json: reminders has the description of catalog.json; the next publication of reminders restores the rule
OK 3 records (schema 2: 0, 0 published, 0 derived; schema 1: 3), 3 plugins, 3 skill folders hashed, 0 history files, 3 tags, 3 marketplace entries, mode transition
```

## What it checks

- Every `catalog/<tool>/index.json`: `cue vet -c` against `#RecordV2`
  (`#RecordStrict` in the strict mode), a record of schema 1 against
  `#RecordV1`; the record's name equals its folder; every file it reads is a
  JSON object.
- `catalog/<tool>/thumb.png`, when the record names it: a PNG whose first
  chunk is `IHDR` of 2400×1260 or 1200×630, at most 2 MiB.
- Every `plugins/<tool>/provenance.json` against `#Provenance`, and every
  skill folder it lists hashed (`octolab-skill-sha256-v1`) to its recorded
  digest, with no folder it doesn't list. Under a
  record of schema 2, its `tag` and `sha` equal the provenance's, and, when
  they do, so does the list of skills.
- `plugin.json` under a record of schema 2 against `#Plugin` and
  [the rule](/record/#pluginjson-and-the-marketplace-entry), except
  `keywords`, which need the API. A wrong `name` or `repository` is an error
  in both modes.
- `.claude-plugin/marketplace.json` against `#Marketplace`: one entry per
  folder of `plugins/`, none extra or repeated, `source` by the rule, and a
  `description` equal to that of the tool's main `SKILL.md`. The header
  belongs to the hub and is not checked.

- Every `history/<tool>/<tag>.json` against `#History`: the file is named
  by its `tag`, its `repository_id` is the record's, and the file of the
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

`transition` accepts what a hub holds while publishers move to v0.3.0 and old
pins of v0.1 and v0.2 still publish; `strict` accepts the new rule only, once
every tool has a record of schema 2 and `catalog.json` lost its `tools`.

| | `transition` (default) | `strict` |
| :-- | :-- | :-- |
| a record of schema 1 | accepted | error |
| a folder `plugins/<tool>/` without a record | warning | error |
| a description in `marketplace.json` equal to `tools[<tool>].description` of `catalog.json` | warning: the tool's next publication restores it | error |
| `plugin.json` off the rule under a `derived` record (an old pin wrote it) | warning: the tool's next publication restores it | error |
| `plugin.json` off the rule under a `published` record (the new action wrote it) | error | error |
| a wrong `name` or `repository` in `plugin.json` | error; the name of `provenance.json` and another case are allowed | error; exactly `https://github.com/<repository of the record>` |
| a record behind `provenance.json`, `published` or `derived` | warning: the tool's next publication brings it up | warning |
| `catalog.json` | only `tools[*].description` is read | not read |

A tool published by an old pin after its record was published usually turns
the hub's CI red in both modes: the old pin writes `plugin.json` with the
author OctoLab, off the rule under a `published` record, until the tool
publishes again with v0.3.0: see
[Running it again](/publish/#running-it-again).

## Without the action

`vet` runs from a copy of the folder `schema/` alone, with `cue` v0.18.0 on
`PATH` or its path in `CUE_BIN`:

```bash
node schema/vet.mjs ../skills --mode strict
```

The definitions also work with `cue vet` directly: `#Record` (both forms),
`#RecordStrict`, `#RecordV2`, `#RecordV1`, `#Provenance`, `#Plugin`,
`#Marketplace`, `#Gate`, `#History`, `#Link` and `#LinksFile`:

```bash
cue vet -c -d '#Record' schema/record.cue catalog/indexit/index.json
```

## The hub's CI

`vet` replaces the catalog part of the old `check`. `claude plugin validate`
and the hashing of the payloads are separate commands of the same package:

```yaml
- name: Check the hub
  uses: octomation/skills-action@v0.3.3
  with:
    command: vet
- name: Validate the plugins with Claude Code
  run: npx --yes github:octomation/skills-action#v0.3.3 claude-validate
- name: Inspect every published plugin
  run: |
    shopt -s nullglob
    for dir in plugins/*/; do
      npx --yes github:octomation/skills-action#v0.3.3 inspect "$(basename "${dir}")"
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
octolab-skills vet <hub> [--mode transition|strict]  the hub checkout against the schema; needs cue
octolab-skills claude-validate                       claude plugin validate on the hub checkout; needs claude
octolab-skills inspect <tool>                        the published record of a tool as JSON, offline
octolab-skills discovery <hub> <listing.json>        what the skills CLI finds against what the hub publishes
```

`claude-validate` and `inspect` work on the current directory.
