# Agent guide

This repository is the tooling of a skills showcase, such as
[octolab/skills](https://github.com/octolab/skills): the action that tools
call to check, link and publish their skills, the check of a showcase
checkout, and `describe`, the local command that fills a showcase once with
derived cards. The cards and the files of versions are facts by the contract
of Hugs (a copy of its package is in `dist/schema/hugs/`); Hugs builds the pages,
the addresses and the install commands from them, so this action knows none.
The showcase itself holds only data. Read this before changing anything.

## Layout

```text
action.yml               node24 action: command check, link, publish, vet, inspect or discovery
scripts/action.mjs       the action's entry point: inputs to commands, the step summary
scripts/attention.mjs    warnings and notices: annotations, and the block Needs attention of the summary
bin/octolab-skills.mjs   the commands, for the action and at a terminal
scripts/lib.mjs          skill contract, versions, digest, provenance
scripts/core.mjs         the core of a record from the repository, shared by the hubs
scripts/record.mjs       the record of the skills channel, plugin.json and the marketplace entry
scripts/check.mjs        check: pure, zero-network working-copy preview and refusals from local JSON inputs
scripts/event.mjs        pure repository metadata validation, event extraction and identity cross-check
scripts/publish.mjs      publish: a released tag into the hub
scripts/ownership.mjs    ownership.yml for publish: claim, refuse, auto-relabel
scripts/describe.mjs     describe: the records and history of a hub checkout, locally, once
scripts/link.mjs         link: #SkillsRef of a tool for the other channels; --hub for all
scripts/source.mjs       a tool repository: GitHub, a working copy or a snapshot
scripts/hub.mjs          a hub: GitHub, or a directory with a local log of commits and tags
scripts/github.mjs       REST and GraphQL over fetch
scripts/inspect.mjs      the published record of one tool, offline
scripts/claude-validate.mjs  claude plugin validate on a hub checkout
skills/skills-action/    the skill: connects a repository (AGENTS.md, cd.hub.yml), revokes tools
dist/schema/hugs/             the package of the contract of Hugs, a copy byte for byte: never edited here
schema/contract.mjs      the number and type of the contract, cue vet of the package, the gate of hugs.json
schema/inventory.cue     the inventory of the skills channel: provenance.json, bundle.json, plugin.json, marketplace.json
schema/vet.mjs           checks a showcase checkout against the package and the inventory
schema/provenance.mjs    ordered skill names, source paths and primary digest in provenance.json
schema/frontmatter.mjs   the frontmatter of SKILL.md, for lib.mjs and vet.mjs
schema/ownership.mjs     the line grammar of ownership.yml, the same in the five hub actions; for vet.mjs too
tests/                   unit tests on a fake GitHub API, end to end on snapshots
tests/fixtures/core/     the hubs' reference cases of the core, a copy; see its README
tests/fixtures/e2e/      the showcase and the publishers offline; see tests/e2e.test.mjs
tests/fixtures/showcase/ the skills showcase of the synthetic family of the contract, a copy
tests/fixtures/bundles/  a bundle built by hugs bundle over the showcase of e2e; see its README
docs/                    the site at skills-action.octolab.org; see docs/README.md
.github/settings.json    the Pages site (domain, HTTPS, built by Actions) and SHA pins required
.github/scripts/pages.mjs  Pages domain check, smoke test and doctor
```

The runner and CLI use committed Node.js 24 bundles in `dist/`. Run
`npm ci` for development and `npm run build` after changing sources,
the version or the Hugs pin. Commit the whole output, including the inventory
and CUE schema. CI verifies it with `npm run check:dist`. Node 22 or later locally, with cue v0.18.0 on `PATH` (or `CUE_BIN` naming it); if it is missing, the tests download it like the action does. The skill contract, the digest and the
catalog tags are defined in the catalog's `AGENTS.md`; `tests/lib.test.mjs`
holds the digest's shared test vectors, one skill and a two-skill payload
with a digest per folder, which tools that embed their skills compute too.

## Checks

```sh
npm test
```

`ci` runs actionlint and the tests on every push and pull request. CI checks a local publication with Hugs. On a shared package
update, the validator pinned by octolab/skills checks that publication too. `cd` publishes the release of a version tag;
its job `hub` then publishes the skill and announces the release on the
changelog site; see Releasing.

`cd.docs` builds `docs/` on pull requests that touch it and deploys it to
GitHub Pages from `main`, at the domain of `.github/settings.json` with HTTPS
enforced, then smoke-tests what Pages serves. `doctor`
compares Settings → Pages with `.github/settings.json` daily, since a change
there triggers no build. The site:

```sh
(cd docs && npm ci && TARGET=static SITE_URL=https://skills-action.octolab.org/ npm run build)
```

Maintenance runs on schedule: `cleanup.stale` marks and closes inactive
issues and pull requests daily (`status: pending` exempts one), and
`cleanup.runs` deletes completed workflow runs monthly. Every workflow
reports to Slack through `.github/actions/notify` with the organization
secret `SLACK_WEBHOOK`, `doctor` included, except `ci` and `cd.docs` on pull
requests; an empty secret skips the message.

## ownership.yml

A showcase holds its plugin names in `ownership.yml` at its root:
`<name>: {"<repository id>": "owner/repo"}`, one line per name, sorted
bytewise, nothing else, LF and a final newline; the grammar and its fixed
messages are those of `schema/ownership.mjs` and the same in the five hub
actions. The id decides; the label is for people. `publish` claims a free
name in the same commit as the record, refuses a name of another id, writes
a stale label again with a notice, and fails closed on a missing or
malformed file or on records of the name that disagree with it; `vet`
refuses a record without a line or of another id. Only removing a line frees a name: a maintainer's commit, never a
revoke. The gate `PUB_SKILLS` never reads the file, and the contract of
Hugs (`dist/schema/hugs/`) does not know it.

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. Consumers pin the
commit of the tag and Dependabot proposes the next one, so tag every change
that consumers should get, and only those. No floating major tag: nothing
pins it.

Every `uses:` in the workflows and templates is pinned to a full commit SHA with the version in a comment (`@<sha> # vX.Y.Z`); `npx github:owner/repo#<sha>` likewise. Dependabot moves the `uses:` pins; the connection skill writes the publisher's pins on the action itself. The repository's own workflows call the action by `uses: ./`, the code of the commit they run on. `.github/settings.json` requires SHA pins for Actions (`actions.sha_pinning_required`); Dependabot runs weekly, as `.github/dependabot.yml` says.

The version describes the contract for the workflows that call the action:
its inputs, outputs and what it accepts. The series starts at `v0.1.0`: the
contract is not stable until it has been proven in practice, and 1.0.0 is a
separate decision.

| Change | Before 1.0 | After 1.0 | Examples |
|:-------|:----------|:----------|:---------|
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor, named as breaking | major | an input renamed, removed or made required, a new token permission, a stricter skill contract, a schema a hub must follow |

The maintainer approved v0.6.1 as a breaking patch for the ordered skills input.

Before 1.0, a release that breaks the contract opens the next minor: v0.3
broke it in patches while it settled, and the gate of repository ids opens
v0.4. A fix or something new is a patch of the current minor. The release
note and tag message name each breaking part plainly, `breaking:` first.
1.0.0 is a separate decision, taken when the contract holds.

A change of the catalog layout or of `provenance.json` must keep reading
what is already published: published releases are frozen. The card and the
file of a version are those of the contract of Hugs: a new contract comes as
a new copy of its package in `dist/schema/hugs/`, and its tools publish again.
`inspect` is how
the catalog's workflows are to read a record, so its outputs are part of the
contract and a change of the record changes `inspect` with it.

### The markers of the skill

The hub skills keep their text in a project between markers: a block of
`AGENTS.md`, `<!-- hub:<name> v1 -->` to `<!-- /hub:<name> -->`, and a
region of a workflow, `# hub:<name> v1` to `# /hub:<name>`. The number in a
marker is v1 and stays v1. This is a hard rule:

- Never raise the number because the text, the form or a pin between the
  markers changed. A skill tells an outdated block or region by what it
  holds and rewrites it, and a project connected earlier follows by running
  the skill again; the release note says so.
- The number moves only when nothing else can keep an earlier release of a
  skill from touching what a later one wrote. That is the maintainer's
  decision: ask before the change and wait for the answer in words. It is
  never the choice of whoever writes the code, and never a way to make a
  migration easier.
- The commit that raises a number says why nothing else would do. A review
  refuses a marker above v1 that comes without that decision, and a release
  does not go out with one.

## Releasing

`cd.hub.yml` publishes a tag with the action of that tag (`uses: ./`), so
running `Hubs` by hand for an older tag behaves as that version did. Tags
from v0.4.0 behave as the block on the skills below says. Tags v0.3.0 to
v0.3.4 are refused before anything is written: their action does not read
the present form of `PUB_SKILLS`, and the showcase already holds their
history files. Tags before v0.3.0 were never published there and are refused
as well.

<!-- hub:presentation v1 -->
### How the hubs present this project

The OctoLab hubs (Go modules, skills, the Homebrew tap, install scripts) build this project's card from what this repository publishes. Nothing is written by hand in the hubs, so keep these in order.

Once:

- **Repository description** — one line, `<emoji> <what it is>.` Every hub shows it.
- **Website** — the https address of the project's site, if it has one.
- **Topics** — declare the axes with topics of the form `<axis>--<value>`: one `kind--<kind>` (a template repository needs none: the Template flag says it), one `theme--<theme>`, at most one `family--<family>`, optionally one `series--<slug>` within that family, and `status--<status>` when the project is not active. An archived project is declared by the Archived flag. The prefixes `kind--`, `theme--`, `family--`, `series--`, `status--` are reserved. Values are open; the ones in use today are:
  - kinds: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template`, `site`
  - themes: `agents`, `dev-workflow`, `knowledge`, `productivity`, `go-toolkit`, `platform`
  - families: `octolab`, `tact`, `sparkle`, `hugs`, `lifeos`
  - statuses: `experimental`, `legacy`
- **Project guides** — `.github/hugs.json` may hold `{"guides":{"human":"docs/","agent":"docs/agents/"}}`. Supply either path or both, relative to the HTTPS website. Remove or adapt this file when creating a project from a template. Activate guides or series only once every target showcase accepts them.
- **README** — open it with `# Name` and a paragraph about the project before the first subheading. The hubs take the title from that heading and the description from that paragraph. For them to get both: the heading is a `#` line, not `<h1>` and not an underlined title, and not a generic word (`Tool`, `Service`, `Module`, `Library`, `Template`, `Project`); the paragraph stands outside a quote, is not set wholly in bold or italics, and is at most 400 characters. A quote, badges and a bold line in the header are fine, but none of them becomes the description.
- **`docs/public/thumb.png`** — PNG, 2400×1260 or 1200×630, at most 2 MiB. Use the same file as the site's `og:image`.
- **`docs/public/icon.svg`** — a square mark, at most 64 KiB, no scripts and no external references.

For every release:

- If the project publishes a GitHub release, title it `<tag> — Slogan.` with a slogan of at most 48 characters, the same as the heading of the release note. The hubs show the slogan as "what is new". A project released by a tag alone needs nothing here.
- Before creating the tag, run `command: check` of every hub action this repository uses and fix what it refuses; read its warnings.
- The release publishes to every hub this repository uses in one run: `cd.yml` calls `.github/workflows/cd.hub.yml` after the release is built. The `check` steps run in CI on every pull request and push to `main`.

Between releases the hubs do not follow this repository: a change of the description, website or topics reaches them only when the project publishes again. To update the cards without a new release, run the `Hubs` workflow (`.github/workflows/cd.hub.yml`) by hand; an empty tag means the latest stable release.
<!-- /hub:presentation -->

<!-- hub:skills v1 -->
### Agent skills

This project's agent skills are published to the skills hub with `octomation/skills-action`: the `skills` job of `.github/workflows/cd.hub.yml` publishes the released tag, the step `Link skills` there tells the other channels of the release what this one publishes, and the `Check skills` step of the CI job `hub-check` checks every pull request. The hub shows a card per tool. Install its native Antigravity plugin directly with `agy plugin install https://github.com/<owner>/<showcase>/tree/main/plugins/<tool>`. Reinstall to update. Codex, Claude Code and `npx skills` use the same skills.

- Keep each skill in `skills/<name>/SKILL.md`. Its `name` matches the folder and `metadata.tool` names the plugin. List all names in `skills`, primary first, or omit it for one same-name skill. The field `metadata.version` equals the release tag without `v`, and `metadata.tool-version-range` names the tool versions the skill works with.
- Keep the body of every `SKILL.md` within 24,000 UTF-8 bytes after frontmatter and trimming outer whitespace. Move details into linked references. Both `check` and `publish` enforce the limit.
- Give every skill `metadata.summary`: one line of at most 160 characters for people, next to the description for agents; and `metadata.platforms` (`macos linux windows`, separated by spaces): the tool's platforms for the main skill, the same or fewer for an extra skill.
- Keep `skills`, `platforms`, `embedded`, `binary`, `binary-agents`, `mcp` and `guide` in sync in `Check skills` and the `skills` job. Keep `skills` in sync in `Link skills` too. `catalog-repository` names the hub in `Link skills` and the `skills` job; `Check skills` takes `event-file: ${{ github.event_path }}` and makes zero network calls; `publish` writes only to a hub whose `hugs.json` is of the type `skills`.
- Only with `embedded: true`, list the agents the binary actually supports in `binary-agents` (space-separated `antigravity`, `codex`, `claude-code`). Omit it when unknown or until the publisher and showcase both read `surface.agents`.
- A release that was published keeps its skills: to change them, release a new version. Running `Hubs` by hand with the tag of the version the hub holds writes its card again from the repository and the release and keeps the published skills; with an older tag the hub published, it writes that version's file in the history of the hub and leaves the card and the skills, and an older version the hub never published is refused. Either run may also write this repository's line for the plugin name in the hub's `ownership.yml`.
- When `publish` is refused because the hub does not admit this repository, its message carries the command for an owner of the hub's organization (`PUB_SKILLS`, one key per repository, whatever tools and skills it publishes). Once it has run, rerun the failed job. When it is refused because the plugin name, the tool, is held by another repository in the hub's `ownership.yml`, name the tool otherwise, or ask the hub's maintainer to move the line; the first publication claims a free name. An extra skill may share its name with a skill of another plugin.
<!-- /hub:skills -->

Immutable releases are on for the repository: while a published release
exists its tag can't be moved or deleted, and it gets a release attestation
from GitHub. Deleting the release unlocks the tag, but its name can never be
used again; our own rule is stricter: releases and tags stay. Even before
the release, nobody but the repository admin can move or delete a `v*` tag:
the ruleset `release tags` refuses it from the moment the tag is pushed. On
`main`, the ruleset `main` requires signed commits and linear history and
refuses deletion and force pushes. The repository admin bypasses both
rulesets, so the maintainer can reword a pushed commit or fix anything by
hand.

1. `ci` is green on `main`, with the version of the release in
   `package.json`, in `metadata.version` and `metadata.tool-version-range` of
   `skills/skills-action/SKILL.md` and in every pin of the docs and the skill:
   `tests/version.test.mjs` checks them, and `cd` refuses a tag that differs
   from `package.json`. The version is the `written_by` of every card and
   file of a version the release writes, and published versions are frozen.
2. Write `docs/content/changelog/vX.Y.Z.md`: a heading `# vX.Y.Z — Slogan.`
   with a slogan of at most 48 characters, and what changes for the
   workflows that call the action. Front matter is optional; its
   `description`, one line of at most 400 characters, goes into the
   announcement. The rest after the heading becomes the release body, and
   Dependabot quotes it in its pull requests. Add it to the site, move the
   version there and render `docs/public/thumb.png` with the new label, as
   [docs/README.md](docs/README.md#release-notes) lists. Commit it locally
   and run the Checks above, the docs build included. Keep the commit local
   until step 5 unless step 4 needs it on `main` first (`cd.docs` keeps the
   previous tag as `latest` and marks the new note `untagged` until the tag
   exists).
3. Write the tag annotation to a file outside the repository, following the
   previous tag (`git tag -l --format='%(contents)' vX.Y.W`): the heading,
   one or two sentences, lowercase imperative bullets, and
   `Release notes: docs/content/changelog/vX.Y.Z.md`.
4. When the release changes what the hub reads or writes, push `main` first,
   pin the hub's workflows on the SHA of the commit of step 2 (`@<sha> #
   vX.Y.Z`: the tag goes on that commit) and deploy the hub before tagging:
   the release publishes the action's own skill there.
5. Tag and push (`main` and the tag together in the normal case, or the tag
   alone when step 4 already pushed `main`); `cd` checks the tag (signed and
   verified by GitHub, on `main`, with a note and a picture that
   changelog-action accepts: its `command: check` at the pin of the
   announcement), runs the tests and publishes the release, with the note's
   heading as the title and the rest as the body, as the action reads them;
   its job `docs` dispatches `cd.docs.yml` on `main` so the site promotes
   the newly tagged release, and its job `hub` publishes
   `skills/skills-action` to the hub through `cd.hub.yml`, which calls the
   action by `./`, the code of the tag, and announces the release:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push --atomic origin main vX.Y.Z
   ```

   For a tag pushed before `cd` existed, or after it failed:
   `gh workflow run cd.yml -f tag=vX.Y.Z`. A tag that is already released
   is not checked again; one that is not gets the full check. A dispatched
   `cd` runs the job `hub` with the given `tag` too.
6. `cd` is green: its release job checks that the release is immutable and
   `gh release verify vX.Y.Z` passes, and its job `hub` published the skill
   and announced the release: the job `changelog` of `cd.hub.yml`,
   `hub / Changelog (<owner>/<repo>)` in the run, writes it on
   [kamil.samigullin.info](https://kamil.samigullin.info/) and in
   `octolab/changelog` with
   [changelog-action](https://changelog-action.octolab.org/): one record of
   the release with the slogan, the description, `docs/public/thumb.png`,
   a link to the note on the site and the links of the other channels of
   the release. The changelog repository admits the
   repository of skills-action, by its id, in `PUB_CHANGELOG`; the job mints its token from the
   organization secrets `OCTOLAB_RELEASER_CLIENT_ID` and
   `OCTOLAB_RELEASER_KEY`: without them the job fails.
   If only the announcement failed, rerun that job alone
   (`gh run rerun <run id> --failed`), or run the workflow `Hubs` from
   `main` for the tag: `gh workflow run cd.hub.yml --ref main -f tag=vX.Y.Z`.
   A release is announced once: a
   second run finds its record and changes nothing. The link step runs the
   action of the tag, and the tags before contract 1 of Hugs (v0.3.3 and
   earlier) give a link in an older form, which the announcement refuses:
   their announcements are written and are not run again.
7. Nothing pins the release inside this repository: the skill's templates
   name the version only, and the skill pins the commit of its tag when it
   runs. Update the pins in the hub and the tools, or let Dependabot do it.
   A release that adds a required input requires it in `command: check`
   too, the step `Check skills` of `hub-check`, so a Dependabot bump fails
   on its pull request, before a tag of the tool. A release that changes the
   areas or blocks the skill writes needs the skill run again: a bump alone
   does not change them.

Until `cd` publishes the release, the tag is not locked: if `cd` fails, fix
the cause and dispatch it again, or delete the tag before anyone pins it.

## Updating Hugs

The [shared update procedure](https://github.com/octolab/hugs/blob/main/hub/README.md#updating-a-publisher) uses the one Hugs pin in `.github/actions/hugs/action.yml`. Check uncommitted bundles with `npm run check:dist -- --working-tree`. CI also compares the committed tree.
