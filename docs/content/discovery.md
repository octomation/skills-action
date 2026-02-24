---
title: Discovery in the hub
description: Compare what the skills CLI finds in a hub checkout with what the hub publishes, offline, from a saved listing.
---

# Discovery in the hub

`discovery` checks that the skills CLI (`npx skills`) finds in the hub
exactly the skills the hub publishes, each where it is published. It reads a
listing saved by the CLI and the hub checkout; it needs no network and no
token.

## The listing

The listing is what the CLI lists for `npx skills add <hub> --list`, taken
from its documented library API: `resolveSource(<hub checkout>)` of the
package `skills`, whose `skills` array holds one `SkillInfo` per skill
(`name`, `description`, `path` relative to the checkout, and optionally
`duplicates` and `pluginName`). Save it as JSON, the array alone or
`{ version, source, skills, warnings }`: `warnings` are what the CLI
reported through `onWarning` (a skill it skipped, with the reason), shown as
warnings. The text `--list` prints is not documented,
so `discovery` does not read it.

## In the hub's workflow

Add these steps to the workflow that checks incoming records on push and pull
request; pin the CLI version the hub trusts. The CLI needs Node.js 22.20 or
later and is installed outside the checkout, without install scripts:

```yaml
- name: Set up Node.js for the skills CLI
  uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
  with: { node-version: 24 }

- name: List the skills with the skills CLI
  env:
    SKILLS_VERSION: 1.9.0   # hub: the version of the skills CLI the hub pins
    DISABLE_TELEMETRY: '1'
  run: |
    npm install --no-save --no-audit --no-fund --ignore-scripts --prefix "${RUNNER_TEMP}/skills-cli" "skills@${SKILLS_VERSION}"
    node --input-type=module -e "
      const m = await import(process.argv[1])
      const warnings = []
      const onWarning = (w) => warnings.push({ code: w?.code ?? null, message: String(w?.message ?? w) })
      const s = await m.resolveSource(process.argv[2], { onWarning })
      console.log(JSON.stringify({ version: m.version, source: s.source, skills: s.skills, warnings }, null, 2))
      await s.dispose()
    " "${RUNNER_TEMP}/skills-cli/node_modules/skills/dist/index.mjs" "${GITHUB_WORKSPACE}" >"${RUNNER_TEMP}/skills-listing.json"

- name: Compare it with the published skills
  uses: octomation/skills-action@v0.4.2
  with:
    command: discovery
    listing: ${{ runner.temp }}/skills-listing.json
```

| Input | Default | |
| :-- | :-- | :-- |
| `command` | `publish` | `discovery` |
| `listing` | | the saved listing, required |
| `path` | `.` | the hub checkout |

## What it refuses

A skill is the pair of its plugin and its name: the plugin is the listing's
`pluginName`, else the folder of its `path`. A bundle that the hub's
`hugs.json` declares (see [Bundles](/vet/#bundles)) publishes every skill
of its declaration under its name in the bundle,
`plugins/<bundle>/skills/<name>`, and its index,
`plugins/<bundle>/skills/<bundle>`. A copy under the name of its source is
the same pair as its source: whichever of the two the CLI lists first, the
other as its duplicate counts as found, with no notice.

- a skill that a `plugins/<tool>/provenance.json` lists, but the CLI does
  not find, or finds anywhere but `plugins/<tool>/skills/<name>`;
- a skill the CLI finds that the hub does not publish;
- a name declared by several folders that are not published skills of that
  name in other plugins (`duplicates`: the CLI installs only the first), or
  a skill of one plugin listed twice;
- a `pluginName`, when the listing has one, other than the tool;
- a tool with no entry in `.claude-plugin/marketplace.json`, or one whose
  `source` is not `./plugins/<tool>`;
- a listing of a source other than the local checkout (`source.type`);
- a listing of another shape, or a checkout that does not exist.

The same skill name in two plugins, such as `maintainer:review` and
`other:review`, is not refused: the marketplace keeps them apart by their
plugin. It is a `notice:` line, under the action a `::notice::`
annotation that stays out of `Needs attention`, since the skills CLI installs only the first
of two skills of one name and lists the other as its duplicate; the
duplicate counts as found. Problems then name such a skill
`<plugin>:<name>`.

A skill without `path` (a well-known source) is a warning, and so is a local
listing whose `source.url` is another path than the checkout. Neither check
proves that a listing is fresh: build it in the same run, as above.

## Without the action

```sh
node bin/octolab-skills.mjs discovery <hub checkout> <listing.json>
```

```text
OK 5 skill(s) found by skills 1.9.0, 5 published, 3 marketplace entries
```
