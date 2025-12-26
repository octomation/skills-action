---
title: "The record"
description: "The record of a tool in a skills hub, schema 2: every field and where it comes from, the profiles published and derived, the neighbours, the history files, and the rule of plugin.json and the marketplace entry."
---

# The record

Every tool of a hub has a record, `catalog/<tool>/index.json`, of `schema: 2`.
Its core describes the project and is built from the repository, its release
and the files at the tag, never from an input; the fields of the channel
describe the skills. `schema/record.cue` of the action defines it, and
[`vet`](/vet/) checks it. Two commands write it, each in its profile:

| Profile | Written by | Where |
| :-- | :-- | :-- |
| `published` | [`publish`](/publish/) | the tool's `cd.hub.yml`, from the release tag, or a publication again by hand |
| `derived` | [`describe`](/describe/) | once, at a terminal, when the hub's owner prepares the hub; for a tool without a published record |

A publication again of the current version turns a `derived` record into a
`published` one.

As maintainer v0.6.2 is published:

```json
{
  "schema": 2,
  "profile": "published",
  "repository_id": 325270885,
  "repository": "octomation/maintainer",
  "tag": "v0.6.2",
  "sha": "8b73de35768ff20dada7cd4930983e92c0513ba4",
  "published_at": "2026-11-27T18:25:27Z",
  "slogan": "Room to breathe",
  "links": {
    "release": "https://github.com/octomation/maintainer/releases/tag/v0.6.2"
  },
  "publisher": "octomation/skills-action@v0.3.0",
  "project": {
    "name": "maintainer",
    "title": "I'm a maintainer",
    "about": "Contribution assistant for open-source projects.",
    "description": null,
    "emoji": "👨‍🔧",
    "url": "https://maintainer.octolab.org/",
    "kind": "service",
    "theme": "dev-workflow",
    "family": "octolab",
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "thumb": "thumb.png",
  "skills": [
    {
      "name": "maintainer",
      "summary": "Plans and applies fetch, reads status across checkouts, runs the local hub and plans contributions with the calendar.",
      "platforms": [ "macos", "linux" ]
    },
    {
      "name": "review",
      "summary": "Writes a code, issue or security review report of a repository in one fixed form, and checks the form.",
      "platforms": null
    }
  ],
  "tool_version_range": ">=0.6.2 <0.7.0",
  "platforms": [ "macos", "linux" ],
  "surface": { "embedded": true, "binary": "maintainer", "mcp": false },
  "guide": "https://maintainer.octolab.org/agents/",
  "neighbors": {
    "brew": {
      "url": "https://brew.octolab.org/maintainer/",
      "install": [ { "id": "brew", "command": "brew install octolab/tap/maintainer" } ],
      "service": true
    },
    "install": {
      "url": "https://install.octolab.org/catalog/maintainer/",
      "install": [ { "id": "curl", "command": "curl -sSf https://install.octolab.org/maintainer | sh -s -- -b ~/.local/bin" } ],
      "since": "v0.6.2",
      "platforms": [ "darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64" ]
    }
  }
}
```

The file is written with two spaces and non-ASCII characters escaped; the
example above is compacted and does not escape them.

## The core

The core is the same in every hub of the family: on one snapshot of a
repository, the core of a skills record equals the core of the other
channels' records. A value in a wrong form is `null` with a warning; only the
errors of form listed in [Check](/check/#refusals-and-warnings) refuse.

| Field | Source |
| :-- | :-- |
| `repository_id` | the GitHub id of the repository, which survives a rename or a transfer; `publish` compares it with the workflow's `GITHUB_REPOSITORY_ID` |
| `repository` | its current name, `owner/name` |
| `tag` | the release tag, `vX.Y.Z`; never `null` in this channel |
| `sha` | the commit the tag points at, after dereferencing |
| `published_at` | when GitHub published the release, UTC to the second |
| `slogan` | the name of the release `vX.Y.Z — Slogan.` without the tag and the closing period, at most 48 characters |
| `links.release` | the URL of the release |
| `project.title` | the first level-one heading of `README.md` at the tag; `null` for an empty or generic one |
| `project.about` | the description of the repository, without its leading emoji |
| `project.description` | the first paragraph of prose of `README.md` at the tag, at most 400 characters |
| `project.emoji` | the leading emoji of the description of the repository |
| `project.url` | the website of the repository, when it is a plain https URL |
| `project.kind` | the topic `kind--<value>`, or `template` for a template repository; in use today: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template`, `site` |
| `project.theme` | the topic `theme--<value>`; in use today: `agents`, `dev-workflow`, `knowledge`, `productivity`, `go-toolkit`, `platform` |
| `project.family` | the topic `family--<value>`; in use today: `octolab`, `tact`, `sparkle`, `hugs`, `lifeos` |
| `project.status` | the topic `status--<value>`; in use today: `active`, `experimental`, `legacy`; `active` without one |
| `project.archived`, `project.fork` | the flags of the repository |
| `project.upstream` | the parent of a fork, `owner/name`; `null` otherwise |
| `project.license` | the SPDX id GitHub found, never `NOASSERTION` |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB; it is copied next to the record as `catalog/<tool>/thumb.png` |

The values of the axes are open: any kebab-case value is accepted, and
[`check`](/check/#the-axes) notes one outside the values in use today. The
channel carries `thumb`, not `icon`: a record with `icon` is invalid.

## The fields of the channel

| Field | Source in `published` | Source in `derived` |
| :-- | :-- | :-- |
| `schema` | `2` | `2` |
| `profile` | `published` | `derived` |
| `publisher` | `octomation/skills-action@vX.Y.Z`, the version of the action that ran | the same |
| `project.name` | the input `tool`; the key of `PUB_SKILLS` | the folder `plugins/<tool>/` |
| `skills[].name` | `tool`, then `extra-skills` in order; the folders `skills/<name>` at the tag | the skills of `provenance.json` in order, the main one first |
| `skills[].summary` | `metadata.summary` of the skill's `SKILL.md`, one line of at most 160 characters, or `null` | the same, from the copy in the hub |
| `skills[].platforms` | `metadata.platforms` of the skill's `SKILL.md`, or `null` | the same, from the copy in the hub |
| `tool_version_range` | `metadata.tool-version-range` of the main `SKILL.md` | the same, from the copy in the hub |
| `platforms` | the input `platforms`; empty: `null` | `null` |
| `surface` | the inputs `embedded`, `binary`, `mcp`; `binary` is `null` exactly when `embedded` is `false` | `null` |
| `guide` | the input `guide`, an https URL; empty: `null` | `null` |
| `neighbors` | the input `links`, as the job `links` merged it; absent without links | the links files of `describe --links`; absent without them |

In the `derived` profile the core comes from the same sources, at the tag of
`provenance.json`: the repository is found by the id of the previous record,
or, for a hand-written record of schema 1 or none, by the id the gate
`PUB_SKILLS` gives for the tool. A tag without a GitHub release leaves
`published_at`, `slogan` and `links.release` `null` there; in `published`
they are required, since `publish` refuses a tag without a release.

## What is not in the record

- The version, the digests and the path of each skill in the repository:
  `plugins/<tool>/provenance.json`. The record's `tag` and `sha` equal its
  `source.tag` and `source.commit`.
- When the tool joined the hub and its versions: the hub tags
  `<tool>--vX.Y.Z` and the [history files](#history).
- Keywords and the description for agents: `plugin.json` and
  `marketplace.json`.

## The neighbours

`neighbors` holds what the other OctoLab hubs show of the tool, so its card
can link to them. The skills hub declares four neighbours and the fields it
keeps of each:

| Neighbour | Fields |
| :-- | :-- |
| `brew` | `url`, `install`, `service`, `service_url` |
| `install` | `url`, `install`, `since`, `platforms` |
| `vanity` | `url`, `install` |
| `changelog` | `url`, `slogan` |

`url` is an https URL and is required; `install` is a list of
`{id, command}`; `service` is a boolean; `service_url` and `slogan` (at most
48 characters) are one line; `since` is a tag; `platforms` is a list of
`os/arch`. Anything else is dropped; see
[The neighbours](/publish/#the-neighbours). A record holds what the publisher
passed at publication: it may differ from the neighbouring hub until the
next publication.

## History

Every version a tool has had in the hub keeps a file
`history/<tool>/<tag>.json` at the root of the hub, `#History` of schema 1.
As maintainer v0.6.2 was published again:

```json
{
  "schema": 1,
  "repository_id": 325270885,
  "tag": "v0.6.2",
  "sha": "8b73de35768ff20dada7cd4930983e92c0513ba4",
  "published_at": "2026-11-27T18:25:27Z",
  "listed_at": "2026-11-27T18:25:52Z",
  "slogan": "Room to breathe",
  "links": {
    "release": "https://github.com/octomation/maintainer/releases/tag/v0.6.2"
  },
  "profile": "published",
  "publisher": "octomation/skills-action@v0.3.0",
  "skills": [
    "maintainer",
    "review"
  ],
  "tool_version_range": ">=0.6.2 <0.7.0"
}
```

- `repository_id`, `tag`, `sha`, `published_at`, `slogan`, `links.release`,
  `profile` and `publisher` are those of the record of that version; `skills`
  are the names of its skills, the main one first, and `tool_version_range`
  its range, absent when it is not known.
- `listed_at` is when the version appeared in the hub: the time of the hub
  tag `<tool>--vX.Y.Z`, or of the commit of a new publication. A publication
  again, or a derived version turning `published`, keeps it.
- `notes`, `{url, slogan}`, is the `changelog` neighbour of that
  publication, when there was one.

`publish` writes the file of a new version, rewrites it on a publication
again, and writes only it for a tag older than the hub's version;
[`describe`](/describe/#history) writes `derived` files for the versions the
hub had before. A file's `sha` never changes: another commit for the same
tag is refused. [`vet`](/vet/) checks every file and that the file of the
record's version equals the record.

## plugin.json and the marketplace entry

`publish` writes `plugins/<tool>/.claude-plugin/plugin.json` by this rule, on
a new version and on a publication again, which also brings back to the rule
what an old pin wrote:

| Field | Value |
| :-- | :-- |
| `name` | the tool |
| `version` | `version` of `provenance.json` |
| `description` | `description` of the main `SKILL.md`: the text for agents |
| `author` | `{"name": "<owner>", "url": "https://github.com/<owner>"}`, the owner of the record's `repository` |
| `homepage` | `project.url`; absent when it is `null` |
| `repository` | `https://github.com/<repository>` |
| `license` | `project.license`; absent when it is `null` |
| `keywords` | the topics of the repository in the order of the API, without the topics of the axes (`kind--`, `theme--`, `family--`, `status--`); may be empty |

The tool's entry in `.claude-plugin/marketplace.json` is
`{"name": "<tool>", "description": <as in plugin.json>, "source": "./plugins/<tool>"}`.
`publish` replaces the tool's own entry in place, or appends it at the end; the header and the entries of other tools belong to the hub and
stay as they are.
