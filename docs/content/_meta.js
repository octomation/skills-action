export default {
  '*': { theme: { timestamp: false } },
  index: {
    title: 'Home', type: 'page', display: 'hidden',
    theme: { layout: 'full', sidebar: false, toc: false, breadcrumb: false, pagination: false, copyPage: false },
  },
  documentation: { title: 'Documentation', type: 'page', href: '/publish/' },
  releases: { title: 'Changelog', type: 'page', href: '/changelog/' },
  publish: 'Publish from a tool',
  check: 'Check before the tag',
  'extra-skills': 'Extra skills',
  link: 'Link for the other hubs',
  connect: 'Connect a repository',
  record: 'The record',
  describe: 'Describe a hub, once',
  vet: 'Vet a hub checkout',
  discovery: 'Discovery in the hub',
  inspect: 'Inspect a published plugin',
  migrate: 'Migrating from v0.2',
  versions: 'Versions and pinning',
  releaseHistory: { title: 'Changelog', type: 'separator' },
  // release breadcrumbs link to routes without the trailing slash of the export
  changelog: { title: 'Changelog', display: 'children', theme: { pagination: false, breadcrumb: false } },
}
