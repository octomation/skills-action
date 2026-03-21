// The inventory of a skills showcase: the files of the plugins and of the
// marketplace this action writes next to the records, and the value of the
// gate publish reads. The card catalog/<tool>/index.json and the file of a version
// history/<tool>/<tag>.json are not here: they are records of the contract
// of Hugs, checked with its package, a copy of which lies in schema/hugs/:
//
//   cue vet -c -d '#SkillsRecord'  schema/hugs/*.cue catalog/<tool>/index.json
//   cue vet -c -d '#SkillsVersion' schema/hugs/*.cue history/<tool>/<tag>.json
//   cue vet -c -d '#Provenance'    schema/inventory.cue plugins/<tool>/provenance.json
//   cue vet -c -d '#Bundle'        schema/inventory.cue plugins/<bundle>/bundle.json
//
// schema/vet.mjs runs both over a showcase checkout, together with the
// rules a schema can't see across files.
package skills

import "strings"

// plugins/<tool>/provenance.json, schema 1, as v0.1.1 and later write it.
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
	// Absent in a record of v0.1 or of a single same-name skill.
	skills?: [#SkillName]: {
		path!:   string
		digest!: #Digest
	}
	publisher!: =~"^octomation/skills-action@v\\d+\\.\\d+\\.\\d+$"
}

#Digest: =~"^sha256:[0-9a-f]{64}$"

// plugins/<bundle>/bundle.json, schema 1, as hugs bundle writes it: a
// bundle that hugs.json of the showcase declares, built by Hugs from the
// skills its tools published. Every skill of the bundle, by its name in
// the bundle: the skill it copies, <plugin>:<skill>, the digest of that
// source when it was copied (the one its provenance.json recorded) and the
// digest of the copy. A bundle has no provenance.json.
#Bundle: {
	schema!:  1
	bundle!:  #SkillName
	builder!: =~"^octolab/hugs@v\\d+\\.\\d+\\.\\d+$"
	skills!: [#SkillName]: {
		from!:   =~"^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$"
		source!: #Digest
		copy!:   #Digest
	}
}

// Both .antigravity-plugin/plugin.json and .claude-plugin/plugin.json under a bundle:
// the name and the description of the bundle, and the owner of the
// marketplace as its author when the marketplace has one. No version: a
// client follows the commit of the marketplace. Nothing else, so that it
// names no other folder of skills.
#BundlePlugin: {
	name!:        #SkillName
	description!: string & strings.MinRunes(1)
	author?: {
		name!: string & strings.MinRunes(1)
		...
	}
}

// Both manifests under a tool, written from one release record.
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

// .claude-plugin/marketplace.json: the header belongs to the showcase; an
// entry belongs to the tool it names. Only the list of entries is checked
// here.
#Marketplace: {
	plugins!: [...#MarketplacePlugin]
	...
}

#MarketplacePlugin: {
	name!:        #SkillName
	description!: string & strings.MinRunes(1)
	source!:      "./plugins/\(name)"
}

// The value of PUB_SKILLS, the gate: the decimal id of a repository the
// showcase admits to publish, and its owner/repo for people reading it. The
// id decides; the value decides nothing (a repository is renamed or moved,
// its id stays). One key admits a repository whatever it publishes: the
// gate holds no names. Only publish reads it; that a plugin name belongs to
// one repository is a rule of the showcase, on its cards (schema/vet.mjs).
#Gate: [=~"^[1-9][0-9]*$"]: =~"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$"

// The name of a tool or a skill, as the Agent Skills format allows it.
#SkillName: =~"^[a-z0-9]+(-[a-z0-9]+)*$" & !~"^[0-9]+$" & strings.MaxRunes(64)

// A repository, "owner/name".
#Repository: =~"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$"

// An https URL with a host name and plain characters only: no quotes, angle
// brackets, backslashes, spaces, controls or user info.
#URL: =~"^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$"

// One line of text: not empty, no white space at the edges, no two spaces
// in a row, no white space but U+0020, no controls.
#Line: string & !="" & !~"^ " & !~" $" & !~"  " & !~"[\\p{Cc}\\x{00A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}]"
