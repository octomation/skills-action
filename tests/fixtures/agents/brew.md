<!-- hub:brew v1 -->
### Homebrew tap

The release workflow publishes this project's Formula or Cask to the Homebrew tap with `octomation/brew-action` (`command: publish`), in a job of its own after the release, on stable tags only. The tap serves it as `brew install <owner>/tap/<name>`.

- GoReleaser writes the package file: `brews` (or `homebrew_casks`) with `skip_upload: true`. The release job uploads `dist/homebrew` as an artifact; the brew job downloads it and passes the file as the `formula` (or `cask`) input. A Cask written by hand goes the same way. Every `url` downloads an asset of the tag's GitHub release, and its `sha256` is that asset's checksum.
- A service: the Formula's `service do` block, with its address `http://<name>.localhost:<port>/` in `caveats`. Set `service-open` only when the address alone shows nothing (such as `<binary> service open`).
- The axes must agree with the package: `kind-service` for a Formula with a `service do` block, `kind-app` for a Cask with an `app`. `check` refuses a mismatch.
- When `publish` is refused because the tap does not admit the name, its message carries the command for an owner of the tap's organization (`PUB_BREW`). Once it has run, rerun the failed job.
<!-- /hub:brew -->
