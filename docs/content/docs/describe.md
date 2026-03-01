---
title: "Describe a showcase, once"
description: "Run skills-action describe once, at a terminal, when preparing a skills showcase: a derived card and files of versions for every tool already in the showcase, written to the checkout for its owner to review and commit."
---

# Describe a showcase, once

A showcase can hold tools without a card of contract 1 of Hugs: a
hand-written record from before the action, or none at all. `describe` fills
it once, when its owner prepares the showcase: for every such tool it writes
a [derived card](/record/) and the files of the versions the showcase
already had. After that, cards are written by publications only: a tool's
[`publish`](/publish/), or its [publication again](/publish/#running-it-again)
by hand.

`describe` is not a command of the action and runs in no workflow, on no
schedule. It runs at a terminal, in a checkout of the showcase; it writes
files and commits nothing. The result is an ordinary change of the showcase,
which its owner reviews and commits.

## The run

From a clone of the action at its release tag, with Node.js 22 or later:

```bash
d="${TMPDIR:-/tmp}/skills-action-0.5.0"
[ -d "$d" ] || git clone --depth 1 --branch v0.5.0 https://github.com/octomation/skills-action "$d"
node "$d/bin/octolab-skills.mjs" describe ../skills \
  --links brew.links.json --links install.links.json
```

| Option | |
| :-- | :-- |
| `<showcase checkout>` | the showcase, the current directory by default; it must hold `plugins/` |
| `--links <file>` | the links file of another showcase; once per file; see [below](#the-links-of-the-neighbours) |
| `--repository owner/name` | the showcase, whose own link the neighbours leave out; the `origin` of the checkout by default |
| `--tool <tool>` | only this tool; all tools by default |
| `--out <dir>` | write the files there, in the layout of the showcase, and leave the checkout as it is |

The network is GET requests to the GitHub API only, with `GITHUB_TOKEN`, or
`gh auth token` when it is not set. Every card and every file of a version
is checked with the contract (`#SkillsRecord`, `#SkillsVersion`, with `cue`)
before it is written. Without `--out`, `describe` writes into the checkout
and runs [`vet`](/vet/) on it; with `--out` the checkout does not change and
is not checked.

```text
pilot: replaced-by-derived (example/pilot@v0.2.0); history: 2 new file(s) of 2 version(s)
rocket: kept (example/rocket@v1.2.0); history: 0 new file(s) of 2 version(s)
…
describe: 3 file(s) written; review and commit them:

chore(hub): describe 2 tool(s)

- pilot: replaced-by-derived
- rocket: kept
3 file(s) changed

Described-by: octomation/skills-action@v0.5.0
```

The message is a suggestion for the owner's commit. When `vet` fails, the
command fails and the files stay in the checkout to be fixed before a commit.
`plugin.json` and `marketplace.json` that the action did not write are off
its rule, and `vet` says so until each such tool publishes again.
A run that has nothing to change prints `describe: nothing to change`.

## What it writes

For every `plugins/<tool>/` with a `provenance.json`, `describe` reads
`catalog/<tool>/index.json` and does one of these things:

| Record | What `describe` does |
| :-- | :-- |
| a published card of the contract before (with `link` or `publisher`), which v0.3.3 and earlier wrote | skips the tool, with a note: a publication again with this version writes its card |
| a record of a newer schema than this version knows | skips the tool, with a note |
| a card of contract 1, profile `published` | keeps it: only a publication writes and changes it. A published card behind `provenance.json` is refused by `vet`, and the tool's publication again clears it |
| none, a hand-written record, or a `derived` card | writes a [derived card](/record/) whole, at the tag of `provenance.json`, with `thumb.png` next to it and `neighbors` from the links files; the other files of `catalog/<tool>/`, such as `icon.svg` and `og.png`, are deleted |

`describe` does not write `plugin.json` or the tool's entry of
`marketplace.json`: the tool's next publication brings them to
[the rule](/record/#pluginjson-and-the-marketplace-entry). It sets no tags
of the showcase.

A failure on one tool, such as a private repository, an API error or a tag
of `provenance.json` that is missing or points at another commit, leaves
that tool's files as they were and prints `<tool>: skipped:` with the
reason; the other tools go on.

## History

`describe` also writes a file `history/<tool>/<tag>.json` of the profile
`derived` for every version the showcase already had: by the showcase tags
`<tool>--vX.Y.Z` and the current `provenance.json`.

- `sha` is the commit of the publisher's tag, compared with the
  `provenance.json` at the showcase tag; when they differ, there is no file
  and a warning.
- The skills come from the same `provenance.json`; `tool_version_range` from
  the main `SKILL.md` at the showcase tag.
- `published_at`, `slogan` and `links.release` come from the release of the
  publisher's tag; `listed_at` is the date of the showcase tag, and `ref` is
  that tag.
- The file of the card's version is made from the card itself; without a
  showcase tag of that version, its `listed_at` and `ref` are `null`.

A fact that is not known is `null`, and a file of a version that exists
stays as it is. See [The record](/record/#history) for the fields.

## The links of the neighbours

A derived card shows the neighbours too. Each other showcase gives a links
file of all its tools: a JSON object keyed by repository id, each value the
link of that tool, `#…Ref` of the contract, with the field `repository`
besides; for a skills showcase it is
[`link --hub`](/docs/link/#every-tool-of-a-showcase). `describe` matches a tool by
`repository_id`, else by `repository` without regard to ASCII case, drops
`repository` and keeps the links in the order of the files, as `publish`
does with its input `links` (see [The neighbours](/publish/#the-neighbours)):
the link to this showcase itself is dropped, and links of no contract or two
links of one type to one showcase leave the card without neighbours, with a
warning.

## The repository of a tool

The line of the tool in `ownership.yml` names its repository by id, and
`describe` takes it. Without a line, a card names its repository by
`repository_id`. A tool with a hand-written record, or with none, has no
card to name it; `describe` then takes the id
that its files of versions `history/<tool>/` name, and, without them either,
reads the repository that `provenance.json` names, by its `owner/name`, from
GitHub, with a warning that names the id it found: a name can move to
another repository, an id does not, so check it before the commit. Files of
versions that name two repositories skip the tool: a plugin name belongs to
one repository. A tool described without a line gets one in `ownership.yml`,
the id it found and the repository's `owner/repo`, written with the rest
for review (a missing file is made); a kept card whose `repository_id` is
not the id of its line skips the tool. A file that does not parse stops
`describe`.

`describe` reads no gate: `PUB_SKILLS` admits publishers to `publish` and
holds no names. The option `--gate` of v0.3.4 is gone, and is refused as an
unknown option.
