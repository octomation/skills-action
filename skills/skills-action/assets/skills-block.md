<!-- hub:skills v1 -->
### Agent skills

This project's agent skills are published to the skills hub with `octomation/skills-action`: the `skills` job of `.github/workflows/cd.hub.yml` publishes the released tag, the step `Link skills` there tells the other channels of the release what this one publishes, and the `Check skills` step of the CI job `hub-check` checks every pull request. The hub serves the skills as a Claude Code plugin marketplace and shows a card per tool.

- Keep the skill in `skills/<tool>/SKILL.md`, extra skills in `skills/<name>/`; `metadata.version` equals the release tag without `v`, and `metadata.tool-version-range` names the tool versions the skill works with.
- Give every skill `metadata.summary`: one line of at most 160 characters for people, next to the description for agents; and `metadata.platforms` (`macos linux windows`, separated by spaces): the tool's platforms for the main skill, the same or fewer for an extra skill.
- The inputs of the channel (`extra-skills`, `platforms`, `embedded` with `binary`, `mcp`, `guide`) are the same in `Check skills` and the `skills` job, and `extra-skills` in `Link skills` too; change them everywhere. `catalog-repository` names the hub in `Link skills` and the `skills` job; `publish` writes only to a hub whose `hugs.json` is of the type `skills`.
- A release that was published keeps its skills: to change them, release a new version. Running `Hubs` by hand with the tag of the current release writes the card again from the repository; with an older tag it adds that version to the history of the hub.
- When `publish` is refused because the hub does not admit the name, its message carries the command for an owner of the hub's organization (`PUB_SKILLS`). Once it has run, rerun the failed job.
<!-- /hub:skills -->
