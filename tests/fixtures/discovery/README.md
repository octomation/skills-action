# A saved listing of the skills CLI

`target.listing.json` is what the skills CLI 1.9.0 lists in the hub state `target` of the redesign (`skills/contract/dry-run/target/` = `tests/fixtures/e2e/hub/states/target` with its base), made on 2026-12-05 with the CLI's documented library API, the same discovery as `npx skills add <hub> --list`, on a local copy and without network:

    node --input-type=module -e "
    const m = await import('<skills 1.9.0>/dist/index.mjs')
    const s = await m.resolveSource(process.argv[1])
    console.log(JSON.stringify({ version: m.version, source: s.source, skills: s.skills }, null, 2))
    await s.dispose()" <hub>

The absolute path of the copy in `source` is replaced by `<hub>`. Refresh it the same way after a change of the CLI's pinned version.

`bundle.listing.json` and `bundle-first.listing.json` are listings of the showcase with a bundle, `tests/fixtures/bundles/README.md`, made the same way on 2026-12-15.
