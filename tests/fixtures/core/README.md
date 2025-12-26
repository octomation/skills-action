# Reference cases of the record core

A copy of `fixtures/rules/` and `fixtures/snapshots/` of the stage-3 package
of the hub redesign (`shared/stage-3/`, core.md edition 6), without `og.png`,
which the core of the skills channel never reads. These are data of the
specification, not shared code (Р10): the scripts and schemas of the package
are neither copied nor imported.

The tests read them from here, or from the directory in `CORE_FIXTURES`:

    CORE_FIXTURES=<package>/fixtures npm test

Refresh the copy after a new edition of the package:

    rsync -a --delete --exclude og.png <package>/fixtures/{rules,snapshots} tests/fixtures/core/
