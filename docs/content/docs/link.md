---
title: "Link for the other channels"
description: "Run skills-action link in cd.hub.yml: #SkillsRef of the contract of Hugs, the facts of a tool in a skills showcase that the other channels of the release keep as a neighbour; and link --hub, the links file of every tool of a showcase checkout."
---

# Link for the other channels

The showcases of one family show each other: the card of a tool in a
Homebrew tap or in the install scripts links to its card in the skills
showcase. `link` gives the facts of that link. It runs in the job `links` of
[`cd.hub.yml`](/publish/#the-workflow), before any channel publishes, and
the job `links` passes what all channels gave to every publish job in one
input, `links`.

```yaml
      # hub:link:skills v1
      - name: Link skills
        continue-on-error: true
        uses: octomation/skills-action@v0.7.0
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          link-file: .hub-links/skills.json
          catalog-repository: example/skills
          tool: rocket
          skills: rocket rocket-deploy
      # /hub:link:skills
```

The step runs with `continue-on-error`: a link that fails is a missing
neighbour, never a failed release.

## The link

`link` prints one JSON object, `#SkillsRef` of the contract of Hugs
(`dist/schema/hugs/skills.cue`), writes it to `link-file` and to the output
`link`. For rocket v1.2.0, with its extra skill `rocket-deploy`:

```json
{
  "type": "skills",
  "showcase": "example/skills",
  "name": "rocket",
  "tag": "v1.2.0",
  "skills": [ "rocket", "rocket-deploy" ]
}
```

- `type` is `skills`, the type of the showcase.
- `showcase` is `catalog-repository`, the showcase the channel publishes
  into, `owner/name`.
- `name` is the tool, its folder in the showcase.
- `tag` is the released tag the link is of.
- `skills` names the skills, the main one first.

The link holds facts only: no address of a page and no command. Hugs builds
the page of the card and the commands that install the skills from these
facts and from the configuration of the showcase. The other channels keep
the object as it is, one element of `neighbors` of their cards.

## No link

`link` gives no link, an empty output, `decision: none` and no file, with a
note, for:

- a private repository;
- a tag that is not `vX.Y.Z`, or a pre-release: the skills showcase does
  not publish it;
- a tag without a GitHub release, or whose release is a draft or marked a
  pre-release: `publish` refuses or skips it, so there is no card to link;
- an empty tag in a repository without a stable `vX.Y.Z` release.

A `catalog-repository` that is not `owner/name`, a tag that does not exist,
or a skill without `skills/<name>/SKILL.md` at the tag, is an error of the
step. The file must name its folder in `name` and the plugin in `metadata.tool`.

Its network is the publisher's own repository only, through the API: is it
public, is the tag there and released, are the skills at the tag. It reads
no showcase and needs no showcase token.

## Inputs

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `link` |
| `tool` | | the tool, as for [`publish`](/publish/#inputs); required |
| `tag` | | the released tag, `vX.Y.Z`; empty: the latest stable release, as for `publish` |
| `catalog-repository` | | the showcase, `owner/name`; required |
| `skills` | | all skill names in order, primary first (default `tool`), as for `publish` |
| `link-file` | | where to write the link, JSON; `.hub-links/skills.json` in `cd.hub.yml` |
| `github-token` | `github.token` | reads the tool repository |

The other inputs of the channel, such as `embedded` or `platforms`, do not
change the link.

## Outputs

| Output | |
| :-- | :-- |
| `decision` | `link` when the link is written, `none` when there is none |
| `changed` | `false`: `link` writes to no showcase |
| `link` | the link, JSON `#SkillsRef`; empty when there is none |

## Every tool of a showcase

`link --hub` gives the links file of a whole showcase checkout: one object
keyed by `repository_id`, each link a `#SkillsRef` with the field
`repository` added. A neighbour showcase reads it to show the skills of
tools it already holds, without waiting for their next release;
[`describe`](/describe/) reads such files of the other showcases in the same
way, and drops `repository`.

```bash
d="${TMPDIR:-/tmp}/skills-action-0.7.0"
[ -d "$d" ] || git clone --depth 1 --branch v0.7.0 https://github.com/octomation/skills-action "$d"
node "$d/bin/octolab-skills.mjs" link --hub ../skills --repository example/skills > skills.links.json
```

```json
{
  "700000001": {
    "repository": "acme/rocket",
    "type": "skills",
    "showcase": "example/skills",
    "name": "rocket",
    "tag": "v1.2.0",
    "skills": [ "rocket" ]
  }
}
```

The links come from the cards `catalog/<tool>/index.json` of contract 1 and
type `skills`, at the tag of each card. Anything else, such as a card the
action wrote before contract 1, is skipped with a note on stderr. Several
tools of one repository give one link, of the main tool: the one whose name
is the name of the repository (case aside), else the one of the newest tag,
a tie by name order; a notice names the others. The showcase is
`--repository owner/name`, else `CATALOG_REPOSITORY`, else the `origin` of
the checkout; without one, `link --hub` fails.
