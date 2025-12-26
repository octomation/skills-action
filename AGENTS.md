# Agent guide

This repository is the tooling of the
[octolab/skills](https://github.com/octolab/skills) catalog: the action that
tools call to publish their skill, the checks the catalog runs, and the
generator of its manifests. The catalog itself holds only data. Read this
before changing anything.

## Layout

```text
action.yml               node24 action: command publish, check or inspect
scripts/action.mjs       the action's entry point: inputs to commands
bin/octolab-skills.mjs   the commands, for the action and for maintainers
scripts/lib.mjs          registry, frontmatter, versions, digest, manifests
scripts/publish.mjs      publication through the GitHub API
scripts/generate.mjs     marketplace.json and plugin.json from catalog.json
scripts/validate.mjs     registry, payloads, provenance, tags, discovery
scripts/inspect.mjs      the published record of one tool, offline
scripts/claude-validate.mjs  claude plugin validate on the catalog
tests/                   unit tests on a fake GitHub API
docs/                    the site at skills-action.octolab.org; see docs/README.md
.github/settings.json    the Pages site: domain, HTTPS, built by Actions
.github/scripts/pages.mjs  Pages domain check, smoke test and doctor
```

No npm dependencies and no build: the runner runs the sources on its own
Node.js 24, so there is no `dist/` to keep in step. Only the documentation
site in `docs/` has npm dependencies, which the action never loads. Node 22 or later locally. The skill contract, the digest and the
catalog tags are defined in the catalog's `AGENTS.md`; `tests/lib.test.mjs`
holds the digest's shared test vectors, one skill and a two-skill payload
with a digest per folder, which tools that embed their skills compute too.

## Checks

```sh
npm test
(cd ../../octolab/skills && node ../../octomation/skills-action/bin/octolab-skills.mjs check)
```

`ci` runs actionlint, the tests and `check` on the live catalog on every push
and pull request, and monthly. `cd` publishes the release of a version tag
and announces it on the changelog site; see Releasing.

`cd.docs` builds `docs/` on pull requests that touch it and deploys it to
GitHub Pages from `main`, at the domain of `.github/settings.json` with HTTPS
enforced, then smoke-tests what Pages serves; it also runs monthly. `doctor`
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

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. Consumers pin the
tag and Dependabot proposes the next one, so tag every change that consumers
should get, and only those. No floating major tag: nothing pins it.

The version describes the contract for the workflows that call the action:
its inputs, outputs and what it accepts. The series starts at `v0.1.0`: the
contract is not stable until it has been proven in practice, and 1.0.0 is a
separate decision.

| Change | Before 1.0 | After 1.0 | Examples |
|:-------|:-----------|:----------|:---------|
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor | major | an input renamed, removed or made required, a new token permission, a stricter skill contract |

Before 1.0 this is the OctoLab rule the skills' compatibility ranges follow
too: every `0.Y.*` release is compatible, a breaking change is the next minor.

A change of the catalog layout or of `provenance.json` must keep reading
what is already published: published releases are frozen. `inspect` is how
the catalog's workflows are to read a record, so its outputs are part of the
contract and a change of the record changes `inspect` with it.

## Releasing

Immutable releases are on for the repository: while a published release
exists its tag can't be moved or deleted, and it gets a release attestation
from GitHub. Deleting the release unlocks the tag, but its name can never be
used again; our own rule is stricter: releases and tags stay.

1. `ci` is green on `main`.
2. Write `docs/content/changelog/vX.Y.Z.md`: a heading `# vX.Y.Z — Slogan.`
   with a slogan of at most 48 characters, and what changes for the
   workflows that call the action. Front matter is optional; its
   `description`, one line of at most 400 characters, goes into the
   announcement. The rest after the heading becomes the release body, and
   Dependabot quotes it in its pull requests. Add it to the site, move the
   version there and render `docs/public/thumb.png` with the new label, as
   [docs/README.md](docs/README.md#release-notes) lists. Commit it. `main`
   deploys the site at once, so it names the version before the tag exists:
   push the tag right after this commit.
3. Write the tag annotation to a file outside the repository, following the
   previous tag (`git tag -l --format='%(contents)' vX.Y.W`): the heading,
   one or two sentences, lowercase imperative bullets, and
   `Release notes: docs/content/changelog/vX.Y.Z.md`.
4. Tag and push; `cd` checks the tag (signed and verified by GitHub, on
   `main`, with a note and a picture that changelog-action accepts: its
   `command: check` at the pin of the announcement), runs the tests and
   publishes the release, with the note's heading as the title and the rest
   as the body, as the action reads them:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push origin vX.Y.Z
   ```

   For a tag pushed before `cd` existed, or after it failed:
   `gh workflow run cd.yml -f tag=vX.Y.Z`. A tag that is already released
   is not checked again; one that is not gets the full check.
5. `cd` is green: its release job checks that the release is immutable and
   `gh release verify vX.Y.Z` passes, and its `changelog` job announces the
   release on [kamil.samigullin.info](https://kamil.samigullin.info/) with
   [changelog-action](https://changelog-action.octolab.org/): one record of
   the release with the slogan, the description, `docs/public/thumb.png` and
   a link to the note on the site. The changelog repository admits
   `skills-action` in `PUB_CHANGELOG`; the job mints its token from the
   organization secrets `OCTOLAB_RELEASER_CLIENT_ID` and
   `OCTOLAB_RELEASER_KEY`: without them a tag fails the job, a dispatch only
   warns.
   If only the announcement failed, rerun that job alone
   (`gh run rerun <run id> --failed`), or dispatch `cd` from `main`:
   `gh workflow run cd.yml -f tag=vX.Y.Z`, with `-f dry-run=true` to check
   the announcement of a released tag without writing it. A release is announced once: a
   second run finds its record and changes nothing.
6. Update the pin in the catalog's `ci.yml` and in the tools, or let
   Dependabot do it.

Until `cd` publishes the release, the tag is not locked: if `cd` fails, fix
the cause and dispatch it again, or delete the tag before anyone pins it.
