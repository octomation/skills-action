# 📚 Skills action

Skills action checks a tool's agent skills before release and publishes
them with a project card in a skills showcase such as
[octolab/skills](https://github.com/octolab/skills).

Before the tag, `check` previews the card. On release, `publish` copies the
skills and the card to the showcase in one signed commit with its own tag.
The release supplies one skill tree for native Antigravity plugins, Codex, Claude Code and `npx skills`. Reinstall the plugin to update it.
Hugs builds pages and install commands from the cards and version records.
Its contract is in `dist/schema/hugs/`.

Documentation: <https://skills-action.octolab.org/>.
<!-- 📚 Publish OctoLab agent skills to a skills hub. -->

The skills live and change in the tool's repository. `link` gives the other
channels of the release the link of this one; in the showcase, `vet` checks a
checkout against the contract and the inventory, `discovery` checks what the
skills CLI finds in it, `inspect` reads one published tool, and `describe`
fills a showcase once, locally.

## 🚀 Publish from a tool

A publisher uses the layout every OctoLab hub shares, which the skill
[`skills-action`](#-connect-a-repository) writes: the release workflow calls
`.github/workflows/cd.hub.yml` from its job `hub`, and `cd.hub.yml` runs the
job `links` and a publish job per hub. The job of this hub, for indexit:

```yaml
  # hub:publish:skills v1
  skills:
    name: Skills
    needs: [ tag, links ]
    if: ${{ !cancelled() && needs.tag.result == 'success' }}
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ needs.tag.outputs.tag }}
          persist-credentials: false
      - name: Mint the hub token
        id: hub-token
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: octolab
          repositories: skills
      - name: Publish skills
        uses: octomation/skills-action@v0.7.0
        with:
          command: publish
          tag: ${{ needs.tag.outputs.tag }}
          links: ${{ needs.links.outputs.links }}
          catalog-repository: octolab/skills
          token: ${{ steps.hub-token.outputs.token }}
          tool: indexit
          platforms: macos linux
  # /hub:publish:skills
```

The step `Link skills` of the job `links` and the step `Check skills` of the
CI job `hub-check` carry the same inputs of the channel; the whole layout is on
the [Publish](https://skills-action.octolab.org/docs/) page. Run `Hubs`
(`cd.hub.yml`) by hand to publish again: an empty tag means the newest stable
release, whose record is written anew; an older tag the hub published writes
that version's file of the hub's history and leaves the card, and an older
version the hub never published is refused. Either may also write the
repository's line for the plugin name in the hub's `ownership.yml`.

Use the same `tool` and ordered `skills` in check, link and publish. For example, `tool: maintainer` with `skills: cli review release contribute` publishes `maintainer:cli` first. When moving to v0.6.1, replace `extra-skills` with the full list including the former primary, as in `skills: reminders sync`.

Keep each `SKILL.md` body within 24,000 UTF-8 bytes after frontmatter and trimming outer whitespace. Move details into linked references. See [migration to v0.7.0](https://skills-action.octolab.org/docs/migrate/) for existing showcases.

Before the first release:

1. Each `skills/<name>/SKILL.md` has `name` equal to its folder, with
   `metadata.version` equal to the release tag without `v`,
   `metadata.tool` equal to the plugin name and `metadata.tool-version-range`; `metadata.summary` and
   `metadata.platforms` are optional.
2. An owner of the hub's organization admits the tool's repository in the
   hub's variable `PUB_SKILLS`, `{"<repository id>": "owner/repo"}`: one key
   per repository, whatever it publishes; the value is for people. Without
   it `publish` refuses and its message carries the command that admits it.
3. The GitHub App of `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY`
   is installed on the hub with Contents: write and Variables: read.

Pin the action by the SHA of a release, `@<sha> # vX.Y.Z`; Dependabot
proposes the next one. Every version is an immutable GitHub release: while the
release exists its tag can't be moved or deleted, and the tag name can never
be reused. The action runs on the runner's own Node.js, with no setup step.

The showcase builds the card from the repository, its release and the files
at the tag. To group related tools, add a `series--<slug>` topic alongside
`family--<family>`. To link a guide for people or agents, declare the paths
in `.github/hugs.json` at the tag. See [the card fields](https://skills-action.octolab.org/docs/record/).
Upgrade both Hugs and the validator in the showcase before using either field.
The `guide` input still sets the separate URL for the skills channel.

### Inputs of `publish` and `check`

| Input | Default | |
|:------|:--------|:--|
| `command` | `publish` | `publish`, `check` or `link`; `vet`, `discovery`, `inspect` in the hub |
| `event-file` | | `check`: path to a GitHub Actions event payload JSON file containing `.repository` (e.g. `${{ github.event_path }}`); mutually exclusive with `repository-file`, one required |
| `repository-file` | | `check`: path to a bare GitHub repository JSON object file (or `-` for stdin in the CLI); mutually exclusive with `event-file`, one required |
| `tool` | | the plugin name in the catalog, showcase tag and `ownership.yml` |
| `skills` | | all skill folder names separated by spaces or new lines, primary first. Omit for a single skill named after `tool` |
| `platforms` | | `macos`, `linux`, `windows`, separated by spaces; empty: not declared |
| `embedded` | `false` | `true` when the tool's binary installs these skills itself; declared, not verified |
| `binary` | the tool | the binary that installs them, when `embedded` is `true` |
| `binary-agents` | | With `embedded: true`, the verified targets of the binary (space-separated `antigravity`, `codex`, `claude-code`). Omit when unknown or until publisher and showcase read `surface.agents`. |
| `mcp` | `false` | `true` when the tool serves MCP tools; declared, not verified |
| `guide` | | https URL of the page about agents on the project's site |
| `catalog-repository` | | the showcase, `owner/name`; required by `publish` and `link`, no default; rejected by `check`. `publish` reads its `hugs.json` first and refuses a showcase without one, of another type or of a contract older than 1 |
| `token` | | `publish`: contents write on the hub and read of its variables; required. Rejected by `check` |
| `tag` | | `publish`, `link`: the release tag, `vX.Y.Z`; empty: the latest stable release (a `vX.Y.Z` with a GitHub release that is neither a draft nor a pre-release), resolved through the API; `check`: the tag to come, empty: the pushed tag on a tag push |
| `links` | | `publish`: the links of the other channels of the release, a JSON array of their `#…Ref`, as the job `links` gathers them (`jq -s '.' .hub-links/*.json`); they become the card's `neighbors`, the link to this showcase dropped |
| `dry-run` | `false` | `publish`: `true` reads and checks everything, prints what it would commit and tag, and writes nothing |
| `github-token` | `github.token` | `publish`, `link`: reads the tool repository and its release; ignored by `check` |
| `path` | `.` | `check`: the working copy |

### Outputs

| Output | Command | |
|:-------|:--------|:--|
| `decision` | every command | `check`, `vet`, `inspect`, `discovery`: `pass` or `refuse`; `link`: `link` or `none`; `publish`: `publish`, `unchanged`, `history` or `skip` |
| `changed` | every command | whether this run wrote to the hub; `false` but for `publish` |
| `catalog-commit` | publish | hub commit this run made; empty when it committed nothing |
| `catalog-tag` | publish | hub tag of the release, `<tool>--vX.Y.Z` |
| `record` | publish, check | JSON of the record as the hub gets it; for `check`, its preview |
| `payload-digest` | publish | `octolab-skill-sha256-v1` digest of the main skill |
| `skills-digests` | publish | JSON object of every published skill and its digest, the main skill first |
| `link` | link | JSON of the link, `#SkillsRef` of the contract: `type`, `showcase`, `name`, `tag`, `skills` |

`publish` refuses on the showcase, identity and the artifact: a showcase
without `hugs.json`, of another type or of an older contract, a repository
whose id is not a key of `PUB_SKILLS` or a gate not of its form, a plugin
name another repository holds in the showcase's `ownership.yml`, or a
showcase without that file, a repository other than the workflow's, an unsigned or lightweight tag, a missing GitHub
release, a skill that breaks the contract or whose `metadata.version` is not
the tag, links that are not an array of the contract's links or name one
showcase of one type twice. A card or a file of a version that does not pass
the package is not written.
A pre-release tag, a draft release or a release marked a pre-release is
skipped (`decision: skip`) and the step stays green. A field of the card in
a wrong form, or a bad input, is written as `null` with a warning; the
warnings are `::warning::` lines of the log. Published skills are frozen:
the same version with other files is refused.

## 🔍 Check before the tag

`check` is a pure, zero-network command: it reads the working copy and an
explicit local JSON input (`--event-file` or `--repository-file`, with `-`
for stdin), prints the preview of the record and its warnings, and refuses
where `publish` would refuse or write `null`. At a terminal, from a clone of
the action:

```bash
gh api repos/octopot/indexit | node bin/octolab-skills.mjs check --tool indexit --path ../indexit --tag v0.4.3 --repository-file -
```

In CI, pass `event-file: ${{ github.event_path }}` without
`catalog-repository` or `token`. `PUB_SKILLS` admission and `ownership.yml`
name ownership stay enforced by `publish` (and `vet` in the showcase).

## 🔗 Link for the other channels

`link` gives the other channels of the release the facts of this one:
`#SkillsRef` of the contract, `{type, showcase, name, tag, skills}`, a JSON
object in `link-file` and in the output `link`; no address and no command,
Hugs builds them. It runs in the job `links` of `cd.hub.yml`, before any
channel publishes. See [Link](https://skills-action.octolab.org/docs/link/).

## 🔄 Describe a showcase, once

No workflow of the showcase writes cards: only publications do. Its owner
runs `describe` once, at a terminal, to write a derived card and the files of
versions of every tool already in the showcase, then reviews and commits them:

```bash
node bin/octolab-skills.mjs describe ../skills \
  --links brew.links.json --links install.links.json
```

See [Describe](https://skills-action.octolab.org/docs/describe/).

## 🩺 Vet a showcase checkout

`vet` checks every card against `#SkillsRecord` and every file of a version
against `#SkillsVersion` of the package in `dist/schema/hugs/`, and the inventory
against the card: `provenance.json` and its digests, `plugin.json`,
`marketplace.json`, the files of versions and the tags; and `ownership.yml`,
the names the showcase holds: every plugin name with records has a line,
and every card and file of a version names the repository id of its line.
A bundle that the showcase's `hugs.json` declares, built by Hugs from the
skills of its tools, is checked as a bundle: `bundle.json`, its copies
against their digests and sources, and no `provenance.json`; a source
published or revoked since the bundle was built is a warning.
It reads files only
and needs `cue` v0.18.0, which the action installs and verifies itself. A
card or a file of a version of the contract before, which v0.3.3 and earlier
wrote, is refused in both modes: the tool publishes again with this
version.

```yaml
- name: Check the showcase
  uses: octomation/skills-action@v0.7.0
  with:
    command: vet
    mode: transition # or strict, once every tool has published with this version
```

| Input | Default | |
|:------|:--------|:--|
| `path` | `.` | showcase checkout |
| `mode` | `transition` | `transition` accepts, under a derived card, the `plugin.json` and the marketplace entry an old pin wrote, as warnings; `strict` the rule only |

In transition, only legacy plugins may omit `.antigravity-plugin/plugin.json`. When present, it must match `.claude-plugin/plugin.json`. In strict mode every plugin needs both. Bundles remain versionless.

### ownership.yml

The showcase holds its plugin names in `ownership.yml` at its root, one
line per name, sorted, `<name>: {"<repository id>": "owner/repo"}`; the id
decides and the label is for people. The first publication of a name
claims it, in the same commit as its record; a maintainer reserves a name
by adding its line by hand; only removing the line frees a name, and a
revoke does not. `PUB_SKILLS` never reads it. See
[ownership.yml](https://skills-action.octolab.org/docs/#ownershipyml).

## 🧭 Discovery in the hub

`discovery` compares what the skills CLI finds in a hub checkout with what the
hub publishes, offline, from a listing the CLI saved: `resolveSource` of the
package `skills`, the discovery of `npx skills add <hub> --list`. The steps
that save the listing are on the
[Discovery](https://skills-action.octolab.org/docs/discovery/) page.

```yaml
- name: Compare it with the published skills
  uses: octomation/skills-action@v0.7.0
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
  uses: octomation/skills-action@v0.7.0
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
hub blocks to `AGENTS.md`, writes `cd.hub.yml`, the job `hub` of the release
workflow and the job `hub-check` of CI, names what is left to people (the
GitHub App and the admission of the repository in `PUB_SKILLS`) and runs
`check`. Its
`revoke.mjs` takes tools off the hub. Both name the showcase, `--hub` and
`--hub-repository`: the skill knows none of its own. This repository
publishes the skill itself. Install it directly in Antigravity and repeat the command to update.

```sh
agy plugin install https://github.com/octolab/skills/tree/main/plugins/skills-action
```

For Claude Code you can also copy it from the release tag.

```bash
mkdir -p ~/.claude/skills && curl -sSfL https://github.com/octomation/skills-action/archive/refs/tags/v0.7.0.tar.gz | tar -xz -C ~/.claude/skills --strip-components=2 skills-action-0.7.0/skills/skills-action
```

## 🧭 Coming from v0.3.4

v0.4.0 changes the form of the gate: `PUB_SKILLS` admits repositories by id,
`{"<repository id>": "owner/repo"}`, and holds no names; a gate of the form
before is refused. A plugin name belongs to the repository of its line in
the showcase's `ownership.yml`, which the first publication claims and only
removing the line frees; the showcase must hold the file before v0.4.0
publishes there. A skill name is unique inside its plugin only. `describe` takes no `--gate`,
and `revoke.mjs` prints the command that withdraws a repository instead of
editing the gate. See [Migrating](https://skills-action.octolab.org/docs/migrate/).

## 🧭 Coming from v0.3.3

v0.3.4 writes the contract of Hugs and keeps no compatibility with the cards
before it: the showcase needs `hugs.json`; the card has `type`, `written_by`
and the array `neighbors`, no `publisher` and no `link`; the file of a version
has `ref`, no `install`; `link` gives `#SkillsRef`; the job `links` gathers
the links into an array; the command `rewrite` is gone. Every tool publishes again with this version. See
[Migrating](https://skills-action.octolab.org/docs/migrate/).

<p align="right">made with ❤️ for everyone by <a href="https://www.octolab.org/">OctoLab</a></p>
