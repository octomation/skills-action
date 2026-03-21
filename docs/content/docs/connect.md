---
title: "Connect a repository"
description: "The skills-action skill connects a tool repository to a skills showcase: the hub blocks of AGENTS.md, the skills areas of cd.hub.yml, the jobs hub and hub-check, what is left to people, and a first check."
---

# Connect a repository

The action ships an agent skill, `skills-action`, that makes a tool repository
ready for a skills showcase. Ask your agent to connect the repository to the
showcase, from the root of the tool's repository, and name the showcase,
`owner/name`: the skill names none of its own. The skill:

1. adds to `AGENTS.md` the common block `hub:presentation` (v1), what the
   hubs read from the repository and how to keep it in order, and the block
   `hub:skills` (v1) in the release section, or in a new
   `## Before a release`; blocks of other hubs stay where they are, and a
   block changed by hand or of any other version (the `v2` of v0.3.3
   included: the numbers of the line started again at 1) is replaced with
   the change shown;
2. turns `og.png` into `thumb.png` in `AGENTS.md` outside the hub blocks, the
   picture the hubs and `og:image` read, and shows the change; sizes or
   checks of the picture stay as they are;
3. writes the [publisher's layout](/publish/#the-workflow):
   `.github/workflows/cd.hub.yml` (the skeleton when there is none), the step
   `Link skills` in the job `links` and the job `skills` in their areas; the
   job `hub` of the release workflow, after the job that makes the release,
   or a minimal `cd.yml` when there is no release workflow: its job
   `release` makes the GitHub release of the pushed tag with
   `gh release create --verify-tag --notes-from-tag` (a release that is
   there already stays, so a rerun is safe), and the job `hub` runs after it;
   the job `hub-check` of CI with the step `Check skills` in its area, or
   `ci.hub.yml` when there is no CI run by pull requests;
4. names what is left to people: the GitHub App of the secrets
   `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY`, installed on the
   showcase with Contents: write and Variables: read, and the admission of
   the repository, by its id, in the showcase's gate `PUB_SKILLS` by an owner
   of its organization, with the command to run: one admission covers every
   tool and skill the repository publishes there (see
   [The gate](/publish/#the-gate));
5. runs [`check`](/check/) on the working copy and explains what the project
   lacks: `connect.mjs` prints the command with every option of the
   connection (`--skills`, `--platforms`, `--embedded`, `--binary`, `--binary-agents`,
   `--mcp`, `--guide`, `--repository`) piping `gh api repos/<owner>/<repo>`
   into `--repository-file -`. `check` itself is pure and makes zero network
   calls; `PUB_SKILLS` admission and [`ownership.yml`](/publish/#ownershipyml)
   name ownership are enforced by `publish` and `vet`.

It changes only `AGENTS.md`, the workflow files and the metadata of the
skills, never reads or prints a secret or the value of `PUB_SKILLS`, and
running it again changes nothing: that is the way to see if the blocks and
the areas are current.

## The areas

The hubs share the workflow files, so each hub's skill writes only between
its own `# hub:` markers, and the skills of the four hubs can run in any
order:

| Area | Where | What |
| :-- | :-- | :-- |
| `# hub:link:skills v1` | job `links` of `cd.hub.yml` | the step `Link skills`, [`link`](/link/), with `catalog-repository`, `tool` and `skills`; it writes `.hub-links/skills.json` |
| `# hub:publish:skills v1` | between `# hub:publish begin` and `end` of `cd.hub.yml` | the job `skills`: the App token and [`publish`](/publish/) |
| `# hub:check:skills v1` | job `hub-check` of CI | the step `Check skills`, [`check`](/check/), with `event-file: ${{ github.event_path }}` (zero-network) |

The skeleton of `cd.hub.yml`, outside the areas, gathers the files of
`.hub-links/` of every channel into one array with `jq -c -s '.'` (no file,
`[]`; a broken file fails the step), the input `links` of every `publish`.
Its step `Merge the links` of the previous skeleton, which merged them into
an object by channel, is replaced in an existing file; a step of another
form is refused, naming its line.

The areas call the action pinned to the commit of the skill's own version,
v0.7.0, with the version in a comment: the skill names its version only
and asks `git ls-remote` for the commit of the tag when it runs. A pin of the
same version already in the workflows is kept, a SHA set by hand included.
Without network, or before the tag exists, it pins the tag, marked on the
same line, `@v0.7.0 # pin: sha after release`, with a note, and the next
run with network pins the commit. In the action's own repository the
areas call it by `./`, the code of the commit being released.

An area of the same version and text is left as it is; another text of the
same version, or an older version, is replaced whole and the diff printed; a
newer version stays, with a note. Text outside the markers does not change,
except the jobs added at the end of `jobs:`. The script writes no file at all
when `AGENTS.md` has a carriage return, a code fence left open, or a `hub:`
marker without its pair or twice, or when a pair of `# hub:` markers in a
workflow is broken or an area is there twice; it names the line and exits
with code 1.

The job `hub` publishes on a tag push; when the release workflow has the
input `tag` of `workflow_dispatch`, also on that dispatch, with
`inputs.tag || github.ref_name`. When CI declares the input `ref` or `tag`,
the checkout of `hub-check` reads it, so a release workflow that calls CI
with the tag checks the tag; without such inputs neither names one. A rerun
brings the jobs the skill wrote to these forms; a job written by hand stays,
with a note. A release job not found, or more than one, gets nothing: add
the job `hub` after it by hand. A workflow that calls `octomation/skills-action` outside
`cd.hub.yml` and `hub-check` is the old layout and would publish twice: the
script names it and leaves it as it is; remove that job with the user's word.

## The script

The skill drives one script; it works without an agent too:

```bash
node ~/.claude/skills/skills-action/scripts/connect.mjs --hub example/skills --tool rocket \
  --skills "rocket rocket-review" --platforms "macos linux" --embedded true [--dry-run]
```

| Option | |
| :-- | :-- |
| `--tool <name>` | the plugin name; by default the only folder of `skills/`, else the name of the repository's folder |
| `--skills "<a b>"` | all skill names in order, primary first (default `tool`) |
| `--platforms "<a b>"`, `--embedded true`, `--binary <cmd>`, `--binary-agents "codex claude-code"`, `--mcp true`, `--guide <URL>` | the channel inputs, written into the areas; see [Publish from a tool](/publish/#inputs) |
| `--repo <dir>` | the tool's repository, the current directory by default |
| `--repository owner/name` | the repository, for the commands it prints; the `origin` by default |
| `--hub owner/name` | the showcase; required |
| `--dry-run` | print what it would do |

If CI already has the standard `Select stable skill checks` step, reconnecting preserves its condition and points the version check to the first skill. A customized guard needs manual review before the script writes files.

The plugin name and ordered skills go to the three areas, the other channel
inputs to `check` and `publish`, so all three see the same tool.

## Publishing again

The showcase does not follow the repository between releases. To bring a
card up to date without a release, run the workflow `Hubs` (`cd.hub.yml`) by
hand: an empty tag means the latest stable release, whose card is written
again from the repository, and an older tag the showcase published writes
that version's file of its history and leaves the card; an older version it
never published is refused. Either may also write the repository's line for
the plugin name in the showcase's `ownership.yml`. See
[Running it again](/publish/#running-it-again).

## Revoke

`revoke.mjs` of the skill takes tools off the showcase. It is for an owner of
the showcase, with `git` allowed to push to it; there is no workflow for it. The command line is the same in every hub
action's skill:

```bash
node ~/.claude/skills/skills-action/scripts/revoke.mjs <name>... --reason "<why>" \
  --hub-repository example/skills [--hub <dir>] [--dry-run] [--no-push]
```

| Option | |
|:-------|:--|
| `<name>...` | the tools to take off, at least one |
| `--reason` | one line that says why; it goes into the commit; required |
| `--hub <dir>` | a local clone of the showcase, clean and on `main`; without it the script clones the showcase into a temporary folder |
| `--dry-run` | print the plan (the files removed, the commit message, the command of the gate) and write nothing: no fetch, no commit |
| `--no-push` | commit locally and do not push; a run without it pushes that commit |
| `--repository <owner/name>` | the tool's repository when the showcase holds no card or file of a version of it any more, for the command of the gate; with one name only |
| `--hub-repository <owner/name>` | the showcase; required; the origin of `--hub` must be it, or nothing is read or changed |
| `--action <dir>` | a checkout of skills-action for the showcase's check |

Without `--dry-run` it fast-forwards the clone to `origin/main`, plans on the
result, then:

1. it removes `catalog/<tool>/`, `plugins/<tool>/`, `history/<tool>/`, the
   tool's entry of `marketplace.json` for every name, and checks the result
   with [`vet`](/vet/) of the version of the skill pinned to the commit of
   its tag (run with `npx`, with `cue` on `PATH`), or of the checkout of
   `--action`; a failed check undoes the change;
2. it makes one commit, `chore(<tool>, ...): revoke`, with `Reason:` and
   `Removed:` in its body, and pushes it to `main` unless `--no-push`.

It neither reads nor changes `PUB_SKILLS`: the gate admits repositories, not
tools, and whether the tool's repository stays admitted is the owner's
separate decision. For each repository of the revoked tools, by the
`repository_id` of the card or of a file of a version, or by `--repository`,
it prints the command that removes its key, and does not run it. Removing
the key stops every product of that repository in the showcases that read
the organization's `PUB_SKILLS`, not only the revoked tool; the message
names the other tools of that repository in this showcase. While the
repository stays admitted, the tool returns with the publisher's next
`publish`, unless its key is withdrawn or its release workflow is
disconnected from the showcase. A revoke does not free the plugin name: its
line in [`ownership.yml`](/publish/#ownershipyml) stays, and the name stays
held by its repository. Removing the line frees it, a maintainer's commit
of its own; only then may another admitted repository claim it.

```text
PUB_SKILLS of example: revoke neither reads nor changes it. Whether acme/rocket stays admitted to publish is a separate decision of the owner. While it is admitted, rocket returns with its next publish, unless its key is withdrawn or its workflow is disconnected from the hub. The line of rocket in ownership.yml stays: revoke does not free a name; removing its line does, a maintainer's commit. Withdrawing its admission stops every product of that repository in the showcases that read PUB_SKILLS of example, not only rocket (in this hub also pilot). If so, an owner of example runs:
  id=700000001 && cur=$(gh variable get PUB_SKILLS --org example) && v=$(printf '%s' "$cur" | jq -ce --arg id "$id" '…') && gh api -X PATCH orgs/example/actions/variables/PUB_SKILLS -f value="$v" >/dev/null && gh variable get PUB_SKILLS --org example | jq -e --arg id "$id" '.[$id] == null' >/dev/null
```

A second run finishes an interrupted one and does nothing when all is done.
The showcase tags `<tool>--v*` stay, as a trace of what was published.

## Install the skill

The skill lives in the action's repository, `skills/skills-action/`, and is
published to a showcase by the release of the action itself, like any
tool's skill: the action's own `cd.hub.yml` calls it by `./`, the code of the
release. For Antigravity install the plugin directly. Repeat this command to update it.

```sh
agy plugin install https://github.com/octolab/skills/tree/main/plugins/skills-action
```

For Claude Code you can also copy it from the release tag.

```bash
mkdir -p ~/.claude/skills && curl -sSfL https://github.com/octomation/skills-action/archive/refs/tags/v0.7.0.tar.gz | tar -xz -C ~/.claude/skills --strip-components=2 skills-action-0.7.0/skills/skills-action
```

`metadata.version` of the skill is the version of the action, and its
`metadata.tool-version-range` is `>=0.7.0 <0.8.0`: the skill writes workflows
for that series.
