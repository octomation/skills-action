---
title: "Extra skills"
description: "Publish more skills than the main one with a tool release, such as a review skill next to the skill that drives the CLI: the input extra-skills, the gate and what the plugin holds."
---

# Extra skills

A tool may publish more skills than its main one, such as a review skill next
to the skill that drives its CLI. Agents see them as `<tool>:<name>`, e.g.
`maintainer:review`. A tool with one skill needs none of this.

## Add a skill

1. Put the skill in `skills/<name>/`, next to the main skill
   `skills/<tool>/`. Its `name` equals the folder, `metadata.tool` is the
   tool, and the rest of the frontmatter follows the rules of the main skill,
   `metadata.version` equal to the release tag included.
2. Ask an owner of the hub's organization to admit the name in `PUB_SKILLS`
   for the tool's repository, as the tool itself is admitted: see
   [The gate](/publish/#the-gate). A name not admitted makes `publish` refuse
   with the command that admits it.
3. Name it in the input `extra-skills` of `link`, `check` and `publish`, in
   the order to show the skills, or run the [skills-action skill](/connect/)
   with `--extra-skills`, which writes it into the three areas:

   ```yaml
   with:
     command: publish
     tool: maintainer
     extra-skills: review
   ```

4. Run [`check`](/check/), then release the tool. Its `cd.hub.yml`
   publishes every skill of the release.

`extra-skills` takes names separated by spaces or new lines. A name repeated,
a name that is not a skill name, or the name of the tool itself is refused.
Skill names are unique across the hub, since the skills CLI installs skills by
name: the gate gives one name to one repository, so a name that another tool
already publishes is never admitted for yours.

A publication reads every skill it names at the release tag and fails if one
is missing there. Add a name to `extra-skills` in the commit that adds its
folder.

## What the plugin holds

```text
plugins/maintainer/
  .claude-plugin/plugin.json
  provenance.json
  skills/maintainer/    the main skill
  skills/review/        every extra skill the release published
```

`provenance.json` keeps `version`, `source` and `digest` of the main skill,
and adds `skills`: a map from each published skill, the main one first and
then in the order of `extra-skills`, to its `path` in the tool's repository
and its digest, computed with `digest.algorithm` over that folder alone. As
maintainer v0.6.0 published it:

```json
"skills": {
  "maintainer": {
    "path": "skills/maintainer",
    "digest": "sha256:0055838379705c04e9e1566d3128be3ced02d287d1e00d928f5a212b2de4a41c"
  },
  "review": {
    "path": "skills/review",
    "digest": "sha256:efc2733d89602ca9b076b4a57578f87989942660652d4a288f28e6d7285654cc"
  }
}
```

A tool with one skill has no `skills` key. The record lists every skill in
`skills`, the main one first, each with its own `summary` and `platforms`
from its `SKILL.md`. The output `skills-digests` of `publish` lists every
published skill; `payload-digest` stays the digest of the main skill.

A skill dropped from `extra-skills` in a later release leaves the hub with
that release: `publish` removes every folder of `plugins/<tool>/` it does not
write.
