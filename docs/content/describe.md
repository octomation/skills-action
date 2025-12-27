---
title: "Describe a hub, once"
description: "Run skills-action describe once, at a terminal, when preparing a skills hub: a derived record and history files for every tool already in the hub, written to the checkout for its owner to review and commit."
---

# Describe a hub, once

A hub that held skills before v0.3.0 has tools without a card of the
current contract: a hand-written record of hub-kit, or none at all.
`describe` fills it once, when its owner prepares the hub: for every tool it
writes a [derived record](/record/) and the history of the versions the hub
already had. After that, records are written by publications only: a tool's
[`publish`](/publish/), or its [publication again](/publish/#running-it-again)
by hand.

`describe` is not a command of the action and runs in no workflow, on no
schedule. It runs at a terminal, in a checkout of the hub; it writes files
and commits nothing. The result is an ordinary change of the hub, which its
owner reviews and commits.

## The run

From a clone of the action at its release tag, with Node.js 22 or later:

```bash
d="${TMPDIR:-/tmp}/skills-action-0.3.4"
[ -d "$d" ] || git clone --depth 1 --branch v0.3.4 https://github.com/octomation/skills-action "$d"
node "$d/bin/octolab-skills.mjs" describe ../skills \
  --links brew=brew.links.json --links install=install.links.json \
  --gate gate.json
```

| Option | |
| :-- | :-- |
| `<hub checkout>` | the hub, the current directory by default; it must hold `plugins/` |
| `--links <channel>=<file>` | the links file of a neighbour hub, one per channel: `brew`, `install`, `vanity` or `changelog`; see [below](#the-links-of-the-neighbours) |
| `--gate <file>` | the value of `PUB_SKILLS`, saved by the owner; see [below](#the-gate-file) |
| `--repository owner/name` | the hub, whose site the cards link to; the `origin` of the checkout by default. A hub without a known site is refused |
| `--tool <tool>` | only this tool; all tools by default |
| `--out <dir>` | write the files there, in the layout of the hub, and leave the checkout as it is |

The network is GET requests to the GitHub API only, with `GITHUB_TOKEN`, or
`gh auth token` when it is not set. Without `--out`, `describe` writes into
the checkout and runs [`vet`](/vet/) on it in the `transition` mode; with
`--out` the checkout does not change and is not checked.

```text
indexit: replaced-by-derived (octopot/indexit@v0.4.2); history: 3 new file(s) of 3 version(s)
maintainer: replaced-by-derived (octomation/maintainer@v0.6.2); history: 5 new file(s) of 5 version(s)
reminders: replaced-by-derived (tact-app/reminders@v0.1.0); history: 1 new file(s) of 1 version(s)
…
describe: 14 file(s) written; review and commit them:

chore(hub): describe 3 tool(s)

- indexit: replaced-by-derived
- maintainer: replaced-by-derived
- reminders: replaced-by-derived
14 file(s) changed

Described-by: octomation/skills-action@v0.3.4
```

The message is a suggestion for the owner's commit. When `vet` fails, the
command fails and the files stay in the checkout to be fixed before a commit.
A run that has nothing to change prints `describe: nothing to change`.

## What it writes

For every `plugins/<tool>/` with a `provenance.json`, `describe` reads
`catalog/<tool>/index.json` and does one of three things:

| Record | What `describe` does |
| :-- | :-- |
| a card of schema 2, which v0.3.0 to v0.3.3 wrote | skips the tool, with a note: [`rewrite`](/vet/#rewrite) brings the hub's cards to schema 1 first |
| a card of schema 1, profile `published` | keeps it: only a publication writes and changes it. A published card behind `provenance.json` is refused by `vet`, and the tool's publication again clears it |
| none, a hand-written record of hub-kit, or a `derived` card | writes a [derived record](/record/) whole, at the tag of `provenance.json`, with `thumb.png` next to it and `neighbors` from the links files; the other files of `catalog/<tool>/`, such as `icon.svg` and `og.png` of schema 1, are deleted |

`describe` does not write `plugin.json` or the tool's entry of
`marketplace.json`: the tool's next publication brings them to
[the rule](/record/#pluginjson-and-the-marketplace-entry). It sets no hub
tags.

A failure on one tool, such as a private repository, an API error or a tag
of `provenance.json` that is missing or points at another commit, leaves
that tool's files as they were and prints `<tool>: skipped:` with the
reason; the other tools go on.

## History

`describe` also writes a file `history/<tool>/<tag>.json` of the profile
`derived` for every version the hub already had: by the hub tags
`<tool>--vX.Y.Z` and the current `provenance.json`.

- `sha` is the commit of the publisher's tag, compared with the
  `provenance.json` at the hub tag; when they differ, there is no file and a
  warning.
- The skills come from the same `provenance.json`; `tool_version_range` from
  the main `SKILL.md` at the hub tag.
- `published_at`, `slogan` and `links.release` come from the release of the
  publisher's tag; `listed_at` is the date of the hub tag.
- The file of the record's version is made from the record itself.

A fact that is not known is not written, and a history file that exists
stays as it is. See [The record](/record/#history) for the fields.

## The links of the neighbours

A derived record shows the neighbours too. Each neighbour hub gives a links
file of all its tools, keyed by repository id; for the skills hub it is
[`link --hub`](/link/#every-tool-of-a-hub). `describe` matches a tool by
`repository_id`, else by `repository` without regard to ASCII case, and
keeps the fields the skills hub declares for each channel, as `publish` does
with its input `links` (see [The neighbours](/publish/#the-neighbours)).

## The gate file

`describe` describes what already lies in the hub, so the gate is not a
permission for it. But a tool with a hand-written record of hub-kit, or
with none, has no `repository_id` to find its repository by; `describe` then
takes the id from `PUB_SKILLS[<tool>]`. The owner saves the value of the
variable to a file and passes it in `--gate`; `describe` never prints it.

- The file is read only when the hub holds such a tool. Then an empty file,
  or one that is not a JSON object of repository ids, fails the run before
  anything is written.
- A tool without a key in the gate is skipped, with a note.
- Once every tool has a card, `--gate` is not needed.
