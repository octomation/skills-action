# A bundle of the showcase

`state/` lies over the hub state `target` of `tests/fixtures/e2e` (its `base` with `states/target`): `hugs.json` declares the bundle `crew` with three skills, a copy under another name (`telegram` from `indexit:indexit`, a tool of one skill) and two under the names of their sources (`review` from `maintainer:review`, `sync` from `reminders:sync`, tools of several skills); `ownership.yml` holds the line of `crew` for the showcase; `.claude-plugin/marketplace.json` has the entry of `crew` after those of the tools; `plugins/crew/` is the bundle.

`plugins/crew/` and the marketplace are what `hugs bundle` of Hugs v0.2.2 writes, not edited by hand:

    node <hugs>/hub/hugs.mjs bundle --root <showcase> --repository octolab/skills --mode write

on a copy of `base` with `states/target`, `hugs.json` and `ownership.yml` of `state/`, in a git checkout of its own. Build it again the same way after a change of the format of a bundle.

`tests/fixtures/discovery/bundle.listing.json` is what the skills CLI 1.9.0 lists in that showcase, and `bundle-first.listing.json` what it lists when the entry of `crew` stands first in the marketplace; both made as `tests/fixtures/discovery/README.md` says.

`odd/` lies over `state/` in place of its `plugins/crew/`: `reminders:sync` with white space after the value of its `name` and bytes that are no UTF-8, its digest in `provenance.json`, copied as `tasks`; `plugins/crew/` built by `hugs bundle` the same way. vet checks the copy against the source renamed as Hugs renames it, byte for byte.

`forms/` lies over `state/`: the tool `forms` (no card) with a skill per form of the frontmatter that Hugs renames (plain, in double and single quotes, tabs and white space of Unicode around the value, block scalars, CRLF line ends, bytes that are no UTF-8), its provenance, entry and line, and the bundle `kit` that `hugs bundle` of Hugs v0.2.2 built from it, copying each skill as `x-<form>`. vet takes every copy unchanged: it renames as Hugs renames, byte for byte.
