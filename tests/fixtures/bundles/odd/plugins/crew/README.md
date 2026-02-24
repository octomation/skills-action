# crew

The tools of the crew in one plugin: Telegram exports, reviews and the sync of reminders.

This plugin is a bundle of the skills showcase octolab/skills: Hugs builds it (`hugs bundle`) from the skills the tools of the showcase published, and builds it again when one of them changes. Nobody edits it by hand.

## Install

Claude Code:

```sh
claude plugin marketplace add octolab/skills && claude plugin install crew@octolab
```

Codex:

```sh
codex plugin marketplace add octolab/skills && codex plugin add crew@octolab
```

The skills CLI, by the path of the plugin:

```sh
npx skills add octolab/skills/plugins/crew --skill '*'
```

## Skills

| Skill | Copy of | What it does |
| --- | --- | --- |
| `crew:crew` | — | The index: what the bundle holds. |
| `crew:telegram` | `indexit:indexit` | Export and inspect Telegram data with the indexit CLI: list dialogs and forum topics, describe channels, groups and invite links, export message history or exact linked messages as JSONL, and download media. |
| `crew:review` | `maintainer:review` | Write a review report of a repository in a fixed form, in one of three modes, and check the form: code mode asks if the maintainer can release the code, issue mode asks if the backlog states the truth, security mode asks who can harm the user or the release channel. |
| `crew:tasks` | `reminders:sync` | Import a selected Apple Reminders list into a running Tact Reminders service or export its vault to that list with remindersctl. |

## Names

Each skill is a byte copy of the folder of its source, `plugins/<plugin>/skills/<skill>/` of the showcase. When its name in the bundle is not the name of the source, only the value of `name` in the frontmatter of its `SKILL.md` is replaced, and every other byte stays: a copy may still name itself by the name of its source in its text. `bundle.json` records the source of every skill, the digest of the source and the digest of the copy (octolab-skill-sha256-v1).

## Why an index skill

No canon asks for `crew:crew`. The Agent Skills specification (https://agentskills.io/specification) requires only the name and the description of a skill and has no entry or index skill; Claude Code needs no main skill in a plugin and names its skills `<plugin>:<skill>`; Codex needs none either. The index is here so that an agent that sees the bundle can tell what it holds.

## Why there is no version

Neither `plugin.json` nor the entry of the marketplace carries a version. Claude Code then tracks the git commit of the marketplace: every commit of the showcase is a new version of the bundle to it, which does no harm. Codex installs the bundle as the version `local`. The skills CLI follows the skills it installed one by one: a skill the bundle gains later arrives only with another `npx skills add`; and of skills of one name it takes the first by the order of the marketplace, which is why the bundles stand after the tools there.
