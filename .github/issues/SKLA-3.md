---
code: SKLA-3
id: I_kwDOVOU7GM8AAAABi0jshg
databaseId: 6631779462
number: 4
url: https://github.com/octomation/skills-action/issues/4
title: "cd: the release check reads the attestation before GitHub issues it"
issueType: Bug
labels:
  - "type: bug"
  - "severity: minor"
  - "scope: code"
  - "impact: low"
  - "effort: easy"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: CLOSED
stateReason: COMPLETED
duplicateOf: null
createdAt: 2026-11-26T17:17:08Z
updatedAt: 2026-12-29T06:53:46Z
lastEditedAt: 2026-12-29T06:53:46Z
closedAt: 2026-12-01T12:50:21Z
---

# cd: the release check reads the attestation before GitHub issues it

## Problem

On v0.2.0 and v0.2.1, `gh release verify` ran about a second after publication, before GitHub had issued the attestation. Both releases were already immutable. Verification succeeded a minute later, but each workflow needed a manual rerun.

## Acceptance criteria

- [x] Confirm that GitHub can issue the attestation after publication.
- [x] Require an immutable, published release. Retry verification up to five times at ten-second intervals and fail if the attestation remains unavailable.
- [x] Verify that a delayed attestation can be handled within one successful `cd` run without a manual rerun.

## Verification

[The v0.6.1 release workflow](https://github.com/octomation/skills-action/actions/runs/52465920100) succeeded on its first run. The first check reported a missing attestation at 06:38:25 UTC. The retry verified the release at 06:38:37 UTC. The original v0.3.0 run is no longer available, so its attempt count is unknown.

## Out of scope

- How the release is published, its note and its tag checks.
- The `cd` of tools that use the action: they do not verify its attestation.
