---
title: "Versions and pinning"
description: "Pin skills-action to the commit of a release tag, let Dependabot propose the next one, and read what each kind of version bump means for your workflow."
---

# Versions and pinning

Every version is an immutable GitHub release `vX.Y.Z`. While the release
exists, its tag can't be moved or deleted, the tag name can never be reused,
and GitHub attests the release:

```bash
gh release verify v0.7.0 -R octomation/skills-action
```

Pin the action to the commit of a release, with its tag in a comment, and let
Dependabot propose the next one; it moves the commit and the comment together:

```yaml
uses: octomation/skills-action@v0.7.0
```

The commit of a tag is `gh api repos/octomation/skills-action/commits/v0.7.0
--jq .sha`. The other pages name the action by its version, `@v0.7.0`,
for short; a workflow pins the commit.

There is no floating major tag such as `v0`: nothing would pin it.

## What a version bump means

One explicit exception is v0.6.1, a breaking patch. [Migrate the skill list](/migrate/) before updating the pin.

The version describes the contract for the workflows that call the action:
its inputs, its outputs and what it accepts. The series started at `v0.1.0`:
the contract is not stable until it has been proven in practice.

| Change | Before 1.0 | After 1.0 | Examples |
| :-- | :-- | :-- | :-- |
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor | major | an input renamed, removed or made required, a new token permission, a stricter skill contract |

## What stays readable

A change of the showcase layout or of `provenance.json` keeps reading what
is already published: published releases are frozen. [`inspect`](/inspect/)
is how workflows read a publication, so its outputs are part of the
contract, and a change of the publication changes `inspect` with it.

The card `catalog/<tool>/index.json` and the file of a version are another
matter: they follow the contract of Hugs, whose number is their `schema`, 1
since v0.3.4, and the package of that contract is copied into the action
whole. A record of the contract before, which v0.3.3 and earlier wrote, is
refused by [`vet`](/vet/) and skipped by [`describe`](/describe/); a
publication again with this version writes its card. Nothing rewrites the
old records in place.

## Upgrade the showcase first

A newer `vet` may refuse what an older one accepted, and a newer publisher
may write what an older `vet` refuses. Move the showcase's CI to the new
version before the tools publish with it, and run [`describe`](/describe/)
from a clone of that same version. The showcase's workflows pin exactly one
version of the action.

v0.3.4 is such a move within v0.3, which broke its contract in patches
while it settled. It writes contract 1 of Hugs: `publish` refuses a
showcase without `hugs.json` that accepts it, `vet` refuses every record of
v0.3.3 and earlier, and every tool publishes again with v0.3.4, each version of its history by its tag. See
[Migrating](/migrate/#v033-to-v034). v0.4.0 is another, and opens a new
minor because it breaks: the gate `PUB_SKILLS` takes repository ids instead
of names, and the owner switches the variable with the pins. See [Migrating](/migrate/#v034-to-v040).

The pins in the workflows that the [skills-action skill](/connect/) writes
follow one rule: a third-party action is pinned to a commit with its tag in a
comment, `@<sha> # vX.Y.Z`, this action too. The skill knows its own version
only and resolves it to the commit of the tag when it runs; a pin of that
version already in the workflows is kept. Without network, it pins the tag
`@vX.Y.Z # pin: sha after release`, the mark on the same line, and says so;
running it again with network pins the commit.
