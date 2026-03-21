---
title: "Check before the tag"
description: "Run skills-action check on the working copy of a tool before its release tag: the preview of the card in the showcase, its warnings, and a refusal wherever publish would refuse or write null."
---

# Check before the tag

`check` runs in the tool's repository before the release tag, on the working
copy. It prints the preview of [the card](/record/) the showcase will hold and
its warnings, and refuses exactly where [`publish`](/publish/) would refuse or
write `null`. Every pull request is the place for it, before the tag: what it
reads (the skills, `README.md`, the picture, the inputs of the workflow that
publishes) may change in any of them, so a path filter can skip the one that
matters.

It runs in the job `hub-check` of CI, which checks every hub's channel, in
the step `Check skills` between its `# hub:` markers. A repository whose CI
has no workflow run by pull requests gets `ci.hub.yml`:

```yaml
# hub:ci.hub v1 — the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs check
on:
  pull_request:
  push:
    branches: [ main ]
permissions:
  contents: read
jobs:
  hub-check:
    name: Hubs
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # hub:check begin
      # hub:check:skills v1
      - name: Check skills
        if: ${{ !cancelled() }}
        uses: octomation/skills-action@v0.7.0
        with:
          command: check
          event-file: ${{ github.event_path }}
          tool: rocket
          skills: rocket rocket-review
          platforms: macos linux
          embedded: 'true'
      # /hub:check:skills
      # hub:check end
```

The [skills-action skill](/connect/) writes the job and the step. Give
`check` `event-file: ${{ github.event_path }}` and the same channel inputs as
`publish`. `check` is pure and makes zero network calls — it rejects
`catalog-repository` and `token`, and ignores `github-token`.
`if: ${{ !cancelled() }}` runs it even when the check of another channel
failed first.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `check` |
| `event-file` | | path to a GitHub Actions event payload JSON file containing `.repository` (e.g. `${{ github.event_path }}`); mutually exclusive with `repository-file`, one required |
| `repository-file` | | path to a bare GitHub repository JSON object file (e.g. `gh api repos/<owner>/<repo>`, or `-` for stdin in the CLI); mutually exclusive with `event-file`, one required |
| `tool` | | the tool, as for `publish`; required |
| `skills`, `platforms`, `embedded`, `binary`, `binary-agents`, `mcp`, `guide` | | as for [`publish`](/publish/#inputs) |
| `path` | `.` | the working copy |
| `tag` | | the tag to come, `vX.Y.Z`: `metadata.version` must match it. Empty: the pushed tag on a tag push, else none |

`check` never falls back to `GITHUB_EVENT_PATH`. Passing `catalog-repository`,
`token`, `dry-run: true`, `links`, `link-file`, `mode`, or `listing` is a
usage error (exit 2). `github-token` is ignored.

## Outputs

| Output | |
| :-- | :-- |
| `decision` | `pass`, or `refuse` when `check` refuses |
| `changed` | `false`: `check` writes nothing |
| `record` | JSON of the preview |

They are written even when `check` refuses. The warnings are
`::warning title=skills-action::` lines of the log, one per field, and
bullets of `Needs attention` in the job summary; see
[Where warnings show](/publish/#where-warnings-show).

## The preview

The preview has the fields of the record known before a release:
`repository_id`, `repository`, `project` with `project.name`, `thumb`,
`skills`, `tool_version_range`, `platforms`, `surface`, `guide`, the `digest`
of the main skill as the working copy holds it. It has no `schema`, `type`,
`profile`, `written_by`, `neighbors`, `tag`, `sha`, `published_at`, `slogan`
or `links`: a release and its other channels give those, and the contract
does not apply to the preview. It has no address and no command: Hugs makes
them from the card. Skills, `README.md`, `docs/public/thumb.png`, and `.github/hugs.json` come
from the working copy; the description, website, topics, license and flags
come strictly from `event-file` or `repository-file` with zero network calls.

```text
preview:
{
  "repository_id": 1230552290,
  "repository": "octopot/indexit",
  "project": { "name": "indexit", "title": "indexit", "kind": null, … },
  "thumb": null,
  "skills": [ { "name": "indexit", "summary": null, "platforms": null } ],
  "tool_version_range": ">=0.4.2 <0.5.0",
  …
}
axes: kind=- theme=dev-workflow family=octolab status=active
::warning title=skills-action::project.kind: warning (no-declaration)
::warning title=skills-action::thumb: warning (no-file)
::warning title=skills-action::skills[0].summary: warning (no-summary): SKILL.md has no metadata.summary
check: OK
```

## Refusals and warnings

`check` refuses, and fails the step, on:

- an error of form in the card: two topics of one axis (`kind--`,
  `theme--`, `family--`, `series--`, `status--`), an empty value or one that is not
  kebab-case, `kind--template` on a repository that is not a template or
  another kind on one that is, `status--archived` (the archived flag says
  that), or a `docs/public/thumb.png` that is not a PNG of 2400×1260 or
  1200×630 of at most 2 MiB;
- a series without a family, or an invalid [guide declaration](/record/)
  in the working copy. Use a regular `.github/hugs.json` file of at most
  4096 bytes. Supply one or both paths relative to the HTTPS website.
  Absolute URLs, leading slashes and parent directory segments are refused;
- the skill contract of every skill: frontmatter, `name`, `description`,
  `metadata.tool`, `metadata.version` (and the tag to come),
  `metadata.tool-version-range`, a string for every `metadata` value, links
  that leave the folder or are broken;
- a `SKILL.md` body over 24,000 UTF-8 bytes after frontmatter and trimming outer Unicode whitespace. Internal CRLF counts as two bytes. Move details to a linked reference before releasing the skill.
- `binary-agents` without `embedded: true`, or with a repeated or unknown agent.
- `metadata.summary` that is not one line of at most 160 characters, or
  `metadata.platforms` outside `macos`, `linux`, `windows`;
- the inputs: `platforms` outside its list, `guide` not an https URL,
  `embedded` or `mcp` not `true` or `false`, `binary` not a command name,
  `skills` with an invalid or repeated name;
- a repository identity mismatch against `GITHUB_REPOSITORY` (`--repository`)
  or `GITHUB_REPOSITORY_ID`;
- a `tag` that is not `v` + `metadata.version`, a pre-release tag, or a
  pre-release `metadata.version`: `publish` skips a pre-release, so the
  showcase would never get it;
- skills of one tool with different `metadata.version`: one release carries
  them all.

`PUB_SKILLS` admission and `ownership.yml` name ownership are enforced by
[`publish`](/publish/) before any write and by [`vet`](/vet/) in the showcase.

What leaves a field `null` without breaking the form is a warning, a line of
`warnings`, not a refusal: no topic for `kind` or `theme` (`no-declaration`),
no README, heading or paragraph, a generic heading, a first paragraph over
400 characters (`too-long`), a description without a leading emoji, a
website that is not a plain https URL (`not-a-url`), no `thumb.png`
(`no-file`), no `metadata.summary` (`no-summary`). The showcase shows less
until they are fixed.

### The axes

An axis of the card is declared by a topic `<axis>--<value>`, such as
`kind--service` or `theme--dev-workflow`. The prefixes are reserved and the
values are open. `check` prints the axes as it read them, `-` for none, and
an `info:` line for a value outside the values in use today, so a typo is
visible; it is neither a warning nor a refusal, and the hubs show the value
as it is:

```text
axes: kind=clii theme=dev-workflow family=octolab status=active
info: project.kind: kind--clii is not in the values in use today (cli, app, action, service, library, research, catalog, template, site); the hubs show it as is
```

A series appears in the preview as `project.series`. Its name is local to
the family and has no dictionary. The preview reads `project.guides` from
the working copy. Publication reads the file at the tagged commit.

### Topics occupancy

GitHub allows 20 topics. Before a refusal on an axis, `check` prints how many
are taken and how many places are missing to declare the axes `kind`, `theme`
and `family` that have no topic yet:

```text
topics: 19 of 20 places taken; 1 missing to declare 2 more axes
refused: project.kind: error of form (multiple-values: cli,service)
check: 1 refusal(s)
```

## At a terminal

From a clone of the action, with Node.js 22 or later:

```bash
d="${TMPDIR:-/tmp}/skills-action-0.7.0"
[ -d "$d" ] || git clone --depth 1 --branch v0.7.0 https://github.com/octomation/skills-action "$d"
gh api repos/acme/rocket | node "$d/bin/octolab-skills.mjs" check --tool rocket --path . --tag v1.3.0 --repository-file -
```

| Option | |
| :-- | :-- |
| `--tool <name>` | the tool; required |
| `--event-file <path\|->` | GitHub Actions event JSON file containing `.repository` (`-` reads stdin); mutually exclusive with `--repository-file` |
| `--repository-file <path\|->` | bare GitHub repository JSON object file (`-` reads stdin); mutually exclusive with `--event-file` |
| `--path <dir>` | the working copy, `.` by default |
| `--tag vX.Y.Z` | the tag to come |
| `--repository owner/name` | optional repository identity cross-check against `.full_name` |
| `--skills`, `--platforms`, `--embedded`, `--binary`, `--binary-agents`, `--mcp`, `--guide` | the channel inputs |

`check` makes zero network calls and never reads `GITHUB_TOKEN`,
`GITHUB_EVENT_PATH`, or `git remote`. Passing `--hub`, `--catalog`,
`--catalog-repository`, or `--token` exits with code 2.
