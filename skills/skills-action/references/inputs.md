# Inputs of octomation/skills-action

Only what is specific to skills; the card of the tool (name, what it is, site,
kind, theme, family, status, license, picture, slogan) comes from the repository,
its release and the files at the tag, never from an input.

| Input | Commands | Value |
| --- | --- | --- |
| `command` | — | `check`, `publish`, `link`, `vet`, `inspect`, `discovery`; `publish` by default |
| `tool` | check, publish, link, inspect | the folder `skills/<tool>` and the name of the main skill |
| `extra-skills` | check, publish, link | other skills of the tool, `skills/<name>` each, separated by spaces, in the order to show them |
| `platforms` | check, publish | `macos`, `linux`, `windows`, separated by spaces |
| `embedded`, `binary` | check, publish, link | `true` when the tool's binary installs the skills itself; `binary` is that command, the tool name by default |
| `mcp` | check, publish | `true` when the tool serves MCP tools |
| `guide` | check, publish | https page about using the tool with agents |
| `catalog-repository` | publish, link, check (required) | the hub, `owner/name`; its site makes the card's link, so a hub without a known site is refused |
| `token` | publish; check | writes to the hub and reads its variables (repository permissions Contents: write and Variables: read); with it `check` also checks the gate. A GitHub App token from `actions/create-github-app-token` is minted without `permission-*` inputs: it then has every permission of the App's installation, which must include both; v3.4.0 has no input for Variables, and `permission-contents` alone narrows the token to contents, so `publish` cannot read `PUB_SKILLS` |
| `tag` | publish, link; check | the released tag `vX.Y.Z`; in `publish` and `link` an empty tag means the latest stable release (a `vX.Y.Z` with a GitHub release that is neither a draft nor a pre-release); in `check`, the tag to come (empty: the pushed tag on a tag push). The tag of the current release publishes the card again; an older one adds its version to the hub's history; a pre-release or a draft is skipped |
| `links` | publish | the links of the other hubs, `{ "<channel>": <link> }`, from the job `links` of `cd.hub.yml`; what the skills hub does not show is dropped silently, a bad link or fact with a warning |
| `dry-run` | publish | `true`: everything but the writes to the hub; prints what it would commit and tag |
| `link-file` | link | where `link` writes the link of this channel, `.hub-links/skills.json` in `cd.hub.yml` |
| `github-token` | check, publish, link | reads the tool repository; the workflow's token by default |
| `path` | check, vet, inspect, discovery | the working copy, or the hub checkout |

In `SKILL.md` of every skill: `metadata.version` is the tag without `v`;
`metadata.tool-version-range` names the tool versions it works with;
`metadata.summary` is one line of at most 160 characters for people;
`metadata.platforms` names the platforms of the skill: the tool's for the main
skill, the same or fewer for an extra skill.
