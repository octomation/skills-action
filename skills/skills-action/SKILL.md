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
  version: "0.3.1"
  tool: skills-action
  tool-version-range: ">=0.3.1 <0.4.0"
  platforms: "macos linux windows"
  summary: "Connects a repository to the OctoLab skills hub: AGENTS.md blocks, the hub workflows, and a check of what the project lacks."
---

# Connect a repository to the skills hub

The skills hub (`octolab/skills`) publishes a tool's agent skills from its GitHub
release and shows a card of the tool built from the repository itself. This skill
makes a repository ready for it. Run it from the root of the tool repository.

The OctoLab hubs (skills, Go modules, the Homebrew tap, install scripts) share one
layout at a publisher: `.github/workflows/cd.hub.yml` holds a job `links` and a
publish job per channel; the release workflow calls it from its job `hub`; the CI
job `hub-check` checks every channel on pull requests. Each hub's skill writes only
its own areas between the `# hub:` markers, so the skills can run in any order.

## Steps

1. Run the connection script:

   ```sh
   node <this skill>/scripts/connect.mjs --tool <name> [--extra-skills "a b"] \
     [--platforms "macos linux"] [--embedded true [--binary <cmd>]] [--mcp true] [--guide <https URL>]
   ```

   `--dry-run` prints what it would do. The tool name is the folder
   `skills/<name>` of the main skill; other skills of the tool go to
   `--extra-skills`; the other inputs are in [the inputs](references/inputs.md).
   It writes:
   - `AGENTS.md`: the common block `hub:presentation` and the block `hub:skills`
     in the release section (a new `## Before a release` when there is none);
   - `.github/workflows/cd.hub.yml`: the skeleton when there is none, the step
     `Link skills` and the job `skills` in their areas;
   - the release workflow (run by tags): the job `hub` after the job that makes the
     release (GoReleaser or `gh release create`); a minimal `cd.yml` when there is
     no release workflow: the job `release` makes the GitHub release of the tag
     from its annotation, then the job `hub` runs;
   - CI (run by pull requests): the job `hub-check` at the end of `jobs:` and the
     step `Check skills` in its area; `ci.hub.yml` when there is no such workflow.

   The script writes no file and names the line when AGENTS.md has a carriage
   return, a code fence left open, or a `hub:` marker without its pair or twice,
   or when a pair of `# hub:` markers in a workflow is broken or an area is there
   twice. Tell the user; fix the file only with their word, then run it again.

2. Read its notes and tell the user about each:
   - a block or an area changed by hand, or of an older version, is replaced, and
     the note shows the change; a newer one is left as it is;
   - a line about `og.png` outside the hub blocks now names `thumb.png`, the
     picture the hubs and `og:image` read, and the note shows the change. Sizes or
     checks of the picture that it names are not changed: they are the user's;
   - the action pinned by its tag, `@v<version>`, because the commit of the tag
     was not known (no network): run the script again with network to pin the
     commit;
   - the release job not found, or more than one: nothing is written there; add
     the job `hub` of `assets/hub.job.yml` after it with the user;
   - a workflow that calls `octomation/skills-action` outside `cd.hub.yml` and
     `hub-check` is the old layout: it would publish twice. Remove that job (or
     the file) only with the user's word.

3. Tell the user what is left to people, as the script prints it: the GitHub App of
   the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` installed on
   the hub with Contents: write and Variables: read, and the admission of every name
   in the hub's gate `PUB_SKILLS` by an owner of the hub's organization. Never read,
   print or write the value of a secret or of `PUB_SKILLS`.

4. Run `check` on the working copy and show the user what the project lacks:

   ```sh
   d="${TMPDIR:-/tmp}/skills-action-0.3.1"
   [ -d "$d" ] || git clone --depth 1 --branch v0.3.1 https://github.com/octomation/skills-action "$d"
   node "$d/bin/octolab-skills.mjs" check --tool <name> [--extra-skills "a b"] [--platforms "macos linux"]
   ```

   `connect.mjs` prints this command at its end with every option of the
   connection (`--extra-skills`, `--platforms`, `--embedded`, `--binary`, `--mcp`,
   `--guide`, `--repository`, and `--hub` when it is not the default): run that
   line, with `<skills-action>` replaced by `$d`.

   It reads the repository (description, topics, release) from the GitHub API.
   Without network, do not build a stand-in for it: tell the user that `check`
   was not run and that CI runs it on the next pull request.

   It prints the preview of the hub's record, the axes read from the topics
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
(the published skills stay as they are); an older tag adds that version to the
hub's history.

## Taking a tool off the hub

`scripts/revoke.mjs` takes a tool off the hub: its names leave `PUB_SKILLS`, and one
commit of the hub removes its record, plugin, marketplace entry and history, after
the hub's own check. It is for an owner of the hub's organization (gh with the right
to write the organization's variables); run it only when the user asks, and show
them the plan first:

```sh
node <this skill>/scripts/revoke.mjs --tool <name> --reason "<why>" [--extra-skills "a b"] [--repository <owner>/<name>] [--hub-path <checkout>]
```

Without `--yes` it prints the plan and leaves the checkout as it is, even when it
is behind `origin/main` (it says so); with it, it fast-forwards the checkout, plans
and revokes. A `--hub-path` whose origin is not the `--hub` repository is refused
before anything. A second run finishes an interrupted one. The hub's tags
`<tool>--v*` stay.

## Rules

- Change nothing outside `AGENTS.md`, the workflow files (`.github/workflows/*.yml`)
  and the metadata of the skills (`metadata.summary`, `metadata.platforms`,
  `metadata.version` in `skills/*/SKILL.md`) without the user's word.
- Running the script again changes nothing; that is the way to see if the blocks and
  the areas are current.
- Publication happens from `cd.hub.yml`, not from here.
