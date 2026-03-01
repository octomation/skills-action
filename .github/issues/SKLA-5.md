---
code: SKLA-5
id: I_kwDOVOU7GM8AAAABk-Pfrw
databaseId: 6776151983
number: 7
url: https://github.com/octomation/skills-action/issues/7
title: "release: announce each release with changelog-action"
issueType: Feature
labels:
  - "type: feature"
  - "scope: docs"
  - "scope: inventory"
  - "impact: medium"
  - "effort: medium"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: CLOSED
stateReason: COMPLETED
duplicateOf: null
createdAt: 2026-12-03T18:59:14Z
updatedAt: 2026-12-06T17:17:47Z
lastEditedAt: 2026-12-06T17:17:33Z
closedAt: 2026-12-06T17:17:47Z
---

# release: announce each release with changelog-action

## Motivation

A release of skills-action is announced on the changelog site by hand: the release instructions in AGENTS.md used to have a step for it, and that step is already removed in the working tree (uncommitted since 2026-12-02). [octomation/changelog-action](https://github.com/octomation/changelog-action) v0.1.0 now does it from the release workflow: after a stable release, a job writes one record of the release, `changelog/<date>-skills-action-<tag>/index.json` with the project's picture, into the changelog repository, checked against the record schema. Nobody writes the announcement by hand, and a failed announcement is rerun alone.

Already in place: the changelog repository admits `skills-action` by its repository id in `PUB_CHANGELOG`, and the organization secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` mint its token. The repository description is the card: an emoji and what the action does, without the name of the hub.

## PoC

```yaml
  changelog:
    name: Announcing the release
    needs: [ release ]
    runs-on: ubuntu-24.04
    permissions:
      contents: read

    steps:
      - name: Mint the changelog token
        id: changelog
        uses: actions/create-github-app-token@v3.4.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: octopot
          repositories: kamil.samigullin.info
      - name: Announce the release
        uses: octomation/changelog-action@v0.1.0
        with:
          token: ${{ steps.changelog.outputs.token }}
          catalog-repository: octopot/kamil.samigullin.info
          source-tag: ${{ inputs.tag || github.ref_name }}
          notes-url: https://skills-action.octolab.org/changelog/{tag}/
```

The job follows [the quick start](https://changelog-action.octolab.org/quick-start/) and the `changelog` job of changelog-action's own `cd.yml`: it runs after the release, and a dispatch of `cd` with a tag announces that tag later. The kind is `action` by the repository name.

## Acceptance criteria

- [x] The picture of the project is `docs/public/thumb.png`, a PNG of 2400×1260 rendered from the source of today's `og.png` (1733×908, a size the action refuses), and it is the site's `og:image` too; `og.png` and its renderer are renamed or replaced, with the label rule of `docs/README.md` carried over.
- [x] `cd.yml` has the `changelog` job after the release, and `cd` checks the note and the picture of a tag the way the action reads them before it publishes the release, so an announcement that would be refused never gets a release.
- [x] The release note keeps its form `# vX.Y.Z — Slogan.` with a slogan of at most 48 characters. A `description` in front matter, if added, is one line of at most 400 characters; `cd` reads the title from the heading rather than from the first line of the file.
- [x] AGENTS.md says that the `changelog` job announces the release and how to rerun it; the uncommitted removal of the manual step is committed with it.
- [x] The next release of skills-action appears on the changelog site with its picture, slogan and a link to its note on https://skills-action.octolab.org/.

## Out of scope

- Announcing past releases: they are already on the changelog site.
- Taking the hub from the caller instead of a default `catalog-repository`: a separate change of the action's inputs.

<!-- 2026-12-06T17:17Z https://github.com/octomation/skills-action/issues/7#issuecomment-7461476781
Done. v0.3.0 is announced on the changelog site: the changelog job of https://github.com/octomation/skills-action/actions/runs/47677420154 gave `decision: publish`. Before the release, `cd` checks the note and the picture with changelog-action `command: check` at the pin of the announcement (166b2c0, 505337b).
-->
