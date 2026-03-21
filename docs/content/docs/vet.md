---
title: "Vet a showcase checkout"
description: "Check a skills showcase checkout with skills-action vet: every card and file of a version against the contract of Hugs, and provenance.json, plugin.json and marketplace.json against the card."
---

# Vet a showcase checkout

`vet` checks the files of a showcase checkout against the contract of Hugs,
a copy of its package in `dist/schema/hugs/`, against the inventory definitions
of the action in `schema/inventory.cue`, and against each other. It reads
files only: no token, no API. The showcase's CI runs it on every change, and
[`describe`](/describe/) runs it on the checkout it has written.

```yaml
- name: Check the showcase
  uses: octomation/skills-action@v0.7.0
  with:
    command: vet
```

It needs `cue` v0.18.0. `CUE_BIN` names the binary to use; without it, the
action takes `cue` from `PATH` when that is exactly v0.18.0, and otherwise
downloads `cue` v0.18.0 from its release and checks the archive against
the sha256 pinned in the action, on Linux and macOS, x64 and arm64.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `vet` |
| `path` | `.` | the showcase checkout |
| `mode` | `transition` | `transition` or `strict`; see [Modes](#modes) |

`vet` has no outputs: it prints a `notice:` line per notice, a `warning:` line per warning (under the action a warning is a `::warning title=skills-action::` annotation and a notice a `::notice::` one, see [Where warnings show](/publish/#where-warnings-show)), a `FAIL` line
per problem and a summary, and fails the step on any problem. A showcase
with a card of skills-action v0.3.3, in part:

```text
FAIL catalog/rocket/index.json: not of contract 1: it carries link or publisher, as the records of skills-action v0.3.3 and earlier and the hand-written ones before them; publish rocket again with this version
FAIL 1 problem(s); 1 cards (1 published, 0 derived), 2 plugins (0 bundles), 3 skill folders hashed, 3 files of versions, 4 tags, 2 marketplace entries, mode transition
```

and once rocket publishes again:

```text
OK 2 cards (2 published, 0 derived), 2 plugins (0 bundles), 3 skill folders hashed, 4 files of versions, 4 tags, 2 marketplace entries, mode transition
```

## Modes

Each plugin uses one skill tree. `vet` compares `.antigravity-plugin/plugin.json` with `.claude-plugin/plugin.json`. A malformed or different native manifest fails immediately, including under a derived card. Native skills, bundle copies and generated indexes must fit within 24,000 UTF-8 body bytes after trimming outer whitespace.

`transition` allows the absence of the native directory for legacy writers only. A tool published or republished by skills-action v0.7.0 or later requires both manifests. So does a bundle built by Hugs v0.4.0 or later. `strict` requires both for every current entry. See [Migrating](/migrate/).

The mode is about the inventory of the tools that have not published with
this version yet: their cards are derived, and `plugin.json` and the
entries of `marketplace.json` are as an old pin of the publisher wrote
them.

- `transition`, the default, accepts under a derived card a `plugin.json`
  and a marketplace entry off the rule, as warnings: the next publication
  of the tool restores the rule. It accepts a `plugin.json` whose
  `repository` is the one of `provenance.json`, in any case (a renamed
  repository), a plugin without its card yet, and a tag of a published
  version or a `ref` not yet in the checkout.
- `strict` accepts the rule only. A showcase moves to it once every tool
  has published with this version.

In both modes the identity of `plugin.json` (`name`, a `repository` of
another repository) is an error, and so is a record of the contract before:
the modes are about the inventory, not about the cards.

## What it checks

- Every `catalog/<tool>/index.json`: a card of `schema: 1` and
  `type: "skills"`, `cue vet -c` against `#SkillsRecord` of the package;
  `project.name` equals its folder; every file it reads is a JSON object. A
  record that carries `link` or `publisher`, as the cards of v0.3.3 and
  earlier and the hand-written records before them do, is refused with its
  fix: a publication again with this version.
- `catalog/<tool>/thumb.png`, when the card names it: a PNG whose first
  chunk is `IHDR` of 2400×1260 or 1200×630, at most 2 MiB.
- Every `plugins/<tool>/provenance.json` against `#Provenance`, and every
  skill folder it lists hashed (`octolab-skill-sha256-v1`) to its recorded
  digest, with no folder it doesn't list; a file name that is no UTF-8 is
  refused, since the digest hashes paths as UTF-8. Every plugin has a card (in
  `transition`, a plugin without one yet is a warning). The
  card's `tag` and `sha` equal the provenance's: a card behind it is
  refused, and the fix is a publication again of the tool (its `Hubs`
  workflow, run by hand with an empty tag). When they are equal, so are the
  list of skills and the card's `digest` and `digest.value` of the
  provenance.
- `plugin.json` under a card against `#Plugin` and
  [the rule](/record/#pluginjson-and-the-marketplace-entry), except
  `keywords`, which need the API: `name` is the tool, `repository` is
  exactly `https://github.com/<repository of the card>` (in `transition`,
  that of `provenance.json` too, in any case). Off the rule under a derived
  card is a warning in `transition`.
- `.claude-plugin/marketplace.json` against `#Marketplace`: one entry per
  folder of `plugins/`, none extra or repeated, `source` by the rule, and a
  `description` equal to that of the tool's main `SKILL.md` (another under
  a derived card is a warning in `transition`). The header belongs to the
  showcase and is not checked.
- Every `history/<tool>/<tag>.json` against `#SkillsVersion`: the file is
  named by its `tag`, has `ref` equal to `<tool>--<tag>` or `null`, and the file of the
  card's version equals the card in the
  fields they share (`schema`, `type`, `profile`, `repository_id`, `tag`,
  `sha`, `published_at`, `slogan`, `links`, `notes` against the release note
  of the card's link to changelog, `written_by`, the names of the skills and
  `tool_version_range`). A file that carries `install` or `publisher` is of
  the contract before and refused with the same fix as a card. A history
  without `plugins/<tool>/` is an error: a revoked tool takes its history
  with it. A card without the file of its version is an error: publish
  writes both in one commit.
- The showcase's tags, when the checkout is the showcase's repository and
  has `<tool>--v*` tags: each is `<tool>--v<version>`, or an error. A
  version of a `provenance.json` without its tag, or a `ref` of a file of a
  version that is not a tag, is a warning in `transition` (publish sets the
  tag right after its commit) and an error in `strict`. A checkout without tags gets a warning; check out with
  `fetch-depth: 0`.

- A plugin name belongs to the repository of its line in `ownership.yml`
  (see [ownership.yml](/publish/#ownershipyml)): the file is at the root of
  the showcase and parses (`ownership.yml is missing; every showcase holds
  its names in it`, `ownership.yml:<n>: …`); every plugin name with records,
  its card, files of versions or plugin, has a line (`<name> has records but
  no line in ownership.yml`); every card and file of a version names the id
  of its line (`<path>: repository <id> does not hold <name>; ownership.yml
  gives it to <label> (<id>)`). A line without records reserves the name.
  `publish` claims a free name and refuses a held one by the same file; a
  renamed repository keeps its id.
- A bundle, a folder `plugins/<bundle>/` whose name is a key of `bundles`
  in the showcase's `hugs.json`, is checked as a bundle, not as a tool; see
  [Bundles](#bundles).
- A skill name is unique inside its plugin (`provenance.json` keys its
  skills). The same name in two plugins, such as `maintainer:review` and
  `other:review`, passes with a notice: the marketplace keeps them apart,
  but the skills CLI installs only the first of two skills of one name.

## Bundles

A showcase may declare bundles in its `hugs.json`, plugins that Hugs
builds (`hugs bundle`) from the skills its tools published:
`"bundles": {"<bundle>": {"description": "…", "skills": {"<name>": "<plugin>:<skill>"}}}`.
A `hugs.json` that declares bundles is checked against `#Showcase` of the
package first. Every declared bundle has its folder `plugins/<bundle>/`,
and for it, instead of the checks of a tool:

- no `provenance.json`, no card, no history and no tag `<bundle>--v*`: a
  folder with `provenance.json` is a tool, and a bundle does not take its
  name;
- `bundle.json` against `#Bundle` of `schema/inventory.cue`, naming the
  bundle, with the skills and their sources (`from`) of `hugs.json`;
  `.claude-plugin/plugin.json` against `#BundlePlugin`, closed: the name of
  the bundle, the description of `hugs.json` and the `owner` of the
  marketplace as `author`, no `version` and nothing else; an entry of
  `.claude-plugin/marketplace.json` with `source` `./plugins/<bundle>`, the
  description of `hugs.json` and no `version`;
- integrity, an error in both modes: the folder holds exactly what
  `hugs bundle` writes, regular files only (no symbolic link at any level,
  no file name that is no UTF-8), each JSON file with every key once:
  `.antigravity-plugin/plugin.json`, `.claude-plugin/plugin.json`, `README.md`, `bundle.json`, a folder
  `skills/<name>/` per skill and the index `skills/<bundle>/SKILL.md`, named
  as the bundle. Every copy hashes to the `copy` that `bundle.json` records
  and its `SKILL.md` names it by its name in the bundle; a copy under the
  name of its source is a byte copy, its `copy` equal to its `source`. When
  a source still hashes to the `source` of `bundle.json`, the digest its
  `provenance.json` records, the copy is that source with only the value of
  `name` in the frontmatter of `SKILL.md` replaced, as `hugs bundle`
  replaces it: by the name in double quotes, every other byte kept;
- freshness, a warning in both modes: a source published again since the
  bundle was built, or a source the showcase no longer holds (its tool
  revoked, or a release without that skill). The showcase builds its
  bundles again after a publication; `hugs bundle --mode check` is the
  strict check, and `revoke` passes. A renamed copy whose source moved on
  or left is checked only against the `copy` that `bundle.json` records,
  since vet no longer has the bytes it was copied from: the digest guards
  against an accidental edit, and anyone who can push to the showcase can
  rewrite both;
- the name of the bundle has its line in `ownership.yml`, so that no tool
  takes it.

A folder without `provenance.json` that `hugs.json` does not declare is an
error, as before, and so is a declared bundle without its folder: commit
the declaration with what `hugs bundle --mode write` builds.

`vet` knows no address and no command: Hugs makes them from the facts. It
reads no `PUB_SKILLS`: the gate admits publishers to `publish`, and the
names are the showcase's, in its `ownership.yml`.

## Without the action

`vet` runs from a copy of the folder `schema/` alone, with `cue` v0.18.0 on
`PATH` or its path in `CUE_BIN`:

```bash
node schema/vet.mjs ../skills
```

The definitions also work with `cue vet` directly: `#SkillsRecord`,
`#SkillsVersion` and `#SkillsRef` of the package in `dist/schema/hugs/`, and
`#Provenance`, `#Bundle`, `#BundlePlugin`, `#Plugin`, `#Marketplace` and `#Gate` (the form of
`PUB_SKILLS`, `{"<repository id>": "owner/repo"}`) of
`schema/inventory.cue`:

```bash
cue vet -c -d '#SkillsRecord' dist/schema/hugs/*.cue catalog/rocket/index.json
cue vet -c -d '#Plugin' schema/inventory.cue plugins/rocket/.antigravity-plugin/plugin.json
cue vet -c -d '#Plugin' schema/inventory.cue plugins/rocket/.claude-plugin/plugin.json
```

## The showcase's CI

`vet` replaces the catalog part of the old `check`. `claude plugin validate`
and the hashing of the payloads are separate commands of the same package:

```yaml
- name: Check the showcase
  uses: octomation/skills-action@v0.7.0
  with:
    command: vet
- name: Validate the plugins with Claude Code
  run: npx --yes github:octomation/skills-action#v0.7.0 claude-validate
- name: Inspect every published plugin
  run: |
    shopt -s nullglob
    for dir in plugins/*/; do
      [ -f "${dir}provenance.json" ] || continue # a bundle has no tag to inspect
      npx --yes github:octomation/skills-action#v0.7.0 inspect "$(basename "${dir}")"
    done
```

`claude-validate` runs `claude plugin validate --json` on the showcase and
on every published plugin and fails on any error or warning; it needs
`claude` on `PATH`.

## The command

The same code runs as a command, with Node.js 22 or later and no npm
dependencies:

```text
octolab-skills check                                 the working copy before the tag; see Check
octolab-skills publish                               a released tag into the showcase (the action's environment)
octolab-skills link [--hub <dir>]                    the link of a tool, or of every tool of a showcase checkout; see Link
octolab-skills describe <showcase> [options]         derived cards and files of versions of a showcase checkout, by its owner; see Describe
octolab-skills vet <showcase> [--mode M]             the showcase checkout against the contract and its inventory; needs cue
octolab-skills claude-validate                       claude plugin validate on the showcase checkout; needs claude
octolab-skills inspect <tool>                        the published plugin of a tool, offline
octolab-skills discovery <showcase> <listing.json>   what the skills CLI finds against what the showcase publishes
```

`claude-validate` and `inspect` work on the current directory.
