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
3. An owner of the showcase's organization admits the tool, and each of its
   [extra skills](/extra-skills/), in the showcase's gate `PUB_SKILLS`: see
   [The gate](#the-gate).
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
  the release, on a tag only.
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
        uses: octomation/skills-action@v0.3.4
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
        uses: octomation/skills-action@v0.3.4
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
| `tool` | | the tool: the folder `skills/<tool>`, the name of its main skill and its key in `PUB_SKILLS`; required |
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
warnings are `::warning::` lines of the log, one per field. A tool that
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

`PUB_SKILLS` is a variable of the showcase's organization, visible to the
showcase only: a JSON object from a name to the id of the one repository
that may publish it, `{"rocket": 700000001, "rocket-deploy": 700000001,
"pilot": 700000002}`. The tool and each extra skill are separate names;
several names may lead to one id, and one name never leads to two, which
keeps skill names unique across the showcase.

`publish` passes when every name it publishes, the tool and each of
`extra-skills`, is admitted for the id of the calling repository. It refuses
before writing anything when:

- a name has no entry. The message names the missing names and carries the
  command an owner of the showcase's organization runs to admit them. It reads and
  writes the variable without printing its value, refuses a name already
  given to another repository, and leaves the variable as it was when a step
  fails:

  ```text
  PUB_SKILLS: no entry for rocket; an owner of the organization of example/skills runs: id=$(gh api repos/acme/rocket --jq .id) && cur=$(gh variable get PUB_SKILLS --org example) && [ -n "$cur" ] && gate=$(printf '%s' "$cur" | jq -c --argjson id "$id" '…') && [ -n "$gate" ] && gh variable set PUB_SKILLS --org example --visibility selected --repos skills --body "$gate"; then rerun the failed job
  ```

- a name is admitted for another repository; the message does not name it;
- the variable is missing, is not a JSON object, holds a value that is not a
  repository id, or can't be read: the gate fails closed.

An extra skill named after the tool is refused by `publish` itself.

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
5. Every name is admitted in `PUB_SKILLS` for that id.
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
   in `schema/hugs/`, and the file of the version against `#SkillsVersion`;
   a card or a file that does not pass is a refusal, and nothing is written.
   cue v0.18.0 is taken from `CUE_BIN` or `PATH`, or downloaded and checked
   by its sha256.
10. It writes one `createCommitOnBranch` commit to the showcase's `main`,
    `chore(<tool>): publish vX.Y.Z`, whose body holds `Source:`, a `Digest:`
    per skill and the trailer `Published-by: octomation/skills-action@v0.3.4`.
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

## Running it again

A published release is frozen, and running the workflow again is safe. Run
`Hubs` by hand from the Actions tab, or with `gh`:

```bash
gh workflow run cd.hub.yml -f tag=v1.2.0
gh workflow run cd.hub.yml   # the latest stable release
```

What `publish` does depends on the tag against the version of the tool in the
showcase, `version` of `plugins/<tool>/provenance.json`:

| Tag | Result |
| :-- | :-- |
| newer than the showcase's version | the first publication of the version: the plugin, the card, the file of the version and the tag `<tool>--vX.Y.Z` |
| the showcase's version | a publication again: see below |
| older than the showcase's version | only the file of its version, `history/<tool>/<tag>.json`; the card, the plugin and the showcase tags stay; commit `chore(<tool>): history vX.Y.Z` |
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
   plugin, and an installed copy stays with the user.
5. The App token of the publish step is minted without `permission-*` and
   gets every permission of the App's installation: only so can `publish`
   read `PUB_SKILLS`. The showcase's owner accepted this risk: everything stays
   within the owner's own organization.
