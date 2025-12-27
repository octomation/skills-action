---
title: "Link for the other hubs"
description: "Run skills-action link in cd.hub.yml: the card URL and the install commands of a tool in the skills hub, a JSON object the neighbour hubs show; and link --hub, the links file of every tool of a hub checkout."
---

# Link for the other hubs

The OctoLab hubs show each other: the card of a tool in the Homebrew tap or
the install scripts links to its card in the skills hub, with the commands
that install its skills. `link` gives that link. It runs in the job `links`
of [`cd.hub.yml`](/publish/#the-workflow), before any channel publishes,
and the job `links` passes what all channels gave to every publish job in
one input, `links`.

```yaml
      # hub:link:skills v1
      - name: Link skills
        continue-on-error: true
        uses: octomation/skills-action@v0.3.4
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          link-file: .hub-links/skills.json
          catalog-repository: octolab/skills
          tool: maintainer
          extra-skills: review
          embedded: 'true'
      # /hub:link:skills
```

The step runs with `continue-on-error`: a link that fails is a missing
neighbour, never a failed release.

## The link

`link` prints one JSON object, writes it to `link-file` and to the output
`link`. For maintainer, with its extra skill `review` and `embedded: 'true'`:

```json
{
  "url": "https://skills.octolab.org/tools/maintainer/",
  "install": [
    { "id": "claude", "command": "claude plugin marketplace add octolab/skills && claude plugin install maintainer@octolab" },
    { "id": "codex", "command": "codex plugin marketplace add octolab/skills && codex plugin add maintainer@octolab" },
    { "id": "skills", "command": "npx skills add octolab/skills --skill maintainer --skill review" },
    { "id": "binary", "command": "maintainer skill install --agent claude-code" }
  ],
  "skills": [ "maintainer", "review" ]
}
```

`url` and `install` are the card's own link, written by the same code
(`schema/address.mjs`) into [`link` of the card](/record/#the-link):

- `url` is the card of the tool, `<site of the hub>/tools/<tool>/`.
- `install` lists the commands, the main one first, each whole: it adds the
  hub's marketplace, which changes nothing when it is already added from
  the same source, then installs the plugin, for Claude Code and for Codex;
  the skills CLI with every skill, the main one first; and the tool's own
  binary, only when `embedded` is `true`. The marketplace serves the current
  version, so the commands pin none: at publication that is the tag
  published. The commands of one version are in the
  [history](/record/#history). A second run of a line changes nothing from
  Claude Code 2.1.68; on an older Claude Code, which refuses a marketplace
  already added, run the part after `&&`. The lines need PowerShell 7 or
  later, cmd, bash or zsh.
- `skills` names the skills, the main one first.

The addresses follow a rule the action knows per hub. Today one hub has it:
`octolab/skills`, whose site is `https://skills.octolab.org` and whose
marketplace is `octolab`, the name in its `.claude-plugin/marketplace.json`,
repeated in the action so that `link` reads no hub. `check` and `publish`
refuse a hub without the rule, since the card carries its link.

## No link

`link` gives no link, an empty output, `decision: none` and no file, with a
note, for:

- a private repository;
- a tag that is not `vX.Y.Z`, or a pre-release: the skills hub does not
  publish it;
- a tag without a GitHub release, or whose release is a draft or marked a
  pre-release: `publish` refuses or skips it, so there is no card to link;
- an empty tag in a repository without a stable `vX.Y.Z` release;
- a hub without a rule of addresses.

A tag that does not exist, or a skill without `skills/<name>/SKILL.md` at the
tag, is an error of the step: the inputs are wrong.

Its network is the publisher's own repository only, through the API: is it
public, is the tag there and released, are the skills at the tag. It reads no hub and
needs no hub token.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `link` |
| `tool` | | the tool, as for [`publish`](/publish/#inputs); required |
| `tag` | | the released tag, `vX.Y.Z`; empty: the latest stable release, as for `publish` |
| `catalog-repository` | | the hub, `owner/name`; its rule of addresses; required |
| `extra-skills` | | the other skills of the tool, as for `publish` |
| `embedded`, `binary` | `false`, the tool | the binary command, when it installs the skills itself |
| `link-file` | | where to write the link, JSON; `.hub-links/skills.json` in `cd.hub.yml` |
| `github-token` | `github.token` | reads the tool repository |

## Outputs

| Output | |
| :-- | :-- |
| `decision` | `link` when the link is written, `none` when there is none |
| `changed` | `false`: `link` writes to no hub |
| `link` | the link, JSON `{url, install, skills}`; empty when there is none |

## Every tool of a hub

`link --hub` gives the links file of a whole hub checkout: one object keyed
by `repository_id`, each link with the field `repository`. A neighbour hub
reads it to show the skills of tools it already holds, without waiting for
their next release; [`describe`](/describe/) reads such files of the other
hubs in the same way.

```bash
d="${TMPDIR:-/tmp}/skills-action-0.3.4"
[ -d "$d" ] || git clone --depth 1 --branch v0.3.4 https://github.com/octomation/skills-action "$d"
node "$d/bin/octolab-skills.mjs" link --hub ../skills > skills.links.json
```

```json
{
  "325270885": {
    "repository": "octomation/maintainer",
    "url": "https://skills.octolab.org/tools/maintainer/",
    "install": [ … ],
    "skills": [ "maintainer", "review" ]
  }
}
```

The links come from the cards `catalog/<tool>/index.json` of schema 1, at
the tag of each card; the `binary` command follows the card's `surface`, so
a derived card, whose `surface` is `null`, has none. Anything else, a card
of schema 2 of a hub not yet [rewritten](/vet/#rewrite) included, is skipped
with a note on stderr. Several tools of one repository give one link, of the main tool: the
one whose name is the name of the repository (case aside), else the one of
the newest tag, a tie by name order; a notice names the others. The hub is the `origin` of the checkout, `--repository owner/name`
or `octolab/skills` by default.
