# Inputs of octomation/skills-action

Only what is specific to skills; the card of the tool (name, what it is, site,
kind, theme, family, status, license, picture, slogan) comes from the repository,
its release and the files at the tag, never from an input.

| Input | Commands | Value |
| --- | --- | --- |
| `command` | — | `check`, `publish`, `link`, `vet`, `inspect`, `discovery`; `publish` by default |
| `event-file` | check | path to a GitHub Actions event payload JSON file containing `.repository` (e.g. `${{ github.event_path }}`); mutually exclusive with `repository-file`, one required for `check` |
| `repository-file` | check | path to a bare GitHub repository JSON object file (e.g. `gh api repos/<owner>/<repo>`, or `-` for stdin in the CLI); mutually exclusive with `event-file`, one required for `check` |
| `tool` | check, publish, link, inspect | the plugin name used by every skill in `metadata.tool` |
| `skills` | check, publish, link | all skill folder names separated by spaces or new lines, primary first. Omit for a single skill named after `tool` |
| `platforms` | check, publish | `macos`, `linux`, `windows`, separated by spaces |
| `binary-agents` | check, publish | With `embedded: true`, agents confirmed by the installer (space-separated `antigravity`, `codex`, `claude-code`). Omit when unknown or until publisher and showcase read `surface.agents`. |
| `embedded`, `binary` | check, publish | `true` when the tool's binary installs the skills itself; `binary` is that binary, the tool name by default |
| `mcp` | check, publish | `true` when the tool serves MCP tools |
| `guide` | check, publish | https page about using the tool with agents |
| `catalog-repository` | publish, link (required) | the hub, `owner/name`; `publish` reads its `hugs.json` first and refuses a hub without one, of another type or of an older contract. Rejected by `check` |
| `token` | publish | writes to the hub and reads its variables (repository permissions Contents: write and Variables: read). A GitHub App token from `actions/create-github-app-token` is minted without `permission-*` inputs: it then has every permission of the App's installation, which must include both; v3.4.0 has no input for Variables, and `permission-contents` alone narrows the token to contents, so `publish` cannot read `PUB_SKILLS`. Rejected by `check` |
| `tag` | publish, link; check | the released tag `vX.Y.Z`; in `publish` and `link` an empty tag means the latest stable release (a `vX.Y.Z` with a GitHub release that is neither a draft nor a pre-release); in `check`, the tag to come (empty: the pushed tag on a tag push). The tag of the current release publishes the card again; an older one adds its version to the hub's history; a pre-release or a draft is skipped |
| `links` | publish | the links of the other channels of the release, a JSON array of their `#…Ref`, from the job `links` of `cd.hub.yml` (`jq -s '.' .hub-links/*.json`); the link to this hub is dropped; a link of no known form, or two of one type to one hub, is a refusal |
| `dry-run` | publish | `true`: everything but the writes to the hub; prints what it would commit and tag |
| `link-file` | link | where `link` writes `#SkillsRef` of this channel (`type`, `showcase`, `name`, `tag`, `skills`), `.hub-links/skills.json` in `cd.hub.yml` |
| `github-token` | publish, link | reads the tool repository; the workflow's token by default. Ignored by `check` |
| `path` | check, vet, inspect, discovery | the working copy, or the hub checkout |

In `SKILL.md` of every skill: `metadata.version` is the tag without `v`;
`metadata.tool-version-range` names the tool versions it works with;
`metadata.summary` is one line of at most 160 characters for people;
`metadata.platforms` names the platforms of the skill: the tool's for the main
skill, the same or fewer for an extra skill.
