import { member } from './kit/family.mjs'

export const site = {
  ...member('skills-action'),
  description: 'A Node.js 24 GitHub Action with zero dependencies that checks SKILL.md files before a tag and publishes signed agent skill plugins with provenance digests to skills.octolab.org.',
  github: 'https://github.com/octomation/skills-action',
  indexDoc: 'publish',
  legacyDocs: ['check', 'extra-skills', 'link', 'connect', 'record', 'describe', 'vet', 'discovery', 'inspect', 'migrate', 'versions'],
  wire: {
    uses: `uses: octomation/skills-action@<sha> # vX.Y.Z\nwith:\n  command: publish\n  tag: \${{ needs.tag.outputs.tag }}\n  links: \${{ needs.links.outputs.links }}\n  catalog-repository: octolab/skills\n  token: \${{ steps.hub-token.outputs.token }}\n  tool: '<tool>'`,
    usesNote: 'Pin <sha> to the release commit SHA and set tool to your plugin name. For a different primary or several skills, add skills with every folder name in order.',
    commandTemplate: true,
    param: { placeholder: '<tool>', label: 'Plugin name' },
    command: 'npx --yes github:octomation/skills-action#vX.Y.Z check --path . --tool <tool> --repository-file repo.json',
    note: 'Enter your plugin name above (or replace <tool>) before running preflight check. Admitting a new repository into PUB_SKILLS requires a showcase organization owner.',
  },
}
