---
title: "Publish from a tool"
description: "Publish a tool's agent skills to a skills showcase from cd.hub.yml after the GitHub release: one signed commit with the card of the tool by the contract of Hugs, the file of its version and its own tag, published again by hand when the card goes stale."
---

# Publish from a tool

The skills live and change in the tool's repository. Once the GitHub release
of a tag exists, the job `skills` of the tool's `cd.hub.yml` calls `publish`,
which copies the skills into a skills showcase, a repository of the type
`skills` of Hugs, together with [the card of the tool](/record/), the file of
its version and the manifests that make the skills installable by Claude
Code, Codex and the skills CLI. Run [`check`](/check/) before the tag: it
refuses exactly where `publish` would refuse or write `null`.

## Before the first release

1. The main skill is the folder `skills/<tool>/` of the repository. Its
   `SKILL.md` names the tool in `name` and `metadata.tool`, and has
   `metadata.version`, the release tag without `v`, and
   `metadata.tool-version-range`, a range that holds that version, such as
   `>=0.4.2 <0.5.0`. `metadata.summary`, one line of at most 160 characters
   for people, and `metadata.platforms` are optional. Every value of
   `metadata` is a string. The contract is in the showcase's `AGENTS.md`.
2. The showcase holds `hugs.json` at its root, of type `skills` and a
   `schema` of 1 or higher: see [The showcase](#the-showcase).
3. An owner of the showcase's organization admits the tool's repository, by
   its id, in the showcase's gate `PUB_SKILLS`: once, whatever tools and
   [extra skills](/extra-skills/) it publishes. See [The gate](#the-gate).
4. The GitHub App of the secrets `OCTOLAB_RELEASER_CLIENT_ID` and
   `OCTOLAB_RELEASER_KEY` is installed on the showcase: see
   [The token](#the-token).
5. The card of the tool is built from the repository: its description,
   website, topics, `README.md` and `docs/public/thumb.png`. See
   [The record](/record/).

The [skills-action skill](/connect/) writes the workflows with you, names
what is left to people and runs `check`.

## The workflow

Every channel of a family (skills, Go modules, the Homebrew tap, install
scripts, the changelog) publishes from one layout at the publisher:

- `.github/workflows/cd.hub.yml`, the workflow `Hubs`: the job `tag`
  resolves the tag, the job `links` gathers the link of every channel, and
  one publish job per channel follows. Each channel's skill writes only its
  own areas between the `# hub:` markers; the rest of the file is yours.
- The job `hub` of the release workflow calls it after the job that makes
  the release, on a tag push, and on a dispatch of the release workflow
  with the input `tag` when it has one.
- The job `hub-check` of CI checks every channel on pull requests: see
  [Check before the tag](/check/).

The job `hub` of the release workflow, after the job `release` that runs
GoReleaser or `gh release create`:

```yaml
  hub:
    needs: [ release ]
    if: ${{ !cancelled() && needs.release.result == 'success' && startsWith(github.ref, 'refs/tags/') }}
    uses: ./.github/workflows/cd.hub.yml
    with:
      tag: ${{ github.ref_name }}
    secrets: inherit
```

When the release workflow takes the tag as the input `tag` of
`workflow_dispatch`, the job also runs on that dispatch and passes
`${{ inputs.tag || github.ref_name }}` as `tag`; its condition adds
`(github.event_name == 'workflow_dispatch' && inputs.tag != '')`.

A repository without a release workflow gets a minimal `cd.yml`, run by a
push of `v*` tags: the job `release` makes the GitHub release of the tag
with `gh release create --verify-tag --notes-from-tag`, the tag's
annotation as its notes, and leaves a release that is there already, so a
rerun is safe; the job `hub` runs after it. Only that job may write
contents.

`cd.hub.yml` of rocket, with its extra skill `rocket-deploy`, published to
the showcase `example/skills`:

```yaml
# hub:cd.hub v1 — the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs
on:
  workflow_call:
    inputs:
      tag:
        type: string
        required: true
  workflow_dispatch:
    inputs:
      tag:
        description: The released tag to publish again; empty means the latest stable vX.Y.Z
        type: string
        default: ''
permissions:
  contents: read
jobs:
  tag:
    name: Tag
    runs-on: ubuntu-24.04
    outputs:
      tag: ${{ steps.tag.outputs.tag }}
    steps:
      - id: tag
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ inputs.tag }}
        run: |
          if [ -z "$TAG" ]; then
            TAG=$(gh api "repos/$GITHUB_REPOSITORY/releases" --paginate \
              --jq '.[] | select(.draft | not) | select(.prerelease | not) | .tag_name' \
              | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)
          fi
          [ -n "$TAG" ] || { echo "::error::no stable vX.Y.Z release"; exit 1; }
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"
  links:
    name: Links
    needs: tag
    runs-on: ubuntu-24.04
    outputs:
      links: ${{ steps.merge.outputs.links }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ needs.tag.outputs.tag }}
          persist-credentials: false
      # hub:links begin
      # hub:link:skills v1
      - name: Link skills
        continue-on-error: true
        uses: octomation/skills-action@v0.4.6
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          link-file: .hub-links/skills.json
          catalog-repository: example/skills
          tool: rocket
          extra-skills: rocket-deploy
      # /hub:link:skills
      # hub:links end
      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((${#files[@]})); then links="$(jq -c -s '.' "${files[@]}")"; fi
          echo "links=${links}" >> "${GITHUB_OUTPUT}"
  # hub:publish begin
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
      # Minted without permission-* inputs: publish writes the hub and reads
      # its variable PUB_SKILLS, which no permission-* input of this action
      # grants; the token gets every permission of the App's installation.
      - name: Mint the hub token
        id: hub-token
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: example
          repositories: skills
      - name: Publish skills
        uses: octomation/skills-action@v0.4.6
        with:
          command: publish
          tag: ${{ needs.tag.outputs.tag }}
          links: ${{ needs.links.outputs.links }}
          catalog-repository: example/skills
          token: ${{ steps.hub-token.outputs.token }}
          tool: rocket
          extra-skills: rocket-deploy
          platforms: macos linux
          embedded: 'true'
  # /hub:publish:skills
  # hub:publish end
```

- The job `tag` takes the tag from the release, or from the input of a run
  by hand; an empty tag means the latest stable release: the highest
  `vX.Y.Z` with a GitHub release that is neither a draft nor a pre-release,
  so a tag whose release failed is passed over. Every job checks out that
  tag.
- The step `Link skills` writes [the link of this channel](/link/) to
  `.hub-links/skills.json`, and the job `links` gathers the files of all
  channels into one JSON array with `jq -s '.' .hub-links/*.json`. The step
  may fail without stopping the publication: a missing link is not an
  error.
- The job `skills` mints the showcase token, then `publish` reads the tool's
  repository through the API at the commit of the tag, with `github-token`.
  The checkout is not what it publishes.
- Pass the same channel inputs to `check` and `publish`, and `tool` and
  `extra-skills` to `link`. Every
  action, this one included, is pinned to the commit of its release with the
  tag in a comment, `@<sha> # vX.Y.Z`, and Dependabot moves both; the skill
  writes the commit of its own version itself. See
  [Versions and pinning](/versions/).

The release workflow calls `cd.hub.yml` for a pre-release tag too: `publish`
skips it, and the job stays green. No `release` or `workflow_run` trigger is
needed: the job `hub` runs in the release workflow, after the release.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `publish` |
| `tool` | | the tool: the folder `skills/<tool>`, the name of its main skill and of its plugin in the showcase, which belongs to one repository; required |
| `catalog-repository` | | the showcase, `owner/name`; required, there is no default |
| `token` | | writes to the showcase and reads its Actions variables, for the gate: [The token](#the-token); required |
| `tag` | | the released tag of the tool, `vX.Y.Z`; empty: the latest stable release of the repository, the highest `vX.Y.Z` with a GitHub release that is neither a draft nor a pre-release, resolved through the API |
| `links` | | the links of the other channels of the release, a JSON array of `#…Ref` of the contract, the output `links` of the job `links`; empty: no neighbours, a notice. See [The neighbours](#the-neighbours) |
| `dry-run` | `false` | `true`: read and check everything, print the commit (message and files) and the tag it would make, and write nothing |
| `github-token` | `github.token` | reads the tool repository and its release |
| `extra-skills` | | other skills of the tool, `skills/<name>` each, separated by spaces or new lines, in the order to show them |
| `platforms` | | platforms of the tool, from `macos`, `linux` and `windows`, separated by spaces; empty: not declared |
| `embedded` | `false` | `true` when the tool's binary installs these skills itself (`<binary> skill install`); declared, not verified |
| `binary` | the tool | the command that installs them, when `embedded` is `true` |
| `mcp` | `false` | `true` when the tool serves MCP tools; declared, not verified |
| `guide` | | https URL of the page about agents on the project's site |

The commit of the tag is read from the tag itself. There is no input for
the name of the marketplace or for an address of the showcase: the
showcase's own files hold them. None of the card's fields is an input: the name for people, what the tool is, its site, kind, theme,
family, status, license, picture and slogan come from the repository, its
release and the files at the tag.

## Outputs

| Output | |
| :-- | :-- |
| `decision` | `publish`: a new version, or the card changed on a publication again; `unchanged`: a publication again that changed nothing; `history`: a tag older than the showcase's version, the file of its version only; `skip`: a tag the channel does not publish (a pre-release, a draft) |
| `changed` | whether this run wrote anything to the showcase |
| `catalog-commit` | the showcase commit this run made; empty when it committed nothing |
| `catalog-tag` | showcase tag of the release, `<tool>--vX.Y.Z`, the `ref` of the file of its version |
| `record` | JSON of the card as the showcase gets it, `catalog/<tool>/index.json` |
| `payload-digest` | `octolab-skill-sha256-v1` digest of the main skill |
| `skills-digests` | JSON object of every published skill and its digest, the main skill first, e.g. `{"rocket":"sha256:…"}` |

A skip leaves every output but `decision` and `changed` empty. The
warnings are `::warning title=skills-action::` lines of the log, one per
field; see [Where warnings show](#where-warnings-show). A tool that
embeds its skills computes the same digest in `<tool> skill info`, so a
release can compare the copy in its binary with the one it published.

## The showcase

Before anything else, `publish` reads `hugs.json` at the root of the
showcase's `main` through the API, the configuration of the showcase in
Hugs:

```json
{
  "schema": 1,
  "type": "skills",
  "site": "https://skills.example.org",
  "marketplace": "example"
}
```

It refuses, before it reads the tool's repository and writes anything,
when:

- the showcase has no `hugs.json`: it takes no records of contract 1; its
  owner adds the file, or the publisher names another showcase;
- the file is not a JSON object;
- `type` is not `skills`: the action writes to a showcase of its type only;
- `schema` is not a whole number of 1 or more;
- `schema` is lower than the contract the action writes, 1: the showcase
  moves to a version of Hugs that accepts it first.

A higher `schema` is accepted. `publish` reads nothing else of the file:
`site` and `marketplace` are for Hugs, which builds the pages and the
commands from them.

## The gate

`PUB_SKILLS` is a variable of the showcase's organization, shared with the
showcase: a JSON object from the id of a repository that may publish there
to its `owner/repo`, `{"700000001": "acme/rocket", "700000002":
"acme/pilot"}`. It admits publishers, nothing else: it holds no names of
tools or skills, and one key admits a repository whatever it publishes. The
key decides; the value is for people reading the variable and decides
nothing, as a repository is renamed or moved and its id stays.

`publish` passes when the id of the calling repository is a key. When the
value of that key is not the repository's current `owner/repo`, it passes
with a warning titled `PUB_SKILLS` that carries the command to update it. It refuses before
writing anything when:

- the id is not a key. The message carries the command an owner of the
  showcase's organization runs to admit the repository. It reads the
  variable, adds the pair `{"<id>": "owner/repo"}` and writes it back with
  `PATCH`, which keeps the repositories the variable is shared with; when
  the organization has no such variable, it creates it, shared with the
  showcase alone; then it reads the value back. It writes nothing unless the
  variable is already an object of repository ids to strings, so a gate of
  the form before v0.4.0 is never turned into one of both forms. Every step
  fails closed, and the value is never printed:

  ```text
  PUB_SKILLS: acme/rocket (700000001) is not admitted to publish; an owner of the organization of example/skills runs: id=$(gh api repos/acme/rocket -q .id) && if cur=$(gh variable get PUB_SKILLS --org example 2>/dev/null); then v=$(printf '%s' "$cur" | jq -ce --arg id "$id" --arg r acme/rocket '…') && gh api -X PATCH orgs/example/actions/variables/PUB_SKILLS -f value="$v" >/dev/null; else gh api orgs/example/actions/variables/PUB_SKILLS 2>&1 >/dev/null | grep -q 'HTTP 404' && v=$(jq -nc --arg id "$id" --arg r acme/rocket '{($id): $r}') && gh variable set PUB_SKILLS --org example --visibility selected --repos skills --body "$v"; fi && gh variable get PUB_SKILLS --org example | jq -e --arg id "$id" '.[$id] != null' >/dev/null; then rerun the failed job
  ```

- the showcase cannot read the variable: the message carries the command
  that shares the organization's variable with the showcase, and the one
  that creates it when the organization has none;
- the variable is not a JSON object, a key is not a repository id, or a
  value is not an `owner/repo` string: the gate fails closed, with a fixed
  message that names no key or value. A gate of the form before v0.4.0,
  names to ids, is refused with `PUB_SKILLS: a key is not a repository id;
  the gate is {"<repository id>": "owner/repo"}`.

## ownership.yml

That one plugin name belongs to one repository is a rule of the showcase,
not of the gate. The showcase holds its names in `ownership.yml` at its
root, in git history, the idea of GitHub's `CODEOWNERS` but not its format:
one line per plugin name, the repository it belongs to by id, and its
`owner/repo` for people:

```yaml
pilot: {"700000003": "nova/pilot"}
rocket: {"700000001": "acme/rocket"}
```

- **The grammar.** One line per name, `<name>: {"<repository id>":
  "owner/repo"}`, and nothing else: no comments, no blank lines, no
  indentation, no other keys; LF line ends, a newline at the end. The name
  is the plugin name as the input `tool` takes it, bare; the id is the
  decimal GitHub repository id; the label is `owner/repo`, for people, and
  decides nothing. The lines are sorted bytewise by name, each name once.
  An empty file holds no names. It is valid YAML, read by this line
  grammar; the five hub actions read it the same way.
- **Who writes it.** The first publication of a name claims it: `publish`
  adds the line, sorted, in the same commit as the record. A maintainer of
  the showcase may reserve a name by hand, a line for a repository that has
  not published yet; that replaces reserving a name in `PUB_SKILLS`, which
  holds no names. One repository may hold several plugins.
- **What `publish` does.** It reads the file on the `main` it builds on,
  before it reads the release and again in every attempt. A line of another
  repository id refuses the tool, whatever the gate admits. A line of this
  id goes on; a label that is not the repository's current `owner/repo` is
  written again in the same commit, with a notice: a renamed or moved
  repository keeps its id and its names. No line: the name is claimed,
  unless the showcase already holds records of it that name another
  repository, a record that names none, or something of the tool (its
  folders, its entry of the marketplace) whose repository no record gives;
  then the showcase is inconsistent and a maintainer fixes it. A record of
  another repository under this repository's line is refused too: a
  publication never overwrites another repository's record. A card or file
  of a version from which no repository id can be read refuses as well,
  under this repository's own line too: on purpose, stricter than
  install-action, which replaces an unreadable record under the
  repository's own line. A plugin's record is never replaced unread; a
  maintainer repairs or removes it. A missing or malformed file refuses: it
  fails closed.
- **Freeing a name.** Only removing its line frees it, a maintainer's
  commit. [Revoking](/connect/#revoke) the tool does not: its line stays,
  and the name stays held by its repository.
- **The check.** [`vet`](/vet/) refuses a showcase without the file, a file
  that does not parse, a plugin name with records (its card, its files of
  versions, its plugin) and no line, and a card or file of a version whose
  `repository_id` is not the id of its line. A line without records is a
  reservation. The gate `PUB_SKILLS` never reads or writes the file.
- **Before the release.** [`check`](/check/) with `catalog-repository`
  reads the showcase's file, the public one without a token, else with the
  `token` through the API, and says where the plugin name stands:
  `<tool>: yours`; `<tool>: free, claimed by the first publication; a
  maintainer can reserve it now`; or it refuses `<tool>: held by <label>
  (repository <id>)`. No file, `<showcase>: ownership.yml is missing;
  every showcase holds its names in it`, and a file it cannot read, `not
  checked: ownership.yml of <showcase> is not readable`, are each a `::warning title=ownership.yml::` annotation and a bullet of `Needs attention`, never
  passed silently.

Skill names are unique inside their plugin only: an extra skill may share
its name with a skill of another plugin; see [Extra
skills](/extra-skills/). An extra skill named after the tool is refused by
`publish` itself.

### Troubleshooting

| Message | What to do |
|:--|:--|
| `ownership.yml is missing; every showcase holds its names in it` | the showcase has no `ownership.yml`; its maintainer adds it, one line per name its records hold, then the job runs again |
| `ownership.yml:<n>: expected <name>: {"<repository id>": "owner/repo"}` | line `<n>` is not of the form, or the file does not end with a newline; a maintainer fixes the line |
| `ownership.yml:<n>: <name> is out of order; lines are sorted by name` | a maintainer sorts the lines bytewise by name |
| `ownership.yml:<n>: <name> appears twice` | a maintainer keeps one line of the name |
| `<tool> is held by <label> (repository <id>) in ownership.yml; choose another name, or a maintainer moves the line` | the plugin name belongs to another repository: name the tool otherwise, or ask the showcase's maintainer to move the line to this repository |
| `<path>: repository <id> holds records of <tool>, and ownership.yml has no line of <tool>; …` | the showcase is inconsistent: its maintainer adds the line of the repository the records name, or removes the records |
| `<tool> has records but no line in ownership.yml (<what>), and no record of <tool> gives its repository id; …` | something of the tool is in the showcase without a card or a file of a version; its maintainer adds the line, or removes the leftovers |
| `<path>: no repository id can be read from it; the records of <tool> are not readable: …` | a card or file of a version names no `repository_id`, or is not JSON; a maintainer repairs or removes it. It refuses under this repository's own line too, on purpose: a record is never replaced unread |
| `<path>: repository <id> does not hold <tool>; ownership.yml gives it to <label> (<id>)…` | a record names another repository than its line; a maintainer fixes the record or the line |
| `<tool> has records but no line in ownership.yml` (`vet`) | a maintainer adds the line of the repository the records name |
| `ownership.yml: <tool> is claimed for <owner/repo> (repository <id>) by this publication` (notice) | nothing: the first publication of the name added its line, in the same commit as the record |
| `ownership.yml: the line of <tool> names <old>; this publication writes <owner/repo>, …` (notice) | nothing: the repository was renamed or moved, and the label follows it in the same commit |
| `<showcase>: ownership.yml is missing; every showcase holds its names in it` (`check`, a warning) | the showcase is readable and has no `ownership.yml`: ask its maintainer to add it, seeded from the records, before the release |
| `not checked: ownership.yml of <showcase> is not readable` (`check`, a warning) | the showcase is private, or the token cannot read it, or the network is down; give `check` the `token` |
| `<tool>: held by <label> (repository <id>)` (`check`) | as for `publish`: choose another name, or a maintainer moves the line |
| `ownership.yml is not checked: no catalog-repository` (`check`) | give `check` the showcase: the input `catalog-repository` of the action, `--hub` of the command `connect` prints |

## The token

The job `skills` mints the token in `token` from a GitHub App with
`actions/create-github-app-token`: the secrets `OCTOLAB_RELEASER_CLIENT_ID`
and `OCTOLAB_RELEASER_KEY` of the tool's repository, and `owner` and
`repositories` of the showcase. The App is installed on the showcase with
the repository permissions Contents: write, to commit and tag, and
Variables: read, to read `PUB_SKILLS`.

The token is minted without `permission-*` inputs, so it gets every
permission of the App's installation. `create-github-app-token` v3.4.0 has
no input for Variables, and `permission-contents` alone would narrow the
token to contents: `publish` could not read the gate. The tool's own
repository is read with `github-token`, the workflow's token by default.

## What the action checks

1. The showcase's `hugs.json` is of type `skills` and accepts contract 1:
   see [The showcase](#the-showcase).
2. The tag looks like `vX.Y.Z`; an empty tag is the latest stable release
   (a GitHub release, neither a draft nor a pre-release). A
   pre-release tag is skipped. The inputs of the channel are valid enough to
   name the skills: no extra skill named after the tool, twice, or not a
   skill name.
3. `links` is an array of links of the contract: see
   [The neighbours](#the-neighbours).
4. The repository is the one running the workflow, by id.
5. That id is a key of `PUB_SKILLS` (see [The gate](#the-gate)), and the
   plugin `<tool>` is that repository's or no one's in the showcase's
   `ownership.yml`: see [ownership.yml](#ownershipyml).
6. The tag is annotated, signed and verified by GitHub, and has a GitHub
   release. A draft release or one marked as a pre-release is skipped.
7. Every skill folder at the tag passes the skill contract, and its
   `metadata.version` equals the tag.
8. It builds the card from the repository, the release and the files at the
   tag, and its `neighbors` from `links`. A field of the card in a wrong form,
   an invalid `metadata.summary` or `metadata.platforms`, or an invalid
   `platforms`, `guide`, `embedded`, `binary` or `mcp` is written as `null`
   (`surface` with its defaults) and reported as a warning, not refused.
9. It checks the card with `cue vet` against `#SkillsRecord` of the package
   in `dist/schema/hugs/`, and the file of the version against `#SkillsVersion`;
   a card or a file that does not pass is a refusal, and nothing is written.
   cue v0.18.0 is taken from `CUE_BIN` or `PATH`, or downloaded and checked
   by its sha256.
10. It writes one `createCommitOnBranch` commit to the showcase's `main`,
    `chore(<tool>): publish vX.Y.Z`, whose body holds `Source:`, a `Digest:`
    per skill and the trailer `Published-by: octomation/skills-action@v0.4.6`.
    If another tool published first, it reads `main` again and retries.
11. It tags the commit `<tool>--vX.Y.Z` only after GitHub reports it
    verified.

Submodules, symlinks and dotfiles in a skill fail the publication. Payload
files are published as regular files: executable bits are not kept.

### Skip

A pre-release or a draft is never published to the skills showcase, and it
is not an error either: for a tag `vX.Y.Z-…`, a draft release or a release
marked as a pre-release, `publish` prints a `skip:` notice and sets
`decision: skip`, the step stays green and the showcase does not change. `link`
gives no link for it (`decision: none`).

### The neighbours

`links` carries the links of the other channels of the same release, as
their steps `link` gave them: a JSON array, each element a `#…Ref` of the
contract of Hugs, `#InstallRef`, `#BrewRef`, `#VanityRef`, `#SkillsRef` or
`#ChangelogRef`. The card keeps them as they are, in their order, in
`neighbors`. Then:

- A link to the card's own showcase, `catalog-repository` in any case, is
  dropped with a notice: the card does not link to itself.
- A second link of one `type` to one `showcase` (the repository in any
  case) is refused: one channel to a showcase gives one link. Two
  showcases of one type are two neighbours.
- A value that is not JSON, not an array, or an element that is not an
  object is refused.
- The links kept are checked with `cue vet` against `#Neighbors` of the
  package: a link of an unknown `type`, without a field of its type, with a
  field the contract does not know, such as an address or a command, or
  with a value in a wrong form is refused, with what cue says.

A refusal of `links` fails the run before anything is written. An empty
`links` leaves the card with `neighbors: []`, with a notice. A missing
neighbour is no error: it is simply not shown.

The release note of the version comes from `neighbors` too: the first link
of type `changelog` that names a note gives `notes` of the
[file of the version](/record/#history).

## Where warnings show

A note that asks the owner or a maintainer to do something is a warning,
`::warning title=<topic>::`: the topic is `PUB_SKILLS` for the gate and
`skills-action` otherwise. Under the action, `vet` and `discovery` print
their warnings, and the same skill name in two plugins, as such
annotations too. A note that only informs, such as a skipped pre-release,
is a `::notice::`. Every warning of the run shows twice, even on a green
run:

- as an annotation on the run page, above the logs;
- in the block `Needs attention`, first in the job summary, one bullet per
  warning with its command in a code span. After it, `publish` writes one
  table: the plugin, the release, the decision and the showcase tag.

An agent reads them without the logs: `gh run view <run-id>` lists the
annotations, and
`gh api repos/<owner>/<repo>/check-runs/<check-run-id>/annotations`
returns them as JSON.

## Running it again

A published release is frozen, and running the workflow again is safe. Run
`Hubs` by hand from the Actions tab, or with `gh`:

```bash
gh workflow run cd.hub.yml   # the latest stable release
```

or for a specific tag:

```bash-template
gh workflow run cd.hub.yml -f tag=v1.2.0
```

What `publish` does depends on the tag against the version of the tool in the
showcase, `version` of `plugins/<tool>/provenance.json`:

| Tag | Result |
| :-- | :-- |
| newer than the showcase's version | the first publication of the version: the plugin, the card, the file of the version and the tag `<tool>--vX.Y.Z` |
| the showcase's version | a publication again: see below |
| older than the showcase's version | the file of its version, `history/<tool>/<tag>.json`, if the showcase has its tag `<tool>--vX.Y.Z`, else refused; the card, the plugin and the showcase tags stay; commit `chore(<tool>): history vX.Y.Z` |
| a pre-release, a draft release, or a release marked a pre-release | `skip`: a green step, the showcase unchanged |

A publication again of the showcase's version checks the artifact first: the
skills at the tag must hash to the published ones, or the run fails, since
the release is frozen. Then it reads the repository and the release again,
builds `neighbors` anew from `links`, and rewrites the card and its
`thumb.png`, `plugin.json`, the tool's own entry of `marketplace.json` and
the file of the version. A `derived` card becomes `published`; the file of
the version keeps its `listed_at`. A card of the contract before, with
`link` or `publisher`, is replaced by one of contract 1. The skill folders,
`provenance.json` and the showcase tag stay. A version that an old pin published without its tag gets
the tag on the commit that published it, after checking it and only if
GitHub shows it verified. The commit is `chore(<tool>): publish vX.Y.Z
again` and `decision` is `publish`; when nothing differs, there is no
commit, `changed` is `false` and `decision` is `unchanged`. An older tag
ends with `decision: history`, written or not.

Every publication, again or of an older tag, may also write the tool's line in
`ownership.yml`: it claims a free name, or renews the `owner/repo` of the line.

The showcase does not follow the repository between releases: a new description,
website or topics, a renamed repository or an edited release reach the card
only through a publication. A wrong skill is fixed in the tool's repository
and ships with its next release.

A run also fails when:

- the showcase tag `<tool>--vX.Y.Z` exists with a different source, skills or
  files: the release is frozen. "Same files" means that the files are hashed
  again: the digest recorded in `provenance.json` is not taken on trust;
- the file of the version records another commit: a version keeps its
  commit.

## What lands in the showcase

```text
catalog/rocket/
  index.json                   the card, #SkillsRecord, profile published, with its digest
  thumb.png                    docs/public/thumb.png at the tag, when valid
plugins/rocket/
  .claude-plugin/plugin.json   written by the rule; version = the tool release
  provenance.json              source repository, tag, commit, digest
  skills/rocket/               exact copy of the skill at the release tag
history/rocket/
  v1.2.0.json                  #SkillsVersion, one file per version the showcase has had
.claude-plugin/marketplace.json  only the tool's own entry
```

Anything else in `catalog/<tool>/` and `plugins/<tool>/`, such as the
`og.png` of a hand-written record, is removed in the same commit. The header
of `marketplace.json` and the entries of other tools stay as they are; the
showcase must already hold the file. The file of a version shares its
fields with the card of that version; see
[The record](/record/#history).

`provenance.json` records where the skill came from and what it hashed to; its
format is unchanged since v0.1:

```json
{
  "schema": 1,
  "tool": "indexit",
  "version": "0.4.2",
  "source": {
    "repository": "octopot/indexit",
    "tag": "v0.4.2",
    "commit": "9630246284a552c964867982f4cc302594bd71aa",
    "path": "skills/indexit"
  },
  "digest": {
    "algorithm": "octolab-skill-sha256-v1",
    "value": "sha256:d35e96cf07b0dfb59299944e0eaa8837bb37bb60e7c135afcca915566565702a"
  },
  "publisher": "octomation/skills-action@v0.1.1"
}
```

Read it with [`inspect`](/inspect/), not by parsing the file.

## Promises and trade-offs

What the showcase promises, and what it does not:

1. The showcase does not watch repositories and does not update cards by
   itself. A new description, topics, website, archived status, rename, or
   an edit of the release text after publication does not reach the
   showcase on its own. Only a publication again updates a card.
2. What a card says about the neighbours is what the publisher passed at
   publication. It may differ from the neighbouring showcase: a publication
   in one channel passed and in another failed, or the neighbour was
   revoked. This is accepted, and a publication again fixes it.
3. No data about a neighbour means no block for it. A missing link is not an
   error for the card, the site build or the publication.
4. A revoked tool disappears from the showcase. Skills already installed are
   revoked by the ecosystem's own means: the marketplace no longer serves the
   plugin, and an installed copy stays with the user. Its name stays held by
   its line in `ownership.yml` until a maintainer removes the line.
5. The App token of the publish step is minted without `permission-*` and
   gets every permission of the App's installation: only so can `publish`
   read `PUB_SKILLS`. The showcase's owner accepted this risk: everything stays
   within the owner's own organization.
