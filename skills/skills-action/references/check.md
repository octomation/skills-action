# What check says

`check` runs on the working copy before the tag with zero network calls,
reading repository metadata from an explicit local JSON input (`event-file`
or `repository-file`). It prints the preview of the card the hub will hold,
without the fields a release gives (`tag`, `sha`, `published_at`, `slogan`,
`links.release`) and without `schema`, `type`, `profile`, `written_by` and
`neighbors`.

**Usage errors (exit 2):**

- neither `event-file` nor `repository-file` was supplied, or both were
  supplied (`check` never falls back to `GITHUB_EVENT_PATH`);
- the JSON input is missing, invalid JSON, lacks `.repository` (for
  `event-file`, such as a `schedule` event), or misses/malforms required
  repository fields (`id`, `full_name`, `topics`, `is_template`, `archived`,
  `fork`);
- a foreign input was passed (`catalog-repository`, `token`, `dry-run: true`,
  `links`, `link-file`, `mode`, `listing`) or a rejected CLI flag (`--hub`,
  `--catalog`, `--catalog-repository`, `--token`).

**Refusals (exit 1)** — fix before the tag:

- `project.kind`, `project.theme`, `project.family`, `project.status`: error of
  form — two topics of one axis (`<axis>--<value>`), an empty or invalid
  value. A value outside today's list is not a refusal: check prints it as
  `info:` and the hubs show it as is. The line before says how many of the 20
  topics are taken and how many are missing to declare the axes.
- `thumb`: `docs/public/thumb.png` is not a PNG of 2400×1260 or 1200×630 of at
  most 2 MiB (see the block `hub:presentation` in AGENTS.md).
- `skills/<name>/…`: the skill contract — frontmatter, `name`, `metadata.tool`,
  `metadata.version` (and the tag to come), `metadata.tool-version-range`, broken
  links.
- `skills[i].summary`, `skills[i].platforms`: `metadata.summary` is not one line of
  at most 160 characters, `metadata.platforms` names something else.
- `platforms`, `guide`, `surface.*`, `extra-skills`: an input of the workflow.
- identity mismatch: the JSON input's `full_name` or `id` does not match
  `GITHUB_REPOSITORY` (`--repository`) or `GITHUB_REPOSITORY_ID`.

`PUB_SKILLS` admission and `ownership.yml` name ownership are not checked by
`check`; `publish` enforces both fail-closed before writing, and `vet` checks
`ownership.yml` in the showcase.

**Warnings** — the hub shows less until they are fixed: no axis topic
(`no-declaration`), no README heading or paragraph, a paragraph over 400
characters (`too-long`), a repository description that is not one line or has
no leading emoji, a website that is not a plain https URL (`not-a-url`), no
`thumb.png` (`no-file`), no `metadata.summary`.
