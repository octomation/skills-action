# 📚 Skills action

A GitHub Action that keeps a tool's agent skills and its card in a skills hub,
such as [octolab/skills](https://github.com/octolab/skills). The skills live
and change in the tool's repository. Before the release tag, `check` shows the
record the hub will hold and refuses what the release would be refused for;
from the release, `publish` copies the skills into the hub with a record of the
tool built from the repository itself, in one signed commit with its own tag;
in the hub, `describe` rewrites the records from the repositories on a
schedule, `vet` checks a hub checkout, and `discovery` checks what the skills
CLI finds in it. Documentation:
<https://skills-action.octolab.org/>.
<!-- 📚 Publish OctoLab agent skills to a skills hub. -->

## 🚀 Publish from a tool

One workflow checks the skills on pull requests and publishes them once the
GitHub release exists:

```yaml
name: Skills hub

on:
  pull_request:
    paths: [ 'skills/**', 'README.md', 'docs/public/thumb.png' ]
  release:
    types: [ published ]

permissions:
  contents: read

jobs:
  check:
    name: Checking the skills
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-24.04

    steps:
      - name: Checkout the repository
        uses: actions/checkout@v7.0.1
      - name: Check before the tag
        uses: octomation/skills-action@v0.3.0
        with:
          command: check
          tool: indexit

  publish:
    name: Publishing the skills
    if: github.event_name == 'release' && !github.event.release.prerelease
    runs-on: ubuntu-24.04

    steps:
      - name: Publish the release
        uses: octomation/skills-action@v0.3.0
        with:
          command: publish
          tool: indexit
          catalog-repository: octolab/skills
          token: ${{ secrets.SKILLS_HUB_TOKEN }}
          source-tag: ${{ github.event.release.tag_name }}
```

Before the first release:

1. The main skill is `skills/<tool>/SKILL.md`, its `name` the tool, with
   `metadata.version` equal to the release tag without `v`,
   `metadata.tool` and `metadata.tool-version-range`; `metadata.summary` and
   `metadata.platforms` are optional.
2. An owner of the hub's organization admits the tool and each extra skill in
   the hub's variable `PUB_SKILLS`, `{"<name>": <repository id>}`. Without it
   `publish` refuses and its message carries the command that admits them.
3. The secret `SKILLS_HUB_TOKEN` holds a token with contents write on the hub
   and read access to its Actions variables.

Pin the action to a release tag; Dependabot proposes the next one. Every
version is an immutable GitHub release: while the release exists its tag
can't be moved or deleted, and the tag name can never be reused. The action
runs on the runner's own Node.js, with no setup step.

The card of the tool is never an input: its name for people, what it is, site,
kind, theme, family, status, license, picture and slogan come from the
repository, its release and the files at the tag. The inputs carry only what
is specific to skills.

### Inputs of `publish` and `check`

| Input | Default | |
|:------|:--------|:--|
| `command` | `publish` | `publish` or `check` |
| `tool` | | the tool: the folder `skills/<tool>`, the name of its main skill and its key in `PUB_SKILLS`; required |
| `extra-skills` | | other skills of the tool, `skills/<name>` each, separated by spaces or new lines, in the order to show them |
| `platforms` | | `macos`, `linux`, `windows`, separated by spaces; empty: not declared |
| `embedded` | `false` | `true` when the tool's binary installs these skills itself; declared, not verified |
| `binary` | the tool | the command that installs them, when `embedded` is `true` |
| `mcp` | `false` | `true` when the tool serves MCP tools; declared, not verified |
| `guide` | | https URL of the page about agents on the project's site |
| `catalog-repository` | | the hub, `owner/name`; required by `publish`, no default. `check` with `token` also checks the gate |
| `token` | | `publish`: contents write on the hub and read of its variables; required. `check`: optional, for the gate |
| `source-tag` | `github.ref_name` | `publish`: the release tag, `vX.Y.Z`; `check`: the tag to come, ignored off a tag |
| `source-sha` | `github.sha` | `publish`: the commit the workflow released |
| `github-token` | `github.token` | reads the tool repository and its release |
| `path` | `.` | `check`: the working copy |

### Outputs

| Output | Command | |
|:-------|:--------|:--|
| `changed` | publish | whether this run wrote anything |
| `catalog-commit` | publish | hub commit that holds the release |
| `catalog-tag` | publish | hub tag of the release, `<tool>--vX.Y.Z` |
| `record` | publish, check | JSON of the record as the hub gets it; for `check`, its preview |
| `warnings` | publish, check | JSON list of `{field, class, code, detail}` |
| `payload-digest` | publish | `octolab-skill-sha256-v1` digest of the main skill |
| `skills-digests` | publish | JSON object of every published skill and its digest, the main skill first |

`publish` refuses on identity and the artifact: a name not admitted in
`PUB_SKILLS` or admitted for another repository, a repository other than the
workflow's, an unsigned or lightweight tag, a tag that doesn't point at
`source-sha`, a missing, draft or prerelease GitHub release, a skill that
breaks the contract or whose `metadata.version` is not the tag. A field of
the card in a wrong form, or a bad input, is written as `null` with a
warning. A published release is frozen: running it again writes nothing, and
the same version with other files is refused.

If the release is created by `GITHUB_TOKEN`, no `release` workflow starts:
follow the workflow that creates it with `workflow_run`, and pass
`source-tag: ${{ github.event.workflow_run.head_branch }}` and
`source-sha: ${{ github.event.workflow_run.head_sha }}`.

## 🔍 Check before the tag

`check` reads the working copy and the repository's settings, prints the
preview of the record and its warnings, and refuses exactly where `publish`
would refuse or write `null`. At a terminal, from a clone of the action:

```bash
node bin/octolab-skills.mjs check --tool indexit --path ../indexit --tag v0.4.3
```

The repository comes from the `origin` of the working copy or
`--repository owner/name`, the token from `GITHUB_TOKEN` when it is set;
`--hub owner/name` with `CATALOG_TOKEN` checks the gate too.

## 🔄 Describe in the hub

The hub's workflow runs `describe` daily: it reads every tool's repository by
its id and rewrites the records, `plugin.json` and the tool's entry of
`marketplace.json`, then runs `vet` and pushes one commit with the trailer
`Described-by: octomation/skills-action@vX.Y.Z`. A tool it can't read is left
as it was and listed in `skipped`.

```yaml
- name: Describe the tools again
  id: describe
  uses: octomation/skills-action@v0.3.0
  with:
    command: describe
    gate: ${{ vars.PUB_SKILLS }}
    token: ${{ github.token }}
```

| Input | Default | |
|:------|:--------|:--|
| `token` | | the hub's `GITHUB_TOKEN` with contents write; required |
| `gate` | | the value of `PUB_SKILLS`, for tools without a record of schema 2 |
| `tool` | | only this tool |
| `path` | `.` | hub checkout |
| `catalog-repository` | `github.repository` | the hub to push to, when the workflow runs elsewhere |

| Output | |
|:-------|:--|
| `changed` | whether this run pushed a commit |
| `catalog-commit` | the commit it pushed |
| `warnings` | JSON list of `{tool, field, class, code, detail}` |
| `skipped` | JSON list of `{tool, reason}` |

## 🩺 Vet a hub checkout

`vet` checks every record against `schema/record.cue`, and `provenance.json`,
`plugin.json` and `marketplace.json` against the record. It reads files only
and needs `cue` v0.18, which the action installs and verifies itself.

```yaml
- name: Check the hub
  uses: octomation/skills-action@v0.3.0
  with:
    command: vet
    mode: transition # or strict, once every tool has a record of schema 2
```

| Input | Default | |
|:------|:--------|:--|
| `path` | `.` | hub checkout |
| `mode` | `transition` | `transition` accepts what old pins still write; `strict` only the new rule |

## 🧭 Discovery in the hub

`discovery` compares what the skills CLI finds in a hub checkout with what the
hub publishes, offline, from a listing the CLI saved: `resolveSource` of the
package `skills`, the discovery of `npx skills add <hub> --list`. The steps
that save the listing are on the
[Discovery](https://skills-action.octolab.org/discovery/) page.

```yaml
- name: Compare it with the published skills
  uses: octomation/skills-action@v0.3.0
  with:
    command: discovery
    listing: ${{ runner.temp }}/skills-listing.json
```

## 🔎 Inspect a published plugin

`inspect` reads what a hub checkout publishes for one tool, at any commit or
tag, offline, so a workflow never parses `provenance.json` itself:

```yaml
- name: Read the published skills
  id: published
  uses: octomation/skills-action@v0.3.0
  with:
    command: inspect
    tool: maintainer
```

| Input | Default | |
|:------|:--------|:--|
| `tool` | | tool name, the folder `plugins/<tool>/` |
| `path` | `.` | hub checkout |

| Output | |
|:-------|:--|
| `version` | published version, `X.Y.Z` |
| `source-repository` | tool repository, `owner/repo` |
| `source-tag` | release tag of the tool, `vX.Y.Z` |
| `source-commit` | commit of the release tag |
| `skills-paths` | JSON object of every published skill and its path in the tool repository, the main skill first |
| `skills-digests` | JSON object of every published skill and its digest, in the same order |

## 🔌 Connect a repository

The skill `skills-action` connects a tool repository to the hub: it adds the
hub blocks to `AGENTS.md`, writes `.github/workflows/skills.yml` unless a
workflow already uses the action, names what is left to people (the secret
and the admission in `PUB_SKILLS`) and runs `check`. Install it from the hub
once it carries the skill, or copy it from the release tag:

```bash
mkdir -p ~/.claude/skills && curl -sSfL https://github.com/octomation/skills-action/archive/refs/tags/v0.3.0.tar.gz | tar -xz -C ~/.claude/skills --strip-components=2 skills-action-0.3.0/skills/skills-action
```

## 🧭 Coming from v0.2

`catalog-repository` is required, names are admitted in `PUB_SKILLS` instead
of `catalog.json`, extra skills are an input, the input `discovery` is the command `discovery`, and the old
catalog check is now `vet` and `octolab-skills claude-validate`. See
[Migrating from v0.2](https://skills-action.octolab.org/migrate/).

<p align="right">made with ❤️ for everyone by <a href="https://www.octolab.org/">OctoLab</a></p>
