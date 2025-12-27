---
title: "Migrating"
description: "What the workflows that call skills-action change: the cd.hub.yml layout with a GitHub App token, admission in PUB_SKILLS and check before the tag since v0.3.0; and the move to v0.3.4, the cards of contract 1 of Hugs, hugs.json of the showcase and the links as one array."
---

# Migrating

The action is before 1.0, so callers change their workflows when a release
says so (see [Versions and pinning](/versions/)). v0.3.4 writes the cards
and the files of versions of contract 1 of Hugs and keeps no backward
compatibility: what v0.3.3 and earlier wrote is not read as a card, and a
tool publishes again with this version to get one.

## v0.3.3 to v0.3.4

| v0.3.3 | v0.3.4 |
| :-- | :-- |
| a card of `schema: 2` with `publisher`, and `neighbors` an object by channel with the URLs and install commands of the other hubs | a card of contract 1, `schema: 1`: `type`, `written_by`, and `neighbors` the array of the links of the other channels; no address and no command, Hugs makes them from the facts |
| a file of a version with `publisher` | a file of a version with `type`, `written_by` and `ref`, the showcase tag `<tool>--vX.Y.Z`; no command |
| any repository named by `catalog-repository` | a showcase with `hugs.json` at its root, `type: "skills"` and a `schema` of at least 1; `publish` refuses any other before it writes |
| `link` gives the URL of the card, its skills and install commands | `link` gives `#SkillsRef`: `type`, `showcase`, `name`, `tag`, `skills` |
| the input `links`, one object keyed by channel | the input `links`, one array of the links of the other channels, `jq -s '.' .hub-links/*.json` |
| `vet` with the input `mode`, `transition` or `strict` | the same modes, about the inventory only; a record of the contract before is refused in both |
| blocks `hub:presentation v2` and `hub:skills v2` of `AGENTS.md` | blocks `v1` of the new line |

The showcase moves first:

1. Its owner adds `hugs.json` at the root of the showcase:

   ```json
   {
     "schema": 1,
     "type": "skills",
     "site": "https://skills.example.org",
     "marketplace": "example"
   }
   ```

2. Its CI moves to v0.3.4 (`vet`, `claude-validate`, `inspect`). `vet`
   refuses every card and file of a version that v0.3.3 or earlier wrote,
   naming the fix: a publication again with this version.
3. Every tool moves its pin to v0.3.4 and publishes its current version
   again by hand (the `Hubs` workflow with an empty tag), and every older
   version in `history/<tool>/` by its tag: a publication rewrites the file
   of its own version only. `publish` takes an older version only when the
   showcase has its tag `<tool>--vX.Y.Z`; the file of a version without it
   is removed by the showcase's owner. The skill `skills-action` of this version
   rewrites its areas of the workflows in the new form and replaces the
   step `Merge the links` of an existing `cd.hub.yml`, which merged the
   links into an object, with the one that gathers them into an array; a
   step of another form is refused with its line. It replaces the blocks
   `hub:presentation v2` and `hub:skills v2` of `AGENTS.md` with the blocks
   `v1`: a block of any other version than the skill's is replaced.
4. A tool that never published with the action gets a derived card from
   [`describe`](/describe/), run once by the owner.

The other channels of a release give their links in the form of the
contract too: a link of another form makes `publish` refuse, so their
actions move to the contract before or with this one.

## From v0.2

| v0.2 | v0.3 |
| :-- | :-- |
| a workflow of its own on `release` or `workflow_run` that calls `publish` | the [layout of the hubs](/publish/#the-workflow): the job `skills` of `.github/workflows/cd.hub.yml`, called by the job `hub` of the release workflow and run by hand with an input `tag` |
| `source-tag` and `source-sha` | `tag`; the action reads the commit of the tag itself. An empty `tag` means the newest stable release |
| a token in a secret, such as `SKILLS_HUB_TOKEN`, with contents write on the hub | a GitHub App token minted in the job from `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY`, without `permission-*`: Contents: write and Variables: read on the showcase, for the gate |
| `catalog-repository` with a default | required for `publish` and `link`, no default |
| the tool registered in a registry file of the hub | the tool and each extra skill admitted in the showcase's variable `PUB_SKILLS` by an owner of its organization |
| the skill at a path of the registry | the skill at `skills/<tool>/`, each extra skill at `skills/<name>/`, extra skills in the input `extra-skills` |
| description, homepage, license and keywords of the plugin from the registry | from the repository: its description, website, license and topics, and the main `SKILL.md` |
| the catalog checked on the hub's side only | [`check`](/check/) on the working copy before the tag, in the job `hub-check` of CI |
| — | [`link`](/link/) in the job `links`: what the other showcases show of the tool |
| a pre-release refused or filtered out by the workflow | a pre-release is skipped by `publish`, and the step stays green |
| publishing an older version refused: no downgrades | an older tag writes its file of a version only |

Steps:

1. Ask an owner of the showcase's organization to admit your names in
   `PUB_SKILLS`, and to install the GitHub App of
   `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` on the showcase
   with Contents: write and Variables: read. If the names are missing, the
   first `publish` refuses with the command that admits them.
2. Move the skill to `skills/<tool>/` if it lives elsewhere.
3. Run the [skills-action skill](/connect/), or its script `connect.mjs`,
   with `--hub <showcase>` and the tool's channel inputs. It writes
   `cd.hub.yml`, the job `hub` of the release workflow and the job
   `hub-check` of CI, and adds the blocks to `AGENTS.md`.
4. Remove the old workflow that calls the action outside `cd.hub.yml` and
   `hub-check`, such as `skills.yml`: it would publish twice. The script
   names it and leaves it to you.
5. Optionally declare `platforms`, `embedded` and `binary`, `mcp` and
   `guide`, and add `metadata.summary` and `metadata.platforms` to each
   `SKILL.md`.
6. Put the repository's card in order: description, website, topics of the
   axes (`kind--cli`, `theme--dev-workflow` and so on), the heading and first
   paragraph of `README.md`, and `docs/public/thumb.png`. See
   [The record](/record/); the skill writes this into `AGENTS.md`.
7. Run `Hubs` once by hand with an empty tag: the
   [publication again](/publish/#running-it-again) writes the card,
   `plugin.json` and the entry of `marketplace.json` by the rule.

## What stays readable

Published releases are frozen, and this version reads them as they are:

- `plugins/<tool>/provenance.json` keeps schema 1 and its format; the skill
  folders under `plugins/<tool>/skills/` are unchanged;
- the showcase tags `<tool>--vX.Y.Z` keep their form, and `publish` sets
  them as before;
- [`inspect`](/inspect/) has the same inputs and outputs and reads every
  publication since v0.1;
- the digest `octolab-skill-sha256-v1` is unchanged.

Read the [release notes](/changelog/v0.3.4/) for every breaking part.
