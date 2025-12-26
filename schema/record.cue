// The record of a tool in a skills hub, catalog/<tool>/index.json, and the
// other files of the hub this package writes or reads.
//
//   cue vet -c -d '#Record'       schema/record.cue catalog/<tool>/index.json
//   cue vet -c -d '#RecordStrict' schema/record.cue catalog/<tool>/index.json
//
// #Record accepts both forms a hub holds during the move to this contract:
// the record of schema 2 this package writes and the hand-written record of
// schema 1 (hub-kit). #RecordStrict accepts schema 2 only: the rule once the
// old pins are gone. schema/vet.mjs runs both over a hub checkout, together
// with the rules a schema can't see across files.
//
// The common core (core.md of stage 3, version 1, edition 6) is defined here,
// in this file, and nowhere else: no shared schema is imported (Р10). #URL
// and #Emoji follow the published contract of octomation/changelog-action,
// schema/changelog.cue; #Line and #Slogan follow core.md, sections 1 and 2.1.
package skills

import (
	"encoding/hex"
	"regexp"
	"strings"
	"time"
)

// A record in either form a hub may hold today.
#Record: #RecordV2 | #RecordV1

// A record under the new rule only.
#RecordStrict: #RecordV2

// ---------------------------------------------------------------------------
// Schema 2: the record of this package.

#RecordV2: {
	_core

	// The number of the record schema of the skills channel. Schema 1 is the
	// hand-written record of hub-kit at the same path (Р8).
	schema!: 2
	// Who wrote the record: `publish` in the workflow of the publisher, or
	// `describe` in the hub for a tool that has no record of this contract.
	profile!: "published" | "derived"
	// The package and its version, the same form in both profiles.
	publisher!: =~"^octomation/skills-action@v\\d+\\.\\d+\\.\\d+$"
	project!:   #Project
	// The picture, docs/public/thumb.png at the tag, copied next to the record.
	thumb!: "thumb.png" | null
	// The skills channel does not carry the icon.
	icon?: _|_

	// The channel narrows the tag: a release of a tool is vX.Y.Z, never a
	// pre-release (publish refuses a draft or a pre-release). Every tool of
	// a hub has a published version, the tag of provenance.json, so a record
	// of either profile names one; the state "no version" is not in the
	// channel.
	tag!: =~"^v\\d+\\.\\d+\\.\\d+$"

	// The fields of the channel.

	// The skills of the tool, the main one first; its name is project.name.
	// The others in the order of the input extra-skills, or of provenance.json
	// in a derived record.
	skills!: [#Skill & {name: project.name}, ...#Skill]
	// The versions of the tool the skills support: metadata.tool-version-range
	// of the main SKILL.md, as the hub contract checks it.
	tool_version_range!: #Line
	// The platforms of the tool, input platforms; null when not declared.
	platforms!: [#Platform, ...#Platform] | null
	// How the tool ships its skills besides the hub: declared by the
	// publisher, never verified (data-register, question 18).
	surface!: #Surface | null
	// The page about agents on the site of the project, input guide.
	guide!: #URL | null
	// What the neighbour hubs show of this project, as the publisher passed
	// it at publication (Д4.4): the declared neighbours of the skills
	// catalog with their declared fields only. Absent: no neighbour is known,
	// which is not an error.
	neighbors?: #Neighbors

	if profile == "published" {
		// A published record is about a release: a skills hub serves the
		// files of a release, so a tag without a GitHub release is refused
		// (core.md, section 1).
		tag!:          string
		sha!:          string
		published_at!: string
		links: release!: string
		// The inputs were there to read: their defaults are written.
		surface!: #Surface
	}
	if profile == "derived" {
		// describe in the hub has no inputs of the publisher to read.
		platforms!: null
		surface!:   null
		guide!:     null
	}
}

// ---------------------------------------------------------------------------
// Neighbours (stage 7 delta, Д4). The skills catalog declares which hubs it
// shows and what it takes from each (Д4.1); publish trims the links it gets
// to exactly this, and drops a link without a valid url.

#Neighbors: close({
	brew?:      #NeighborBrew
	install?:   #NeighborInstall
	vanity?:    #NeighborVanity
	changelog?: #NeighborChangelog
})

#NeighborBrew: close({
	url!:         #URL
	install?:     [...#Command]
	service?:     bool
	service_url?: #Line
})

#NeighborInstall: close({
	url!:       #URL
	install?:   [...#Command]
	since?:     #Tag
	platforms?: [...#OsArch]
})

#NeighborVanity: close({
	url!:     #URL
	install?: [...#Command]
})

#NeighborChangelog: close({
	// The release note of this tag.
	url!:    #URL
	slogan?: #Line & strings.MaxRunes(48)
})

// A ready command to get the project (core §6): the first one of a list is
// the main one. The list of ids is open: a consumer skips an id it does not
// know. Known in version 1: brew, curl, go-install, go-get, claude, codex,
// skills, binary.
#Command: close({
	id!:      =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"
	command!: #Line
})

#Tag:    string & =~"^\\S+$"
#OsArch: =~"^[a-z0-9]+/[a-z0-9_]+$"

// The link this channel gives its neighbours (Д4.2): `link` prints it for
// one tool, `link --hub` for every tool of a hub, keyed by repository id and
// with the field repository. The receiver keeps the fields it declared.
#Link: close({_link})

_link: {
	// The card of the tool in the skills catalog (CONTRACT.md, addresses).
	url!: #URL
	// claude, codex, skills, and binary when the tool installs its skills
	// itself (CONTRACT.md, commands).
	install?: [#Command, ...#Command]
	// The names of the skills, the main one first.
	skills!: [#SkillName, ...#SkillName]
}

#LinksFile: [=~"^[1-9][0-9]*$"]: close({
	_link
	repository!: #Repository
})

// ---------------------------------------------------------------------------
// History (stage 7 delta, Д13): one file per version of a tool,
// history/<tool>/<tag>.json at the root of the hub, next to no copy of the
// card or the skills.
//
//   cue vet -c -d '#History' schema/record.cue history/<tool>/<tag>.json

#History: {
	// The number of the schema of the history file of the skills channel.
	schema!: 1
	// Whose release; equal to the record's.
	repository_id!: int & >0
	// The version and its commit; a release of this channel is vX.Y.Z.
	tag!: =~"^v\\d+\\.\\d+\\.\\d+$"
	sha!: =~"^[0-9a-f]{40}$"
	// When GitHub published the release; null for a derived version whose
	// release is not known.
	published_at!: #Time | null
	// When the version appeared in this hub: the date of the hub tag
	// <tool>--vX.Y.Z, or of the publication commit. Absent when not known.
	listed_at?: #Time
	slogan!:    #Slogan | null
	links!: {
		release!: #URL | null
	}
	// The release note of this publication, from the link of changelog;
	// absent when there was none.
	notes?: close({
		url!:    #URL
		slogan?: #Line & strings.MaxRunes(48)
	})
	profile!:   "published" | "derived"
	publisher!: =~"^octomation/skills-action@v\\d+\\.\\d+\\.\\d+$"

	// The fields of the channel: which skills the version has, the main one
	// first, and for which versions of the tool (absent when not known).
	skills!: [#SkillName, ...#SkillName]
	tool_version_range?: #Line

	if published_at == null {
		slogan!: null
		links: release!: null
	}
	if profile == "published" {
		published_at!: #Time
		tool_version_range!: #Line
	}
}

#Skill: {
	name!: #SkillName
	// metadata.summary of its SKILL.md: one line for people.
	summary!: (#Line & strings.MaxRunes(160)) | null
	// metadata.platforms of its SKILL.md.
	platforms!: [#Platform, ...#Platform] | null
}

#Surface: {
	// The binary installs the skills itself (`<binary> skill install`).
	embedded!: bool
	// The command that does it; null when not embedded.
	binary!: #SkillName | null
	// The tool serves MCP tools.
	mcp!: bool

	if embedded {
		binary!: #SkillName
	}
	if !embedded {
		binary!: null
	}
}

#Platform: "macos" | "linux" | "windows"

// The name of a tool or a skill, as the Agent Skills format allows it.
#SkillName: =~"^[a-z0-9]+(-[a-z0-9]+)*$" & strings.MaxRunes(64)

// ---------------------------------------------------------------------------
// The common core, version 1 (core.md, edition 6, sections 1 and 2).

_core: {
	// The GitHub id of the repository, which survives a transfer or a rename.
	repository_id!: int & >0
	// Its current name.
	repository!: #Repository
	// The release tag as git has it.
	tag!: (string & =~"^\\S+$") | null
	// The commit the tag points to, after dereferencing.
	sha!: =~"^[0-9a-f]{40}$" | null
	// When GitHub published the release, in UTC to the second.
	published_at!: #Time | null
	// What is new, from the name of the release.
	slogan!: #Slogan | null
	links!: {
		release!: #URL | null
	}

	// Three states of the release fields (core.md 2.1): a tag with a release,
	// a tag without one, no version. The commit is set exactly when the tag
	// is; the moment, the link and the slogan come with a release only.
	if tag != null {
		sha!: string
	}
	if tag == null {
		sha!:          null
		published_at!: null
	}
	if published_at == null {
		slogan!: null
		links: release!: null
	}
	if published_at != null {
		links: release!: (#ReleaseLink & {of: repository, at: tag}).url
	}
}

#Project: {
	// The name in the hub: the tool, the key of PUB_SKILLS.
	name!: #SkillName
	// The name for people, from the first level-one heading of README.md.
	title!: #Line | null
	// What the project is, from the description of the repository.
	about!: #Line | null
	// The first paragraph of prose of README.md, at most 400 characters.
	description!: (#Line & strings.MaxRunes(400)) | null
	// The leading emoji of the description of the repository.
	emoji!: #Emoji | null
	// The homepage of the repository, when it is a plain https URL.
	url!:    #URL | null
	kind!:   #Kind | null
	theme!:  #Theme | null
	family!: #Family | null
	// Null only when the topics declare the status with an error.
	status!:   #Status | null
	archived!: bool
	fork!:     bool
	// The parent of a fork.
	upstream!: #Repository | null
	// The SPDX id GitHub found; never NOASSERTION.
	license!: (#Line & !="NOASSERTION") | null

	if !fork {
		upstream!: null
	}
}

// The values of the axes are open (stage 7 delta, Д5): a topic
// `<axis>--<value>` declares any value of this form. The values in use today
// (kinds cli, app, action, service, library, research, catalog, template,
// site; themes agents, dev-workflow, knowledge, productivity, go-toolkit,
// platform; families octolab, tact, sparkle, hugs, lifeos; statuses active,
// experimental, legacy) only inform. An archive is the Archived flag, never
// the status.
#AxisValue: =~"^[a-z0-9]+(-[a-z0-9]+)*$"
#Kind:      #AxisValue
#Theme:     #AxisValue
#Family:    #AxisValue
#Status:    #AxisValue & !="archived"

// One emoji: no ASCII, letters, digits, spaces or controls.
#Emoji: string & strings.MinRunes(1) & strings.MaxRunes(8) & !~"[\\x00-\\x7f\\p{L}\\p{N}\\p{Z}\\p{Cc}]"

// The headline of a release, without a closing period; an ellipsis of
// periods stays, a single period is not a slogan.
#Slogan: #Line & strings.MaxRunes(48) & !~"(^|[^.])\\.$"

// The address of a GitHub release (core.md 2.1): in the tag every byte of
// its UTF-8 form but A–Z a–z 0–9 . _ ~ - / is written as %XX, upper case.
// A tag of this channel is vX.Y.Z and stays as it is: the encoding is the
// one of the core, kept for the definition to read the same.
#ReleaseLink: {
	of: #Repository
	at: string
	url: "https://github.com/\(of)/releases/tag/\(strings.Join([for c in strings.Split(at, "") {
		[if c =~ "^[A-Za-z0-9._~/-]$" {c}, regexp.ReplaceAll("(..)", strings.ToUpper(hex.Encode(c)), "%$1")][0]
	}], ""))"
}

// A moment in UTC to the second.
#Time: time.Format(time.RFC3339) & =~"^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"

// A repository, "owner/name".
#Repository: =~"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$"

// An https URL with a host name and plain characters only: no quotes, angle
// brackets, backslashes, spaces, controls or user info.
#URL: =~"^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$"

// One line of text (core.md, section 1): not empty, no white space at the
// edges, no two spaces in a row, no white space but U+0020, no controls.
#Line: string & !="" & !~"^ " & !~" $" & !~"  " & !~"[\\p{Cc}\\x{00A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}]"

// ---------------------------------------------------------------------------
// Schema 1: the hand-written record of hub-kit, read as it is until describe
// in the hub replaces it with a derived record (data-register Р18, case 3).
// It is never written again.

#RecordV1: {
	schema!:     1
	name!:       #SkillName
	repository!: #Repository
	publisher!:  string
	hub!: {
		skill!: string
		...
	}
	...
}

// ---------------------------------------------------------------------------
// Files next to the record. Their formats do not change (Р8).

// plugins/<tool>/provenance.json, schema 1, as v0.1.1–v0.2.1 write it.
#Provenance: {
	schema!:  1
	tool!:    #SkillName
	version!: =~"^\\d+\\.\\d+\\.\\d+$"
	source!: {
		repository!: #Repository
		tag!:        =~"^v\\d+\\.\\d+\\.\\d+$"
		commit!:     =~"^[0-9a-f]{40}$"
		path!:       string
	}
	digest!: {
		algorithm!: "octolab-skill-sha256-v1"
		value!:     #Digest
	}
	// Absent in a record of v0.1 or of a single-skill tool.
	skills?: [#SkillName]: {
		path!:   string
		digest!: #Digest
	}
	publisher!: =~"^octomation/skills-action@v\\d+\\.\\d+\\.\\d+$"
}

#Digest: =~"^sha256:[0-9a-f]{64}$"

// plugins/<tool>/.claude-plugin/plugin.json under the new rule: the action
// writes it whole, describe in the hub brings it back to the rule.
#Plugin: {
	name!:        #SkillName
	version!:     =~"^\\d+\\.\\d+\\.\\d+$"
	description!: string & strings.MinRunes(1)
	author!: {
		name!: string & strings.MinRunes(1)
		url!:  #URL
	}
	homepage?:   #URL
	repository!: =~"^https://github\\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$"
	license?:    #Line
	keywords!:   [...#Line]
}

// .claude-plugin/marketplace.json: the header belongs to the hub; an entry
// belongs to the tool it names (decisions Д1, Д3).
// The header is the catalog's: only the list of entries is checked here.
#Marketplace: {
	plugins!: [...#MarketplacePlugin]
	...
}

#MarketplacePlugin: {
	name!:        #SkillName
	description!: string & strings.MinRunes(1)
	source!:      "./plugins/\(name)"
}

// The value of PUB_SKILLS, the gate of the hub: a name the hub admits and
// the id of the only repository that may publish it (Р24). A tool and each of
// its extra skills are separate names; several names may lead to one id.
#Gate: [#SkillName]: int & >0

// The fields of the skills channel in a row of the hub index (core.md 6).
#IndexChannel: {
	// The names of the skills, the main one first.
	skills!: [...#Line]
	...
}
