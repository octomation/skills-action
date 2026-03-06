// Landing copy for octomation/skills-action ("Linear × Stripe — Dichroic Laser Optics").

export const copy = {
  hero: {
    title: 'Agent skills. Versioned with code.',
    lead: 'Validates co-located SKILL.md contracts on every release, hashes skill directories, and publishes signed plugins to skills.octolab.org.',
  },

  pillars: [
    {
      title: 'Co-located with code',
      text: 'Keep SKILL.md beside your CLI so agent instructions ship with every new flag.',
    },
    {
      title: 'SHA-256 provenance',
      text: 'Hashes each skill directory and freezes published plugin versions permanently.',
    },
    {
      title: 'Zero dependencies',
      text: 'Single Node.js 24 bundle serving Claude Code, Codex, and skills CLI.',
    },
  ],

  sequence: {
    title: 'Checked on PRs. Frozen on tag.',
    lead: 'Runs SKILL.md frontmatter validation offline on pull requests and enforces PUB_SKILLS and ownership.yml on release publication.',
    modes: [
      {
        name: 'Release publish',
        simulated: true,
        command: 'git push origin v1.2.0',
        steps: [
          { gate: 'PUB_SKILLS', note: 'verifies showcase hugs.json type=skills and repository ID admission' },
          { gate: 'SKILL.md', note: 'checks name, metadata.version == 1.2.0, summary <= 160 chars & platforms' },
          { gate: 'provenance', note: 'computes per-directory sha256 digests across main and extra skills' },
          { gate: '#SkillsRecord', note: 'commits plugins/rocket/ + card and tags rocket--v1.2.0' },
        ],
      },
      {
        name: 'PR preflight',
        template: true,
        templateLabel: 'Template · enter your plugin name or replace <tool>',
        command: 'npx --yes github:octomation/skills-action#vX.Y.Z check --path . --tool <tool> --repository-file repo.json',
        steps: [
          { gate: 'frontmatter', note: 'validates name, version, tool-version-range, summary, and platforms' },
          { gate: 'local inputs', note: 'validates event-file or repository-file JSON with zero network calls' },
          { gate: 'card preview', note: 'validates README, topics, thumb.png, and .github/hugs.json before tagging' },
        ],
      },
      {
        name: 'Vet showcase',
        template: true,
        command: 'npx --yes github:octomation/skills-action#vX.Y.Z vet /path/to/skills-hub',
        steps: [
          { gate: 'ownership.yml', note: 'confirms every plugin directory matches its registered repository ID' },
          { gate: 'digests', note: 're-computes every skill folder hash against provenance.json' },
          { gate: 'CUE schema', note: 'validates every card and history file against Hugs contract v1' },
        ],
      },
    ],
  },

  lab: {
    eyebrow: 'Contract validator, bundler & freeze matrix',
    title: 'Validate SKILL.md, bundle extras & test freezes.',
    lead: 'Check SKILL.md fields against skills/rocket/, toggle extra plugin skills with live slot indicators, or inspect six replay states.',
  },

  bridge: {
    contract: '#SkillsRecord',
    eyebrow: 'Showcase contract',
    title: 'Co-located in Git. Served as a marketplace.',
    lead: 'Writes plugins/rocket/.claude-plugin/plugin.json and a CUE-validated #SkillsRecord into octolab/skills.',
    recordPath: 'catalog/rocket/index.json',
    recordJson: `{
  "schema": 1,
  "type": "skills",
  "profile": "published",
  "repository_id": 700000001,
  "repository": "acme/rocket",
  "tag": "v1.2.0",
  "sha": "5b7a9aba9e46ca6d6382553aff33fee77268ddfd",
  "published_at": "2026-11-15T10:30:00Z",
  "slogan": "Launch from anywhere",
  "links": {
    "release": "https://github.com/acme/rocket/releases/tag/v1.2.0"
  },
  "written_by": "octomation/skills-action@vX.Y.Z",
  "project": {
    "name": "rocket",
    "title": "Rocket",
    "about": "Launches local services from the command line.",
    "description": "Rocket starts, watches and stops the services of a project on a laptop, with one command for each.",
    "emoji": "🚀",
    "url": "https://rocket.acme.example/",
    "kind": "cli",
    "theme": "dev-workflow",
    "family": "acme",
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "neighbors": [
    {
      "type": "install",
      "showcase": "octolab/install",
      "name": "rocket",
      "tag": "v1.2.0",
      "since": "v1.0.0",
      "platforms": ["darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64"]
    },
    {
      "type": "brew",
      "showcase": "octolab/homebrew-tap",
      "name": "rocket",
      "tag": "v1.2.0",
      "package": "formula",
      "service": true
    }
  ],
  "thumb": null,
  "skills": [
    {
      "name": "rocket",
      "summary": "Starts and stops the services of a project.",
      "platforms": ["linux", "macos"]
    }
  ],
  "tool_version_range": ">=1.2.0 <1.3.0",
  "platforms": ["linux", "macos"],
  "surface": {
    "embedded": true,
    "binary": "rocket",
    "mcp": false
  },
  "guide": "https://rocket.acme.example/agents/",
  "digest": "sha256:0752d6848d948476e993d94c3571bbe075fece0bd48a02dbceb75f20cd22b3dc"
}`,
    hugsUrl: 'https://hugs.octolab.net/',
    note: 'Check metadata.tool-version-range before applying a skill to an older local binary.',
    channels: [
      {
        type: 'skills',
        accent: '#d47aff',
        demo: true,
        name: 'Paired showcase',
        what: 'Claude Code & Codex plugin marketplace',
        host: 'skills.octolab.org',
        href: 'https://skills.octolab.org/',
        command: 'npx --yes skills add https://skills.octolab.org --skill rocket',
      },
      {
        type: 'changelog',
        accent: '#ff6b4a',
        name: 'Release feed',
        what: 'Announces releases with verified neighbor links',
        host: 'changelog.octolab.org',
        href: 'https://changelog.octolab.org/',
      },
    ],
  },

  agents: {
    eyebrow: 'Self-bootstrapping skill',
    title: 'The skill that wires every skill.',
    lead: 'Publishes its own skills/skills-action/SKILL.md so coding agents wire new repositories while keeping markers at v1.',
    prompt: 'Connect this repository to octolab/skills using octomation/skills-action. Read AGENTS.md and https://skills-action.octolab.org/docs/agents/index.md (including stop_if rules) first, set tool to the plugin name, list all skills primary first, align each skills/<name>/SKILL.md with the package version, wire cd.hub.yml and hub-check by commit SHA, and run check.',
  },

  lineup: {
    eyebrow: 'Hugs Actions family',
    title: 'Five independent channels.',
    lead: 'Connect one channel or all five — each owns its showcase while sharing CUE v1 schemas, SHA pins, and idempotent reruns.',
  },
}
