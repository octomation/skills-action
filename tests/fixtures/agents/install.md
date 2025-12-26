<!-- hub:install v1 -->
### Install script

The release workflow publishes this project's `install.sh` to the install hub with `octomation/install-action` (`command: publish`). The hub serves it as `curl -sSfL <hub>/<name> | sh`.

- Keep `.goreleaser.yml` at `version: 2`, with one archive layout from release to release.
- The release job hands GoReleaser's `dist` directory (`config.yaml`, `metadata.json`, `artifacts.json`) to the action as the `dist` input; without it the configuration needs `release.include_meta: true`.
- Set inputs only when needed: `since` (the oldest release the script installs), `version-command` (one of the binaries and plain arguments that print the version, such as `<binary> version`), `notice` (one line the hub shows by the command).
- When `publish` is refused because the hub does not admit the name, its message carries the command for an owner of the hub's organization (`PUB_INSTALL`). Once it has run, rerun the failed job.
<!-- /hub:install -->
