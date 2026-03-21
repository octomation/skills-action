---
name: skills-action
description: >-
  Connect a tool repository to the OctoLab skills hub with octomation/skills-action:
  add the hub blocks to AGENTS.md, put the skills channel into the hub workflows
  (cd.hub.yml, the job hub of the release workflow, the job hub-check of CI), name
  what the hub owner must do, and run check to show what the project lacks. Use when
  the user wants to publish a project's agent skills to the skills hub, connect or
  reconnect a repository to it, update its AGENTS.md hub blocks or hub workflows,
  publish a release again, or find out why check or publish of skills-action refuses.
license: MIT
compatibility: Needs Node.js 22 or later and git; gh for the steps left to people.
metadata:
  author: octomation
  version: "0.7.0"
  tool: skills-action
  tool-version-range: ">=0.7.0 <0.8.0"
  platforms: "macos linux windows"
  summary: "Connects a repository to the OctoLab skills hub: AGENTS.md blocks, the hub workflows, and a check of what the project lacks."
---

# Connect a repository to the skills hub

A skills hub (a showcase of the type `skills`, such as `octolab/skills`) publishes
a tool's agent skills from its GitHub release and shows a card of the tool built
from the repository itself. This skill makes a repository ready for it; it names
no hub of its own: ask the user which one when it is not said. Run it from the
root of the tool repository.

The OctoLab hubs (skills, Go modules, the Homebrew tap, install scripts) share one
layout at a publisher: `.github/workflows/cd.hub.yml` holds a job `links` and a
publish job per channel; the release workflow calls it from its job `hub`; the CI
job `hub-check` checks every channel on pull requests. Each hub's skill writes only
its own areas between the `# hub:` markers, so the skills can run in any order.

## Steps

1. Run the connection script:

   ```sh
   node <this skill>/scripts/connect.mjs --hub <owner/name> --tool <name> [--skills "a b"] \
     [--platforms "macos linux"] [--embedded true [--binary <cmd>] [--binary-agents "codex claude-code"]] [--mcp true] [--guide <https URL>]
   ```

   `--hub` is the hub repository, required. `--dry-run` prints what it would do. Use `--tool` for the plugin and `--skills` for all folder names in order, primary first. Omit `--skills` only for a single same-name skill. On an existing connection, include the former main skill when keeping it. See [the inputs](references/inputs.md).
   Only list agents verified against the binary's installer. Leave `--binary-agents` out if unknown, or until both the publisher and the showcase accept `surface.agents`. The same skills serve Antigravity, Codex, Claude Code and `npx skills`. Keep each body within 24,000 UTF-8 bytes after frontmatter and trimming outer whitespace, moving longer sections into linked references.
   If the repository already selects stable releases with `Select stable skill checks`, keep the guard and verify that it reads the first skill's version. Review a customized guard by hand if the script refuses it.
   It writes:
   - `AGENTS.md`: the common block `hub:presentation` and the block `hub:skills`
     in the release section (a new `## Before a release` when there is none);
   - `.github/workflows/cd.hub.yml`: the skeleton when there is none, the step
     `Link skills` and the job `skills` in their areas;
   - the release workflow (run by tags): the job `hub` after the job that makes the
     release (GoReleaser or `gh release create`); a minimal `cd.yml` when there is
     no release workflow: the job `release` makes the GitHub release of the tag
     from its annotation, then the job `hub` runs. When the release workflow has
     the input `tag` of `workflow_dispatch`, the job `hub` publishes on that
     dispatch too, with `inputs.tag || github.ref_name`;
   - CI (run by pull requests): the job `hub-check` at the end of `jobs:` and the
     step `Check skills` in its area, with `event-file: ${{ github.event_path }}`
     (pure, zero-network check; no `catalog-repository` or `token`);
     `ci.hub.yml` when there is no such workflow. When CI declares the input
     `ref` or `tag` (`workflow_call` or `workflow_dispatch`), the checkout of
     `hub-check` reads it, so a release workflow that calls CI with the tag
     checks the tag.

   The script writes no file and names the line when AGENTS.md has a carriage
   return, a code fence left open, or a `hub:` marker without its pair or twice,
   or when a pair of `# hub:` markers in a workflow is broken or an area is there
   twice. Tell the user; fix the file only with their word, then run it again.

2. Read its notes and tell the user about each:
   - a block of `AGENTS.md` changed by hand or of any other version is replaced,
     and the note shows the change; so is an area changed by hand or of an older
     version, and a newer area is left as it is;
   - a line about `og.png` outside the hub blocks now names `thumb.png`, the
     picture the hubs and `og:image` read, and the note shows the change. Sizes or
     checks of the picture that it names are not changed: they are the user's;
   - the action pinned by its tag, `@v<version> # pin: sha after release`, because the commit of the tag
     was not known (no network): run the script again with network to pin the
     commit;
   - the release job not found, or more than one: nothing is written there; add
     the job `hub` of `assets/hub.job.yml` after it with the user
     (`assets/hub-dispatch.job.yml` when a dispatch takes the input `tag`);
   - a job `hub` or a checkout of `hub-check` that the user wrote is left as it
     is; when it should read the tag input, the note says what to give it;
   - a workflow that calls `octomation/skills-action` outside `cd.hub.yml` and
     `hub-check` is the old layout: it would publish twice. Remove that job (or
     the file) only with the user's word.

3. Tell the user what is left to people, as the script prints it: the GitHub App of
   the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` installed on
   the hub with Contents: write and Variables: read, and the admission of the
   repository, by its id, in the hub's gate `PUB_SKILLS` by an owner of the hub's
   organization: one key per repository, `{"<repository id>": "owner/repo"}`, whatever
   tools and skills it publishes. Never read, print or write the value of a secret or
   of `PUB_SKILLS`.

4. Run `check` on the working copy and show the user what the project lacks:

   ```sh
   d="${TMPDIR:-/tmp}/skills-action-0.7.0"
   [ -d "$d" ] || git clone --depth 1 --branch v0.7.0 https://github.com/octomation/skills-action "$d"
   gh api repos/<owner>/<repo> | node "$d/bin/octolab-skills.mjs" check --tool <name> [--skills "a b"] [--platforms "macos linux"] --repository-file -
   ```

   `connect.mjs` prints this command at its end with every option of the
   connection (`--skills`, `--platforms`, `--embedded`, `--binary`, `--binary-agents`, `--mcp`,
   `--guide`, `--repository`): run that line, with `<skills-action>` replaced by
   `$d`. `check` itself is pure and makes zero network calls: it reads repository
   metadata only from the explicit `--event-file` or `--repository-file` input
   (`-` reads stdin) and checks local working-tree files (`skills/<name>`,
   `README.md`, `docs/public/thumb.png`, `.github/hugs.json`). `PUB_SKILLS`
   admission and `ownership.yml` name ownership are enforced by `publish` (and
   `vet` in the showcase).

   Without a local repository JSON file or network access to run `gh api`, do
   not fabricate repository metadata: tell the user that `check` was not run and
   that CI runs it from `${{ github.event_path }}` on the next pull request.

   It prints the preview of the hub's card, the axes read from the topics
   (`kind--…`, `theme--…`, `family--…`, `status--…`) and its warnings. It refuses
   where `publish` would refuse or write null because of an error of form or a bad
   input; a warning does not refuse, but its field stays null in the hub too.
   Read [what check says](references/check.md) to explain a refusal. Fix the
   skills; changes of the repository settings (description, website, topics) are
   the user's.

## Publishing again

The hubs do not follow the repository between releases. To bring a card up to date
without a release, run the workflow `Hubs` (`cd.hub.yml`) by hand: an empty tag
means the latest stable release, whose card is written again from the repository
(the published skills stay as they are; `decision: publish`, or `unchanged` when
nothing changed); an older tag the hub published writes that version's file of
the hub's history and leaves the card (`decision: history`), and an older version
the hub never published is refused. Either may also write this repository's line
for the plugin name in the hub's `ownership.yml`. A pre-release tag, or a tag whose GitHub release is a draft
or a pre-release: `publish` ends with `decision: skip`, a green step and nothing
written, and `link` gives no link (`decision: none`).

## Promises and trade-offs

Say them to the user when they matter:

1. The hub does not follow the repository: a change of the description, topics,
   website, archived flag, name or release text reaches the card only when the
   project publishes again (the `Hubs` workflow by hand, empty tag = latest stable
   release).
2. What the card says about the neighbours is what the steps `Link …` of the
   release passed at the time of publishing; it may differ from the neighbour
   showcase (a publish failed there, the neighbour was revoked). Publishing again
   fixes it.
3. No link of a channel, no neighbour of it: a missing link is not an error for
   the card or the publish; a link of no known form, or two of one channel to one
   showcase, is, and `publish` writes nothing.
4. A revoked tool disappears from the catalog; skills already installed are revoked
   by the means of their ecosystem: the marketplace no longer serves the plugin, and
   an installed copy stays with the user.
5. The App token of the publish step is minted without `permission-*` and gets all
   the permissions of the App installation: it needs them to read the admission
   variable `PUB_SKILLS`. The risk is accepted: every publisher is in the owner's
   own organizations.

## Revoke

`scripts/revoke.mjs` takes tools off the hub: one commit of the hub removes their
records, plugins, marketplace entries and history, after the hub's own check. It is
for an owner of the hub (git with the right to push to it); run it only when the user
asks, and show them the plan first with `--dry-run`. It does not touch `PUB_SKILLS`:
the gate admits repositories, not tools. It prints, and never runs, the command that
removes the tool's repository from the gate; tell the user that this is their separate
decision and that it stops every product of that repository, not only the revoked
tool; that while the repository stays admitted, the tool returns with its next
publish unless its workflow is disconnected; and that the name is not freed: its line
in the hub's `ownership.yml` stays until a maintainer removes it in a commit of its
own. Do not run that command unless they ask. A bundle of the hub (`bundles` of its
`hugs.json`) that copies a skill of the tool keeps its copy, and the hub's check warns:
tell the user to drop the skill from the bundle and build it again, best before the
revoke. A bundle itself is no tool: take it off by its declaration in `hugs.json`.

```sh
node <this skill>/scripts/revoke.mjs <name>... --reason <text> --hub-repository <owner/name> [--hub <dir>] [--dry-run] [--no-push]
```

- the names are the tools, at least one; `--reason` is one line, it goes into the
  commit; `--hub-repository` is the hub, required;
- `--hub <dir>`: a local clone of the hub, on `main`; without it the script clones
  the hub into a temporary folder;
- `--dry-run`: print the plan (the files removed, the commit message, the command
  of the gate) and write nothing; without it the script acts: it fast-forwards
  the clone, commits and pushes;
- `--no-push`: commit locally, do not push; a run without it pushes that commit.

Options of the skills channel: `--repository <owner>/<name>` names the tool's
repository when the hub holds no record of it any more, for the command of the gate
(with one name only),
and `--action <dir>` a checkout of skills-action for the hub's check, which otherwise
runs the version of this skill pinned to the commit of its tag
(run with `npx`; it needs `cue` on `PATH`). A `--hub`
whose origin is not the hub repository is refused before anything. A second run
finishes an interrupted one. The hub's tags `<tool>--v*` stay.

## Rules

- Change nothing outside `AGENTS.md`, the workflow files (`.github/workflows/*.yml`)
  and the metadata of the skills (`metadata.summary`, `metadata.platforms`,
  `metadata.version` in `skills/*/SKILL.md`) without the user's word.
- Running the script again changes nothing; that is the way to see if the blocks and
  the areas are current.
- Publication happens from `cd.hub.yml`, not from here.
