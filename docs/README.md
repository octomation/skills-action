# skills-action documentation

An English site for skills-action v0.3.4 at <https://skills-action.octolab.org/>:
a landing page with a run of each command, the guides of the action and the
changelog. Nextra 4 on Next.js, the stack shared with octopot/indexit,
octomation/maintainer, octopot/sushi and octomation/pulse. The site has its own
npm dependencies; the action itself still has none.

The release notes in `content/changelog/` and the picture `public/thumb.png`
are also read by the release workflow and by changelog-action: keep their
paths.

## Run locally

Use Node 24 (the CI version). From `docs/`:

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js, normally <http://localhost:3000>.

## Build

For GitHub Pages:

```sh
TARGET=static SITE_URL=https://skills-action.octolab.org/ npm run build
```

Static output is written to `docs/dist/`. `SITE_URL` is required; add
`BASE_PATH=/skills-action` only when hosting under a path, as on the default
`octomation.github.io/skills-action/`. The [Pages workflow](../.github/workflows/cd.docs.yml)
supplies both: from the Pages configuration on main, from
[`.github/settings.json`](../.github/settings.json) for pull requests.

## Edit the content

| Location | Purpose |
| --- | --- |
| `content/index.mdx` | The landing page |
| `components/run.jsx` | The hero: one run of `publish`, `check` and `publish` again, as a workflow log on the data of the dry runs of v0.3.0 |
| `components/journey.jsx` | The way of a skill, from the tool's repository to the agent, in four stations |
| `components/reveal.jsx` | Fades a block in when it scrolls into view; without scripts the page is whole |
| `content/publish.md` | Publish from a tool: the workflow, inputs, outputs, the gate and re-runs |
| `content/check.md` | Check a working copy before the tag: the preview of the card and its refusals |
| `content/extra-skills.md` | Extra skills and the order to roll them out |
| `content/record.md` | The card of a tool in the showcase by the contract of Hugs: its fields and where each comes from |
| `content/describe.md` | Describe a showcase, once: the local fill of derived cards and files of versions, and the cases of a record |
| `content/link.md` | Link for the other channels: the command `link`, its `#SkillsRef` and `link --hub` |
| `content/vet.md` | Vet a showcase checkout: the contract, the inventory, the history and the tags |
| `content/discovery.md` | Discovery in the hub: a saved listing of the skills CLI against the published skills |
| `content/connect.md` | Connect a repository with the skill skills-action, and its fallback install |
| `content/migrate.md` | Migrate to v0.3.4 and from v0.2: what the tool, the showcase and the owner change |
| `content/inspect.md` | Inspect a published plugin |
| `content/versions.md` | Versions and pinning: the contract and what each bump means |
| `content/changelog/index.mdx` | Release overview |
| `content/changelog/vX.Y.Z.md` | Release notes, also the GitHub release bodies |
| `content/**/_meta.js` | Navigation order and labels |
| `navigation.mjs` | Release groups in the sidebar; keeps published release URLs unchanged |
| `app/globals.css` | Shared layouts, kept byte-identical to octopot/indexit |
| `app/brand.css` | The tokens of skills-action: library paper, navy ink, the blue of the mark, gold for what passed |
| `app/landing.css` | The landing page: the navy terminal, the run, the journey and the feature rows |
| `app/layout.jsx` | Site identity and Nextra theme |
| `app/[[...mdxPath]]/page.jsx` | Page-specific titles and social metadata |
| `public/icon.svg` | The favicon: 📚 from Noto Emoji, Apache-2.0 |
| `public/thumb.png` | The picture of the project, 2400×1260: the social preview of the home page and the picture of every announcement (see [below](#the-picture)) |
| `scripts/thumb.html`, `scripts/thumb.mjs` | The source of `thumb.png` and its renderer |

The public origin in metadata comes from `SITE_URL` (see `site.mjs`); the Pages
workflow sets it from the Pages configuration. Internal links use
Next.js/Nextra and keep the configured base path.

The guides stay at the top level, such as `/publish/` and `/inspect/`.
Published release notes and the README link to these URLs, so keep them.

## Release notes

Changelog is a section of the sidebar, with All releases first.
`navigation.mjs` groups release pages into expandable `v0.1.x`, `v0.2.x` and
later branches, newest first. For each release:

1. Write `content/changelog/vX.Y.Z.md` as [AGENTS.md](../AGENTS.md#releasing)
   describes. Its heading is `# vX.Y.Z — Slogan.`, with a slogan of at most
   48 characters; front matter is optional, and its `description`, one line
   of at most 400 characters, is the description of the announcement. `cd`
   checks the note with changelog-action (`command: check`), refuses a note
   the announcement would refuse, and takes the title from the heading and
   the body from what follows it.
2. Add its label to `content/changelog/_meta.js`, newest first, and an entry
   to `content/changelog/index.mdx`, moving `LATEST` to it.
3. Move every mention of the previous version outside the release notes to
   the new one: the landing page and its description, the guides (`uses:`,
   `npx …#vX.Y.Z`, `gh release verify`), the run of `components/run.jsx`,
   `scripts/thumb.html` and this README. List them with
   `grep -rn 'v0\.2\.1' --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.next . | grep -v '^./content/changelog/v'`
   from `docs/`, with the previous version in the pattern; links to the
   previous release note in `content/changelog/` stay.
4. Render `public/thumb.png` again from the updated `scripts/thumb.html`
   (below).

## The picture

`public/thumb.png`, 2400×1260, is the social preview of the home page; other
pages share a link without an image (`app/[[...mdxPath]]/page.jsx`). The same
file is the picture of every announcement of skills-action on the changelog
site: changelog-action reads it at the tag, so it must stay a PNG of
2400×1260 (or 1200×630) of at most 2 MiB, and the version label of its
source must be the tag of the newest release note. `cd` checks the picture
with changelog-action, and `npm test` the label
(`.github/scripts/release.test.mjs`), though not that the picture was
rendered again.

It is rendered from `scripts/thumb.html` at 1200×630 CSS pixels and a device
scale of 2: the 📚 wordmark, the slogan "Ship the skill with the tool.", the
line "Check. Publish. Link. One signed commit.", the version label at the
bottom left and, on the right, the Publish run of the landing page held
still and shortened. When that run changes, change the picture with it.

To render it, point `PLAYWRIGHT_CORE` at an installed `playwright-core`, update
the version in `scripts/thumb.html` and run:

```sh
PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core/index.mjs PLAYWRIGHT_CHANNEL=chrome node scripts/thumb.mjs
```

`PLAYWRIGHT_CHANNEL=chrome` uses the installed Google Chrome; leave it out for
a Chromium of playwright's own. The script prints the box of the version
label in CSS pixels, (66, 568, 65, 18) for `v0.3.4`: a longer version must
stay inside the picture and clear of the run. Check `width`, `height` and
`alt` in `app/[[...mdxPath]]/page.jsx` when the image or its text changes.

## Change the domain

The site is served from the custom domain `skills-action.octolab.org`, with
HTTPS enforced; `octomation.github.io/skills-action/` redirects to it, keeping
the path. The build bakes the domain into asset paths and metadata, and
changing it in Settings → Pages triggers no rebuild. To change it:

1. Update `pages.cname` in [`.github/settings.json`](../.github/settings.json)
   (remove it for the default domain) and push.
2. Change Settings → Pages → Custom domain to match, and turn Enforce HTTPS on
   again once the certificate is issued.
3. Rebuild: `gh workflow run cd.docs.yml -f reason="domain change"`.

The docs build stops while the two disagree, the deployment is smoke-tested,
and the daily [doctor](../.github/workflows/doctor.yml) reports a domain,
HTTPS enforcement or source that differs from the settings, or a stale site.

## Keep it accurate

The action is the source of truth: check every input, output and refusal
against `action.yml`, `scripts/` and the tests, and every card against the
package of the contract in `schema/hugs/`. The README of the repository stays the short form of these
pages; change both together.

`package.json` pins Zod to `4.1.12` under `nextra-theme-docs` to avoid [a
validation regression](https://github.com/shuding/nextra/issues/5036), and
overrides the xmldom of `speech-rule-engine@4.1.4`, as the sibling sites do;
see the [maintainer docs](https://github.com/octomation/maintainer/blob/main/docs/README.md#keep-the-release-accurate)
for when to drop them. Search is disabled: static search indexing is not
configured.
