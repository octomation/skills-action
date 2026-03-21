---
title: "Migrating"
description: "What the workflows that call skills-action change: the cd.hub.yml layout with a GitHub App token, admission in PUB_SKILLS and check before the tag since v0.3.0; the move to v0.3.4, the cards of contract 1 of Hugs, hugs.json of the showcase and the links as one array; and v0.4.0, a gate of repository ids."
---

# Migrating

The action is before 1.0, so callers change their workflows when a release
says so (see [Versions and pinning](/versions/)). v0.4.0 changes the form
of the gate `PUB_SKILLS`: it admits repositories by id, and holds no names.
v0.3.4 writes the cards
and the files of versions of contract 1 of Hugs and keeps no backward
compatibility: what v0.3.3 and earlier wrote is not read as a card, and a
tool publishes again with this version to get one.

## v0.7.0 native Antigravity plugins

1. Check all published skill bodies. Move content over 24,000 UTF-8 bytes into references and release changed skills under new tags. Update any oversized bundle sources before enabling the new bundle builder.
2. Upgrade the showcase validator first. Pin the reviewed commit intended for v0.7.0 and run `vet` in `transition` mode before tagging the action. Its release publishes its own skill. Upgrade all Hugs readers before rebuilding bundles with Hugs v0.4.0 or later.
3. Update check, link and publish pins together. Rerun the connection skill to refresh `hub:skills v1`. Enable `binary-agents` only after the publisher and showcase both accept `surface.agents`.
4. Run each tool's Hubs workflow for its current release to add the native manifest on main. Republish with the original skill names and order. Rebuild bundles. Check native installs from main, a new tag and an older Claude-only tag. Use `vet --mode strict` after all current entries have both manifests and the checkout has all tags.

Existing tags keep their original manifests and payloads. Antigravity can import older Claude-only plugins by conversion. Reinstall to update.

## v0.6.1 breaking patch

Replace `extra-skills` with `skills` and include the primary name first. For Reminders, change `extra-skills: sync` to `skills: reminders sync` and keep `tool: reminders`. Changing just the key would publish only `sync`.

Update Check skills, Link skills and the publication job together with their pins. For local checks and the connection script replace `--extra-skills` with `--skills "reminders sync"`. Rerun the connection skill to refresh existing v1 blocks. A single same-name skill needs no change.

Upgrade the showcase validator and Hugs readers before publishing a renamed primary. Release changed skills under a new tag. To replay an older release use its original ordered names. Its existing plugin, tag and provenance stay frozen.

## v0.3.4 to v0.4.0

The gate `PUB_SKILLS` admits publishers, not names. Breaking for the owner
of a showcase: the value of the variable changes its form.

| v0.3.4 | v0.4.0 |
| :-- | :-- |
| `PUB_SKILLS` = `{"<name>": <repository id>}`: the tool and each extra skill of a repository, each a key | `PUB_SKILLS` = `{"<repository id>": "owner/repo"}`: one key per repository, whatever it publishes; the value is for people and decides nothing. A gate of the form before is refused: `PUB_SKILLS: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}` |
| one name, one repository, kept by the gate; a name reserved by a key of `PUB_SKILLS` | a plugin name belongs to the repository of its line in `ownership.yml` at the root of the showcase: the first publication claims it, a maintainer reserves one by hand, only removing the line frees it; `publish` refuses a name held by another repository, `vet` a record without a line or of another id |
| a skill name unique across the showcase | unique inside its plugin; the same name in two plugins is a notice of `vet` and `discovery`, since the skills CLI installs only the first |
| the admission command of `connect.mjs` and of a refusal, with `gh variable set`, refusing a name the gate gives to another repository | the command adds `{"<id>": "owner/repo"}` with `PATCH`, which keeps the sharing of the variable, creates it only when the organization has none, and reads it back |
| `revoke.mjs` removes the names of a tool from `PUB_SKILLS`; `--extra-skills` | `revoke.mjs` does not touch `PUB_SKILLS`: it prints the command that removes the repository's key, for the owner to decide; `--extra-skills` is gone |
| `describe --gate <file>` for a tool without a card | no `--gate`: the id of the line of `ownership.yml`, of the card, of the files of versions, else of the repository `provenance.json` names; a tool without a line gets one |

Steps:

1. Before the switch, run [`describe`](/describe/) of v0.4.0 in the
   showcase, so that every plugin has a card that names its repository by
   id, and commit the result. Review its `by-name` warnings: a plugin that
   only `provenance.json` names is owned by that name until then, and a name
   can move to another repository. Then seed `ownership.yml` from the
   records: one line per plugin name, `<name>: {"<repository_id>":
   "owner/repo"}`, the id of its card and files of versions and the
   `repository` of its card, sorted by name (`describe` writes the lines of
   the tools it describes). A name whose records name two ids is a conflict
   for the owner to settle before the file is committed. v0.4.0 publishes to
   no showcase without the file.
2. The switch is one step, with no value of the variable that admits a
   publisher under both versions: the owner rewrites `PUB_SKILLS` to the new form together with
   moving every publisher's pin to v0.4.0. After the rewrite, v0.3.4 and older
   refuse with `PUB_SKILLS: <k> is not a skill name`, where `<k>` is the first
   key of the gate: an admitted repository id, printed in the publisher's
   public log. So does a rerun of an old tag whose workflow pins such a
   version: it publishes only after its workflow moves to v0.4.0. Before the
   rewrite, v0.4.0 refuses with `PUB_SKILLS: a key is not a repository id; the
   gate is {"<repository id>": "owner/repo"}`, and its admission command
   refuses to write to a variable of the earlier form, so it never makes a gate
   of both forms. The rewrite of a gate of the earlier form, for an
   organization `acme`:

   ```sh-template
   ( set -e; v="$(gh variable get PUB_SKILLS --org acme)"; printf '%s' "$v" | jq -e 'type == "object" and all(.[]; type == "number")' >/dev/null; n="{}"; for id in $(printf '%s' "$v" | jq -r '[.[]] | unique | .[]'); do r="$(gh api repositories/$id -q .full_name)"; n="$(printf '%s' "$n" | jq -c --arg id "$id" --arg r "$r" '. + {($id): $r}')"; done; gh api -X PATCH orgs/acme/actions/variables/PUB_SKILLS -f value="$n" >/dev/null; gh variable get PUB_SKILLS --org acme | jq -e 'keys | all(test("^[1-9][0-9]*$"))' >/dev/null )
   ```

   It runs in a subshell that stops at the first failure: it refuses a value
   that is not of the earlier form, takes each id of the earlier values once,
   writes its current `owner/repo` from `gh api repositories/<id> -q .full_name`
   as the value, writes the whole object back with `PATCH`, which keeps the
   sharing, and reads it again to check that every key is an id. A repository
   that published several names gets one key. The value is never printed.
   When a value of the old gate is the id of a deleted repository, the
   rewrite stops with `gh: Not Found (HTTP 404)` and writes nothing: the
   owner removes that name from the old gate first, then runs it again.
3. The showcase's CI moves `vet` and `discovery` to v0.4.0: `vet` refuses
   a showcase without `ownership.yml`, a plugin with records and no line,
   and a card or file of a version of another id than its line, and both report a skill name two plugins share as a notice. Neither reads
   the gate.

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
| the tool registered in a registry file of the hub | the tool's repository admitted, by its id, in the showcase's variable `PUB_SKILLS` by an owner of its organization |
| the skill at a path of the registry | the skill at `skills/<tool>/`, each extra skill at `skills/<name>/`, extra skills in the input `extra-skills` |
| description, homepage, license and keywords of the plugin from the registry | from the repository: its description, website, license and topics, and the main `SKILL.md` |
| the catalog checked on the hub's side only | [`check`](/check/) on the working copy before the tag, in the job `hub-check` of CI |
| — | [`link`](/link/) in the job `links`: what the other showcases show of the tool |
| a pre-release refused or filtered out by the workflow | a pre-release is skipped by `publish`, and the step stays green |
| publishing an older version refused: no downgrades | an older tag writes its file of a version only |

Steps:

1. Ask an owner of the showcase's organization to admit your repository in
   `PUB_SKILLS`, and to install the GitHub App of
   `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` on the showcase
   with Contents: write and Variables: read. If the repository is not
   admitted, the first `publish` refuses with the command that admits it.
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
