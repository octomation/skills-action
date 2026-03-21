---
title: "The record"
description: "The card of a tool in a skills showcase, #SkillsRecord of the contract of Hugs: every field and where it comes from, the digest, the profiles published and derived, the neighbours, the files of versions with their showcase tag, and the rule of plugin.json and the marketplace entry."
---

# The record

Every tool of a skills showcase has a record, its card,
`catalog/<tool>/index.json`: `#SkillsRecord` of contract 1 of Hugs, the
package copied into `dist/schema/hugs/` of the action. Its core describes the
project and is built from the repository, its release and the files at the
tag, never from an input; the fields of the channel describe the skills;
`digest` says what the card installs. The card holds facts only: no address
of a page and no command. Hugs builds the page of the card and the commands
that install the skills from these facts and from the configuration of the
showcase. `publish` and `describe` check every card with cue against the
package before they write it, and [`vet`](/vet/) checks it in the showcase.
Two commands write it, each in its profile:

| Profile | Written by | Where |
| :-- | :-- | :-- |
| `published` | [`publish`](/publish/) | the tool's `cd.hub.yml`, from the release tag, or a publication again by hand |
| `derived` | [`describe`](/describe/) | at a terminal, when the showcase's owner prepares the showcase; for a tool without a published card |

A publication again of the current version turns a `derived` card into a
`published` one.

As rocket v1.2.0 of the synthetic family of the contract is published:

```json
{
  "schema": 1,
  "type": "skills",
  "profile": "published",
  "repository_id": 700000001,
  "repository": "acme/rocket",
  "tag": "v1.2.0",
  "sha": "5b7a9aba9e46ca6d6382553aff33fee77268ddfd",
  "published_at": "2026-11-15T10:30:00Z",
  "slogan": "Launch from anywhere",
  "links": {
    "release": "https://github.com/acme/rocket/releases/tag/v1.2.0"
  },
  "written_by": "octomation/skills-action@v0.7.0",
  "project": {
    "name": "rocket",
    "title": "Rocket",
    "about": "Launches local services from the command line.",
    "description": "Rocket starts, watches and stops the services of a project on a laptop, with one command for each.",
    "emoji": "🚀",
    "url": "https://rocket.acme.example/",
    "kind": "cli",
    "theme": "dev-workflow",
    "family": "acme",
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "neighbors": [
    { "type": "install", "showcase": "example/install", "name": "rocket", "tag": "v1.2.0", "since": "v1.0.0", "platforms": [ "darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64" ] },
    { "type": "brew", "showcase": "example/homebrew-tap", "name": "rocket", "tag": "v1.2.0", "package": "formula", "service": true },
    { "type": "vanity", "showcase": "example/vanity", "name": "rocket", "tag": "v1.2.0", "module": "go.example.org/rocket", "main_packages": [ "go.example.org/rocket/cmd/rocket" ] },
    { "type": "changelog", "showcase": "example/changelog", "name": "rocket", "tag": "v1.2.0", "notes": "https://rocket.acme.example/changelog/v1.2.0/", "slogan": "Launch from anywhere" }
  ],
  "thumb": null,
  "skills": [
    {
      "name": "rocket",
      "summary": "Starts and stops the services of a project.",
      "platforms": [ "linux", "macos" ]
    }
  ],
  "tool_version_range": ">=1.2.0 <1.3.0",
  "platforms": [ "linux", "macos" ],
  "surface": { "embedded": true, "binary": "rocket", "mcp": false },
  "guide": "https://rocket.acme.example/agents/",
  "digest": "sha256:07a49b123ce27c8fcc117d67c850160220016fb54e0cbd0d3c15957f583337b0"
}
```

The file is written with two spaces, UTF-8 as is, and a final newline; the
example above is compacted. Every field is there: a value that is not known
is `null`, and the fields go in the order above.

## The core

The core is `#Core` of the package, the same in every showcase of the
family: on one snapshot of a repository, the core of a skills card equals
the core of the other channels' cards. A value in a wrong form is `null`
with a warning; only the errors of form listed in
[Check](/check/#refusals-and-warnings) refuse.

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
| `project.series` | the optional `series--<slug>` topic within the project's family |
| `project.guides` | one or both of `human` and `agent` from `.github/hugs.json` at the release commit, relative to `project.url` |
| `project.status` | the topic `status--<value>`; in use today: `active`, `experimental`, `legacy`; `active` without one |
| `project.archived`, `project.fork` | the flags of the repository |
| `project.upstream` | the parent of a fork, `owner/name`; `null` otherwise |
| `project.license` | the SPDX id GitHub found, never `NOASSERTION` |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB; it is copied next to the record as `catalog/<tool>/thumb.png` |

A project can omit either field. A series groups related projects inside
one family. The same series name in a different family names another group.
A tool can join or leave a series when its current card is refreshed.
Changing the guide paths takes a new release. Moving the website only
takes a refresh of the card.

For example, a tool with the website `https://example.org/tools/editor`
and the following `.github/hugs.json` links readers to
`https://example.org/tools/editor/docs/` and agents to
`https://example.org/tools/editor/docs/agents/`.

```json
{"guides":{"human":"docs/","agent":"docs/agents/"}}
```

Upgrade the showcase's validator and Hugs before publishing either field.
Older readers of contract 1 refuse the new fields. A card without them
remains valid.

[`check`](/check/#the-axes) reports unfamiliar kinds, themes, families and
statuses. Series names are open. The channel carries `thumb` only. A record
with `icon` is invalid.

## The fields of the channel

| Field | Source in `published` | Source in `derived` |
| :-- | :-- | :-- |
| `schema` | `1`, the number of the contract | the same |
| `type` | `skills` | the same |
| `profile` | `published` | `derived` |
| `written_by` | `octomation/skills-action@vX.Y.Z`, the version of the action that wrote the card | the same |
| `project.name` | the input `tool`, the plugin name, which belongs to the repository of its line in `ownership.yml` | the folder `plugins/<tool>/` |
| `neighbors` | the input `links`: the links of the other channels of the release; `[]` without them. See [The neighbours](#the-neighbours) | the links files of `describe --links`; `[]` without them |
| `skills[].name` | `skills` in order (default `tool`); the folders `skills/<name>` at the tag | the skills of `provenance.json` in order, the main one first |
| `skills[].summary` | `metadata.summary` of the skill's `SKILL.md`, one line of at most 160 characters, or `null` | the same, from the copy in the showcase |
| `skills[].platforms` | `metadata.platforms` of the skill's `SKILL.md`, or `null` | the same, from the copy in the showcase |
| `tool_version_range` | `metadata.tool-version-range` of the main `SKILL.md` | the same, from the copy in the showcase |
| `platforms` | the input `platforms`; empty: `null` | `null` |
| `surface` | `embedded`, `binary` and `mcp`. Optional `agents` lists the `binary-agents` targets confirmed by the installer when `embedded` is `true`. `binary` is `null` exactly when `embedded` is `false` | `null` |
| `guide` | the input `guide`, an https URL; empty: `null` | `null` |
| `digest` | the digest of the main skill, `digest.value` of `provenance.json` (`octolab-skill-sha256-v1`) | the same, from `provenance.json` in the showcase |

In the `derived` profile the core comes from the same sources, at the tag of
`provenance.json`: the repository is found by the id of the previous card,
or, for a record of another form or none, by the id its files of versions
name, else by the repository `provenance.json` names (see
[Describe](/describe/#the-repository-of-a-tool)). A tag without a GitHub release leaves
`published_at`, `slogan` and `links.release` `null` there; in `published`
they are required, since `publish` refuses a tag without a release.

## What is not in the record

- The version, the digest of every skill and the path of each skill in the
  repository: `plugins/<tool>/provenance.json`. The record's `tag` and `sha`
  equal its `source.tag` and `source.commit`, and its `digest` equals
  `digest.value`; `vet` refuses a card behind it.
- When the tool joined the showcase and its versions: the showcase tags
  `<tool>--vX.Y.Z` and the [files of versions](#history).
- Keywords and the description for agents: `plugin.json` and
  `marketplace.json`.
- The address of the card's page and the commands that install the skills:
  Hugs builds them from the facts of the card and the configuration of the
  showcase, `hugs.json`.

## The neighbours

`neighbors` holds the links of the other channels of the same release, so
the page of the card can link to the tool in the other showcases. It is an
array of `#Neighbor` of the package: each element is the link one channel's
step `link` gave, `#InstallRef`, `#BrewRef`, `#VanityRef`, `#SkillsRef` or
`#ChangelogRef`, kept as it is and in the order of the input. Every link
carries `type`, `showcase`, `name` and `tag`, and the facts of its type:

| `type` | Facts |
| :-- | :-- |
| `install` | `since`, `platforms` |
| `brew` | `package`, `service` |
| `vanity` | `module`, `main_packages` |
| `skills` | `skills` |
| `changelog` | `notes`, `slogan` |

The link to the card's own showcase is dropped; a second link of one type
to one showcase, or a link of another form, is refused: see
[The neighbours](/publish/#the-neighbours). A card holds what the publisher
passed at publication: it may differ from the neighbouring showcase until
the next publication.

## History

Every version a tool has had in the showcase keeps a file
`history/<tool>/<tag>.json` at the root of the showcase, `#SkillsVersion` of
the package. As rocket v1.2.0 was published:

```json
{
  "schema": 1,
  "type": "skills",
  "profile": "published",
  "repository_id": 700000001,
  "tag": "v1.2.0",
  "sha": "5b7a9aba9e46ca6d6382553aff33fee77268ddfd",
  "published_at": "2026-11-15T10:30:00Z",
  "listed_at": "2026-11-15T10:34:00Z",
  "slogan": "Launch from anywhere",
  "links": {
    "release": "https://github.com/acme/rocket/releases/tag/v1.2.0"
  },
  "notes": {
    "url": "https://rocket.acme.example/changelog/v1.2.0/",
    "slogan": "Launch from anywhere"
  },
  "written_by": "octomation/skills-action@v0.7.0",
  "ref": "rocket--v1.2.0",
  "skills": [
    "rocket"
  ],
  "tool_version_range": ">=1.2.0 <1.3.0"
}
```

- `schema`, `type`, `profile`, `repository_id`, `tag`, `sha`,
  `published_at`, `slogan`, `links.release` and `written_by` are those of
  the card of that version; `skills` are the names of its skills, the main
  one first, and `tool_version_range` its range, `null` when it is not
  known.
- `listed_at` is when the version appeared in the showcase: the time of the
  showcase tag `<tool>--vX.Y.Z`, or of the commit of a new publication;
  `null` when it is not known. A publication again, or a derived version
  turning `published`, keeps it.
- `notes`, `{url, slogan}`, is the release note of that publication: the
  first link of type `changelog` in `neighbors` that names a note, its
  `notes` and its `slogan` (`null` when that is not one line of at most 48
  characters); `null` without one.
- `ref` is the showcase tag `<tool>--vX.Y.Z` the action set for that
  version, the tag that installs exactly it; `null` when the action set
  none, as for a version `describe` found without its tag. The file carries
  no command: Hugs builds the commands of a version from `ref`.

`publish` writes the file of a new version, rewrites it on a publication
again, and writes only it for a tag older than the showcase's version;
[`describe`](/describe/#history) writes `derived` files for the versions the
showcase had before. A file's `sha` never changes: another commit for the
same tag is refused. [`vet`](/vet/) checks every file and that the file of
the card's version agrees with the card.

## plugin.json and the marketplace entry

`publish` generates `plugins/<tool>/.antigravity-plugin/plugin.json` and `plugins/<tool>/.claude-plugin/plugin.json` from one release. Both use the same `skills/` tree. Republishing a current release refreshes both manifests on main and preserves the tagged tree.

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
`publish` replaces the tool's own entry in place, or appends it at the end;
the header and the entries of other tools belong to the showcase and stay
as they are. The header, the name of the marketplace included, is the
showcase's own; the action writes no name of a marketplace.
