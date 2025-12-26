# Reference cases of the record core

A copy of `rules/` and `snapshots/` of the reference data the OctoLab hubs
share (edition 6 of the core), without `og.png`, which the core of the
skills channel never reads. These are data of the specification, not shared
code: the scripts and schemas that produced them are neither copied nor
imported.

The tests read them from here, or from the directory in `CORE_FIXTURES`:

    CORE_FIXTURES=<reference data>/fixtures npm test

Refresh the copy after a new edition of the reference data:

    rsync -a --delete --exclude og.png <reference data>/fixtures/{rules,snapshots} tests/fixtures/core/
