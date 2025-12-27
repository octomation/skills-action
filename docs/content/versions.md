---
title: "Versions and pinning"
description: "Pin skills-action to the commit of a release tag, let Dependabot propose the next one, and read what each kind of version bump means for your workflow."
---

# Versions and pinning

Every version is an immutable GitHub release `vX.Y.Z`. While the release
exists, its tag can't be moved or deleted, the tag name can never be reused,
and GitHub attests the release:

```bash
gh release verify v0.3.4 -R octomation/skills-action
```

Pin the action to the commit of a release, with its tag in a comment, and let
Dependabot propose the next one; it moves the commit and the comment together:

```yaml
uses: octomation/skills-action@v0.3.4
```

The commit of a tag is `gh api repos/octomation/skills-action/commits/v0.3.4
--jq .sha`. The other pages name the action by its version, `@v0.3.4`,
for short; a workflow pins the commit.

There is no floating major tag such as `v0`: nothing would pin it.

## What a version bump means

The version describes the contract for the workflows that call the action:
its inputs, its outputs and what it accepts. The series started at `v0.1.0`:
the contract is not stable until it has been proven in practice.

| Change | Before 1.0 | After 1.0 | Examples |
| :-- | :-- | :-- | :-- |
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor | major | an input renamed, removed or made required, a new token permission, a stricter skill contract |

## What stays readable

A change of the hub layout or of `provenance.json` keeps reading what is
already published: published releases are frozen. [`inspect`](/inspect/) is
how workflows read a publication, so its outputs are part of the contract,
and a change of the publication changes `inspect` with it. The record
`catalog/<tool>/index.json` carries its `schema`, 1, the number of the card
of every hub. The card of schema 2 that v0.3.0 to v0.3.3 wrote is refused
by [`vet`](/vet/) and never rewritten by [`describe`](/describe/);
[`rewrite`](/vet/#rewrite) brings it to schema 1 in place.

## Upgrade the hub first

A newer `vet` may refuse what an older one accepted, and a newer publisher
may write what an older `vet` refuses. Move the hub's CI to the new version
before the tools publish with it, as [the move to v0.3.0](/migrate/#the-hub)
does, and run [`describe`](/describe/) from a clone of that same version. The
hub's workflows pin exactly one version of the action.

v0.3.4 is such a move within v0.3: the series breaks its contract in a
patch until it settles. Its `vet` refuses the cards of schema 2 that v0.3.0
to v0.3.3 wrote, so the hub runs [`rewrite`](/vet/#rewrite) and moves its
CI to v0.3.4 in one change, before any tool publishes with v0.3.4; a tool
moves its pin with `catalog-repository` in its `check` step.

The pins in the workflows that the [skills-action skill](/connect/) writes
follow one rule: a third-party action is pinned to a commit with its tag in a
comment, `@<sha> # vX.Y.Z`, this action too. The skill knows its own version
only and resolves it to the commit of the tag when it runs; a pin of that
version already in the workflows is kept. Without network, it pins the tag
`@vX.Y.Z # pin: sha after release`, the mark on the same line, and says so;
running it again with network pins the commit.
