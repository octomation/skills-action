# What check says

`check` runs on the working copy before the tag. It prints the preview of the
card the hub will hold, without the fields a release gives (`tag`, `sha`,
`published_at`, `slogan`, `links.release`) and without `schema`, `type`,
`profile`, `written_by` and `neighbors`.

**Refusals** — fix before the tag:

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
- `PUB_SKILLS`: the repository's id is not a key of the gate, or the gate is not of
  its form `{"<repository id>": "owner/repo"}` (only with `catalog-repository` and
  `token`).
- `ownership.yml`: `<tool>: held by <label> (repository <id>)`, the plugin name is
  another repository's line in the hub's file: name the tool otherwise, or the hub's
  maintainer moves the line; or the file does not parse (only with
  `catalog-repository`; the public file needs no token). `<tool>: yours` and
  `<tool>: free, claimed by the first publication; a maintainer can reserve it now`
  are notes; `<hub>: ownership.yml is missing; …` and `not checked: ownership.yml
  of <hub> is not readable` are warnings, not passes: say so to the user.
- `hugs.json`: the hub has none, or it is of another type or an older contract
  (only with `catalog-repository` and `token`); its owner adds it.

**Warnings** — the hub shows less until they are fixed: no axis topic
(`no-declaration`), no README heading or paragraph, a paragraph over 400
characters (`too-long`), a repository description that is not one line or has
no leading emoji, a website that is not a plain https URL (`not-a-url`), no
`thumb.png` (`no-file`), no `metadata.summary`.
