// The notes of a run for its owner. A note that asks the owner or a
// maintainer to do something is a warning: a ::warning title=<topic>::
// annotation on the run page, and a bullet of the block "Needs attention"
// at the top of the job summary. A note that only informs is a ::notice::
// annotation and stays out of the block.

import { appendFileSync, readFileSync } from 'node:fs'

// TITLE is the topic of a warning that names none: the action's short name.
// A warning of the gate names its variable.
export const TITLE = 'skills-action'

// ATTENTION names the variable that holds the file of the warnings of a
// run. The commands run in processes of their own: each appends its
// warnings there, one JSON line each, and the action writes the block of
// the summary from it.
export const ATTENTION = 'SKILLS_ACTION_ATTENTION'

// escapeData keeps a message on one workflow command line.
export const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')

// escapeProperty escapes a property of a workflow command, such as title=:
// a colon ends the properties and a comma separates them.
export const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C')

// annotation is the workflow command of a note: annotation('warning', m,
// 'PUB_X') is ::warning title=PUB_X::m, annotation('notice', m) ::notice::m.
export const annotation = (kind, message, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ''}::${escapeData(message)}`

// text is a message as Markdown text on one line.
const text = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/[\\`*[\]<>]/g, '\\$&')

// codeSpan is a command as a code span that no backtick of it closes.
const codeSpan = (s) => {
  const line = String(s).replace(/[\r\n]+/g, ' ')
  const fence = '`'.repeat(Math.max(0, ...(line.match(/`+/g) || []).map((r) => r.length)) + 1)
  const pad = line.startsWith('`') || line.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${line}${pad}${fence}`
}

// bullet is one warning of the block: its topic, the message, and the
// command it asks for as a code span.
const bullet = ({ title, message, command }) => {
  const at = command ? message.indexOf(command) : -1
  const body = !command ? text(message) : at < 0 ? `${text(message)} ${codeSpan(command)}` : `${text(message.slice(0, at))}${codeSpan(command)}${text(message.slice(at + command.length))}`
  return `- **${text(title)}**: ${body}`
}

// attentionBlock is the block "Needs attention" of the job summary, one
// bullet per warning; empty without warnings.
export const attentionBlock = (warnings) => (warnings.length ? `### Needs attention\n\n${warnings.map(bullet).join('\n')}\n\n` : '')


// warning returns the annotation of a warning, under the title of the action
// when it names no topic, and keeps the warning for the block when the
// action runs the command.
export function warning(message, { title = TITLE, command } = {}, env = process.env) {
  const w = { title, message: String(message), ...(command ? { command } : {}) }
  if (env[ATTENTION]) appendFileSync(env[ATTENTION], `${JSON.stringify(w)}\n`)
  return annotation('warning', w.message, title)
}

// kept reads the warnings the commands kept in the file; none without it.
export function kept(path) {
  let text = ''
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line))
}
