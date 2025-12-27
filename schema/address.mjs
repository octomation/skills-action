// The rule of addresses and commands of a skills hub, the one code path of
// every link the action writes or checks: the link of a card, the link that
// link prints for the neighbours, the commands of a file of the history, and
// the check of a hub checkout (vet) and of the working copy (check). It lives
// next to vet.mjs, which runs from a copy of this folder, and imports
// nothing.
//
//   url      <site>/tools/<tool>/                       the card of the tool
//   install  claude  claude plugin marketplace add <hub> && claude plugin install <tool>@<marketplace>
//            codex   codex plugin marketplace add <hub> && codex plugin add <tool>@<marketplace>
//            skills  npx skills add <hub> --skill <tool> [--skill <extra>]...
//            binary  <binary> skill install --agent claude-code   when the tool embeds its skills
//
// A file of the history pins its version by the hub tag <tool>--vX.Y.Z:
//
//            claude  claude plugin marketplace add <hub>#<tool>--vX.Y.Z && claude plugin install <tool>@<marketplace>
//            codex   codex plugin marketplace add <hub> --ref <tool>--vX.Y.Z && codex plugin add <tool>@<marketplace>
//            skills  npx skills add <hub>#<tool>--vX.Y.Z --skill <tool> [--skill <extra>]...
//
// and has no binary command: the binary installs the skills of its own
// version, whatever version of the hub one names.
//
// Each command is whole: it adds the marketplace, which does nothing when
// it is already added from the same source, then installs. No name enters a
// command before it is checked: a bad one throws.

// AddressError is a refusal of the rule: a value that is no name, a hub
// without a site. The commands report it as any refusal of theirs.
export class AddressError extends Error {}

// HUBS is the public rule of the addresses of the skills hubs: the site of
// the catalog built from a hub, and the name of its plugin marketplace, the
// one in .claude-plugin/marketplace.json of the hub, repeated here so that
// link reads no hub. A hub not listed here has no known site: link gives no
// link for it, and check, publish, describe and rewrite refuse it, since a
// card carries its link.
export const HUBS = {
  'octolab/skills': { site: 'https://skills.octolab.org', marketplace: 'octolab' },
}

// The name of a tool, a skill, a marketplace or a binary command.
export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const STABLE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

export const isName = (s) => typeof s === 'string' && NAME.test(s) && s.length <= 64

// checkName returns a name, or throws: no other value enters a command.
export function checkName(name, what = 'name') {
  if (!isName(name)) throw new AddressError(`${what} ${JSON.stringify(name ?? null)} is not a name: kebab-case, at most 64 characters`)
  return name
}

const checkTag = (tag) => {
  if (typeof tag !== 'string' || !STABLE.test(tag)) throw new AddressError(`tag ${JSON.stringify(tag ?? null)} is not a release vX.Y.Z`)
  return tag
}

const checkSkills = (tool, skills) => {
  if (!Array.isArray(skills) || !skills.length || skills[0] !== tool) throw new AddressError(`skills of ${tool}: the list starts with the tool's own skill`)
  for (const s of skills) checkName(s, 'skill')
  if (new Set(skills).size !== skills.length) throw new AddressError(`skills of ${tool}: a skill twice`)
  return skills
}

// hubRule is { hub, site, marketplace } of a hub repository, owner/name in
// any case, or null when the hub has no rule.
export function hubRule(hub) {
  if (typeof hub !== 'string' || !REPOSITORY.test(hub)) return null
  const key = hub.toLowerCase()
  return HUBS[key] ? { hub: key, ...HUBS[key] } : null
}

// requireRule is the rule of a hub, or a refusal that names the hubs with
// one: a card carries its link, so a hub without a site has no card.
export function requireRule(hub, what = 'catalog-repository') {
  const rule = hubRule(hub)
  if (!rule) throw new AddressError(`${what} ${hub || '(none)'}: no site of a skills catalog this action knows, and the card carries its link to it; the hubs with a site: ${Object.keys(HUBS).join(', ')}`)
  return rule
}

// cardURL is the card of a tool in the catalog of a hub.
export const cardURL = (rule, tool) => `${rule.site}/tools/${checkName(tool, 'tool')}/`

// hubTag is the tag of the hub on the commit that published a version.
export const hubTag = (tool, tag) => `${checkName(tool, 'tool')}--${checkTag(tag)}`

const skillArgs = (tool, skills) => checkSkills(tool, skills).map((s) => `--skill ${s}`).join(' ')

// installOf is the commands that install the current version of a tool, the
// ways in their order: claude, codex, skills, and binary when the tool
// embeds its skills (surface of the card; null or not embedded: none).
// The lines of claude and codex add the marketplace, then install: a second
// run is idempotent from Claude Code 2.1.68 (2.0.77 refuses a marketplace
// already added) and on the Codex CLI the hub's CI pins; on an older Claude
// Code one runs the part after &&. The && needs PowerShell 7+, cmd, bash or
// zsh.
export function installOf(rule, tool, skills, surface = null) {
  checkName(tool, 'tool')
  const at = `${tool}@${checkName(rule.marketplace, 'marketplace')}`
  const list = [
    { id: 'claude', command: `claude plugin marketplace add ${rule.hub} && claude plugin install ${at}` },
    { id: 'codex', command: `codex plugin marketplace add ${rule.hub} && codex plugin add ${at}` },
    { id: 'skills', command: `npx skills add ${rule.hub} ${skillArgs(tool, skills)}` },
  ]
  if (surface?.embedded === true) list.push({ id: 'binary', command: `${checkName(surface.binary, 'binary')} skill install --agent claude-code` })
  return list
}

// versionInstallOf is the commands that install exactly one version, by the
// hub tag of that version: claude, codex and skills; the binary pins no
// version of the hub. The tag pins the whole marketplace: until it is
// removed, other versions and the card's commands are refused.
export function versionInstallOf(rule, tool, tag, skills) {
  const ref = hubTag(tool, tag)
  const at = `${tool}@${checkName(rule.marketplace, 'marketplace')}`
  return [
    { id: 'claude', command: `claude plugin marketplace add ${rule.hub}#${ref} && claude plugin install ${at}` },
    { id: 'codex', command: `codex plugin marketplace add ${rule.hub} --ref ${ref} && codex plugin add ${at}` },
    { id: 'skills', command: `npx skills add ${rule.hub}#${ref} ${skillArgs(tool, skills)}` },
  ]
}

// linkOf is the link of a card: { url, install }, the shape every hub
// shares. It is what a card carries and what link prints for the
// neighbours before the names of the skills.
export const linkOf = (rule, tool, skills, surface = null) => ({ url: cardURL(rule, tool), install: installOf(rule, tool, skills, surface) })

// ruleOfURL reads the hub back from the url of a card's link: the rule whose
// site the url is on, or null.
export function ruleOfURL(url, tool) {
  if (typeof url !== 'string' || !isName(tool)) return null
  for (const hub of Object.keys(HUBS)) {
    const rule = hubRule(hub)
    if (url === cardURL(rule, tool)) return rule
  }
  return null
}
