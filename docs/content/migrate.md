---
title: "Migrating"
description: "What the workflows that call skills-action change for v0.3.0: the cd.hub.yml layout with a GitHub App token, the input tag, catalog-repository required, admission in PUB_SKILLS, check before the tag, and the hub's checks split into vet, discovery and claude-validate; and the move to v0.3.4, the card in schema 1 and the rewrite of a hub."
---

# Migrating

v0.3.0 is a minor release before 1.0, so callers change their workflows (see
[Versions and pinning](/versions/)). The hub's registry `catalog.json` gives
way to a record per tool built from the repository, and a gate of names; the
publisher's workflow becomes the layout all OctoLab hubs share. Everything
already published stays readable.

## Publishers

| v0.2 | v0.3.0 |
| :-- | :-- |
| a workflow of its own on `release` or `workflow_run` that calls `publish` | the [layout of the hubs](/publish/#the-workflow): the job `skills` of `.github/workflows/cd.hub.yml`, called by the job `hub` of the release workflow and run by hand with an input `tag` |
| `source-tag` and `source-sha` | `tag`; the action reads the commit of the tag itself. An empty `tag` means the newest stable release |
| a token in a secret, such as `SKILLS_HUB_TOKEN`, with contents write on the hub | a GitHub App token minted in the job from `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY`, without `permission-*`: Contents: write and Variables: read on the hub, for the gate |
| `catalog-repository` defaults to `octolab/skills` | required, no default |
| the tool registered in the hub's `catalog.json`, with its repository and skill path | the tool and each extra skill admitted in the hub's variable `PUB_SKILLS` by an owner of its organization; `catalog.json` is not read |
| the skill at the path of `catalog.json` | the skill at `skills/<tool>/`, each extra skill at `skills/<name>/` |
| extra skills listed in `catalog.json` | the input `extra-skills` |
| description, homepage, license and keywords of the plugin from `catalog.json` | from the repository: its description, website, license and topics, and the main `SKILL.md` |
| the catalog checked on the hub's side only | [`check`](/check/) on the working copy before the tag, in the job `hub-check` of CI |
| — | [`link`](/link/) in the job `links`: what the other hubs show of the tool |
| a pre-release refused or filtered out by the workflow | a pre-release is skipped by `publish`, and the step stays green |
| publishing an older version refused: no downgrades | an older tag writes its history file only |

Steps:

1. Ask an owner of the hub's organization to admit your names in `PUB_SKILLS`,
   and to install the GitHub App of `OCTOLAB_RELEASER_CLIENT_ID` and
   `OCTOLAB_RELEASER_KEY` on the hub with Contents: write and Variables:
   read. If the names are missing, the first `publish` refuses with the
   command that admits them.
2. Move the skill to `skills/<tool>/` if it lives elsewhere.
3. Run the [skills-action skill](/connect/), or its script `connect.mjs`,
   with the tool's channel inputs. It writes `cd.hub.yml`, the job `hub` of
   the release workflow and the job `hub-check` of CI, and adds the hub
   blocks to `AGENTS.md`.
4. Remove the old workflow that calls the action outside `cd.hub.yml` and
   `hub-check`, such as `skills.yml`: it would publish twice. The script
   names it and leaves it to you. The secret `SKILLS_HUB_TOKEN` is not needed
   any more.
5. Optionally declare `platforms`, `embedded` and `binary`, `mcp` and `guide`,
   and add `metadata.summary` and `metadata.platforms` to each `SKILL.md`.
6. Put the repository's card in order: description, website, topics of the
   axes (`kind--cli`, `theme--dev-workflow` and so on), the heading and first
   paragraph of `README.md`, and `docs/public/thumb.png`. See
   [The record](/record/); the skill writes this into `AGENTS.md`.
7. A tool already in the hub runs `Hubs` once by hand with an empty tag,
   after it is connected and v0.3.0 is released: the
   [publication again](/publish/#running-it-again) writes its record,
   `plugin.json` and its entry of `marketplace.json` by the new rule.

New optional inputs: `extra-skills`, `platforms`, `embedded`, `binary`,
`mcp`, `guide`, `links`. New outputs of `publish`: `record`, the record as the
hub got it, and `warnings`. The outputs of v0.2 stay as they were.

## The hub

| v0.2 | v0.3.0 |
| :-- | :-- |
| `command: check` checks the catalog checkout | `command: check` checks a publisher's working copy before the tag |
| the catalog check: registry, generated files, payloads, tags, `claude plugin validate` | [`command: vet`](/vet/) on the checkout, `octolab-skills claude-validate` and [`inspect`](/inspect/) per tool |
| the input `discovery` of `check`, a comparison with the skills CLI | the command [`discovery`](/discovery/) with the input `listing`: a saved listing of the CLI's `resolveSource`, not the output of `add --json` |
| `octolab-skills generate` from `catalog.json` | removed: `publish` writes `plugin.json` and the tool's entry of `marketplace.json` by the rule |
| hand-written records of hub-kit, `catalog/<tool>/index.json` | [`describe`](/describe/), run once by the hub's owner, writes a derived record and the history of every tool; after that only publications write records |

The hub runs no workflow that writes records: no schedule, no
`repository_dispatch`. The order of the move:

1. The hub's CI moves to v0.3.0 with `vet` in the `transition` mode.
2. The hub's owner runs [`describe`](/describe/) once, at a terminal, with
   the value of `PUB_SKILLS` in `--gate` and the links files of the
   neighbour hubs, reviews the derived records and history files it writes,
   and commits them.
3. Tools connect to the layout, bump their pin and publish with v0.3.0; each
   tool already in the hub publishes its current version again by hand.
4. While a tool still publishes with an old pin, the old pin rewrites
   `marketplace.json` and the tool's `plugin.json` from `catalog.json`; `vet`
   in the `transition` mode warns under a derived record, and the tool's next
   publication with v0.3.0 restores the rule. A tool whose record was
   published by v0.3.0 and which then publishes with an old pin makes `vet`
   fail until it publishes again with v0.3.0.
5. The hub drops `tools` from `catalog.json` and moves `vet` to
   `--mode strict` once no old pin of the action is left, every tool has been
   published again with v0.3.0, and `vet --mode strict` passes.

## What stays readable

Published releases are frozen, and v0.3.0 reads them as they are:

- `plugins/<tool>/provenance.json` keeps schema 1 and its format; the skill
  folders under `plugins/<tool>/skills/` are unchanged;
- the hub tags `<tool>--vX.Y.Z` keep their form, and `publish` sets them as
  before;
- [`inspect`](/inspect/) has the same inputs and outputs and reads every
  publication since v0.1;
- the digest `octolab-skill-sha256-v1` is unchanged;
- a hand-written record of hub-kit at `catalog/<tool>/index.json` was
  accepted by `vet` in the `transition` mode until `describe` replaced it;
  since v0.3.4 `vet` refuses it and names `describe`.

## v0.3.3 to v0.3.4

v0.3.4 breaks within v0.3, as the series may until its contract settles:
the card is `schema: 1`, the number of every hub, with `digest` and `link`;
every history file carries `install`. The hub moves first, in one change:

1. Its CI moves to v0.3.4 (`vet`, `claude-validate`, `inspect`).
2. Its owner runs [`rewrite`](/vet/#rewrite) on a checkout, runs `vet`, and
   commits the cards and history files it wrote; the plugins and skills do
   not change. A card behind its `provenance.json` is left: that tool
   publishes again.
3. Tools move their pin to v0.3.4 and pass `catalog-repository` to `check`
   (the area `Check skills` v2 of the skill does). A tool that publishes
   with v0.3.3 after the move writes a card of schema 2 and turns `vet` red
   until it publishes again with v0.3.4, or the hub is rewritten again.

Read the [release notes](/changelog/v0.3.4/) for every breaking part.
