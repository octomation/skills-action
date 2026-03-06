---
title: "Ordered skills"
description: "Choose the primary skill, publish a plugin with several skills and keep older versions installable."
---

# Ordered skills

The plugin name identifies the catalog page, ownership line and showcase tag. Its skills can have any valid names. For example, this plugin exposes `maintainer:cli` as its primary skill.

```yaml
with:
  tool: maintainer
  skills: cli review release contribute
```

Pass the same values to `check`, `link` and `publish`. For a local check or the connection script, use `--tool maintainer --skills "cli review release contribute"`. For the [migration](/migrate/), change all three workflow steps together.

## Choose the list

- Omit `skills` for one skill named after the plugin. Set `skills: cli` for a single skill called `cli`.
- Separate names with spaces or new lines. Each name must be unique within the plugin, lowercase kebab-case, at most 64 characters and cannot consist solely of digits.
- In each `skills/<name>/SKILL.md`, set `name` to the folder name, `metadata.tool` to the plugin name and `metadata.version` to the release version without `v`.
- Put the primary skill first. Its description supplies the plugin and marketplace descriptions. Its version range and digest appear on the card. Every skill keeps its own summary and platforms.

## What the showcase stores

The example above writes `plugins/maintainer/skills/cli/` and three sibling directories. The plugin still belongs to the repository that claimed `maintainer` in `ownership.yml`. Admission through `PUB_SKILLS` covers the repository.

The card, link and version history retain the declared order. The first skill supplies `source.path` and `digest.value` in `provenance.json` and the output `payload-digest`. The ordered `skills` map records each path and digest, including a renamed singleton. A single same-name skill keeps the original compact form without the map. [Inspect](/inspect/) reads both forms.

Changing the order, adding a skill or removing one requires a new release. A new release removes dropped folders from the current plugin. Older showcase tags keep their original files.
