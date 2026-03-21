#!/usr/bin/env node

// node_modules/@octolab/hugs/record-core/project.mjs
import { constants, closeSync, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";

// node_modules/@octolab/hugs/record-core/fields.mjs
var WS = "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
var RE_WS = new RegExp(`[${WS}]`, "u");
var RE_WS_RUN = new RegExp(`[${WS}]+`, "gu");
var RE_EDGES = new RegExp(`^[${WS}]+|[${WS}]+$`, "gu");
var RE_LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
var RE_ANY_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
var RE_CC = new RegExp("\\p{Cc}", "u");
var RE_NOT_EMOJI = /[\u0000-\u007f\p{L}\p{N}\p{Z}\p{Cc}]/u;
var RE_URL = /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]+)?(?:[/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
var KINDS = ["cli", "app", "action", "service", "library", "research", "catalog", "template", "site"];
var THEMES = ["agents", "dev-workflow", "knowledge", "productivity", "go-toolkit", "platform"];
var FAMILIES = ["octolab", "tact", "sparkle", "hugs", "lifeos"];
var STATUSES = ["active", "experimental", "legacy"];
var AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var DICTIONARIES = { kind: KINDS, theme: THEMES, family: FAMILIES, status: STATUSES };
var GENERIC_TITLES = ["tool", "service", "module", "library", "template", "project"];
var DESCRIPTION_MAX = 400;
var trim = (text) => text.replace(RE_EDGES, "");
var collapse = (text) => trim(text.replace(RE_WS_RUN, " "));
var isWhiteSpace = (ch) => RE_WS.test(ch) && ch.length === 1;
var isLetterOrDigit = (ch) => RE_LETTER_OR_DIGIT.test(ch);
var codePoints = (text) => [...text];
var length = (text) => codePoints(text).length;
var asciiLower = (text) => text.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
function isLine(text) {
  if (typeof text !== "string" || text === "") return false;
  if (text.includes("  ")) return false;
  for (const ch of text) if (isWhiteSpace(ch) && ch !== " " || RE_CC.test(ch)) return false;
  return !isWhiteSpace(text[0]) && !isWhiteSpace(text[text.length - 1]);
}
var isUrl = (text) => RE_URL.test(text);
function note(field, klass, code, detail) {
  const item = { field, class: klass, code };
  if (detail !== void 0) item.detail = detail;
  return item;
}
var warning = (field, code, detail) => note(field, "warning", code, detail);
var formError = (field, code, detail) => note(field, "form-error", code, detail);
function isEmoji(token2) {
  const n = length(token2);
  return n >= 1 && n <= 8 && !RE_NOT_EMOJI.test(token2);
}
function firstToken(text) {
  const found = RE_WS.exec(text);
  return found === null ? [text, text.length] : [text.slice(0, found.index), found.index];
}
function describe(description) {
  const text = trim(description ?? "");
  if (text === "") {
    return { emoji: null, about: null, diagnostics: [warning("project.emoji", "no-emoji"), warning("project.about", "no-description")] };
  }
  const diagnostics = [];
  const [token2, end] = firstToken(text);
  let emoji = null;
  let rest = text;
  if (isEmoji(token2) && end < text.length) {
    emoji = token2;
    rest = text.slice(end);
  } else {
    diagnostics.push(warning("project.emoji", "no-emoji"));
  }
  let about = collapse(rest);
  if (!isLine(about)) {
    about = null;
    diagnostics.push(warning("project.about", "not-a-line"));
  }
  return { emoji, about, diagnostics };
}
function homepage(value) {
  const text = trim(value ?? "");
  if (text === "") return { url: null, diagnostics: [] };
  if (isUrl(text)) return { url: text, diagnostics: [] };
  return { url: null, diagnostics: [warning("project.url", "invalid-homepage")] };
}
function licenseId(license) {
  const spdx = license?.spdx_id;
  return spdx === void 0 || spdx === null || spdx === "NOASSERTION" ? null : spdx;
}
function axes(topics, isTemplate) {
  const diagnostics = [];
  const one = (axis) => {
    const start = `${axis}--`;
    const values = (Array.isArray(topics) ? topics : []).filter((topic) => typeof topic === "string" && topic.startsWith(start)).map((topic) => topic.slice(start.length));
    const field = `project.${axis}`;
    if (values.length > 1) {
      diagnostics.push(formError(field, "multiple-values", values.join(", ")));
      return [null, values.length];
    }
    if (values.length === 1) {
      const value = values[0];
      if (value === "") {
        diagnostics.push(formError(field, "empty-value"));
        return [null, 1];
      }
      if (!AXIS_VALUE.test(value)) {
        diagnostics.push(formError(field, "invalid-value", value));
        return [null, 1];
      }
      if (axis === "status" && value === "archived") {
        diagnostics.push(formError(field, "archived-is-a-flag"));
        return [null, 1];
      }
    }
    return [values.length ? values[0] : null, values.length];
  };
  let [kind, count] = one("kind");
  if (count === 0) {
    if (isTemplate) kind = "template";
    else diagnostics.push(warning("project.kind", "no-declaration"));
  } else if (kind === "template" && !isTemplate) {
    diagnostics.push(formError("project.kind", "template-without-flag"));
    kind = null;
  } else if (kind !== null && kind !== "template" && isTemplate) {
    diagnostics.push(formError("project.kind", "kind-against-template-flag", kind));
    kind = null;
  }
  const [theme, themes] = one("theme");
  if (themes === 0) diagnostics.push(warning("project.theme", "no-declaration"));
  const [family] = one("family");
  let [status, statuses] = one("status");
  if (statuses === 0) status = "active";
  return { kind, theme, family, status, diagnostics };
}
var S = "[\\t\\n\\f\\r ]";
var NS = "[^\\t\\n\\f\\r ]";
function names(list, loneLower = false) {
  return list.map((name) => loneLower && name.length === 1 ? name : name.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`)).join("|");
}
var RE_FENCE = /^(`{3,})[^`]*$|^(~{3,})/;
var RE_HEADING = /^#[ \t]+([^\n]*)$/;
var RE_ONLY_HASHES = /^#+$/;
var RE_CLOSING_HASHES = /[ \t]#+$/;
var RE_SCOPE_END = /^#{1,6}(?:[ \t]|$)/;
var RE_SETEXT = /^(?:=+|-+)[ \t]*$/;
var RE_IMAGE = /!\[[^\]]*\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])?/g;
var RE_FOOTNOTE = /\[\^[^\]]*\]/g;
var RE_LINK = /\[([^[\]]*)\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g;
var RE_LINK_ANY = new RegExp(RE_LINK.source);
var RE_AUTOLINK = /<(https?:\/\/[^\t\n\f\r <>]*)>/g;
var RE_COMMENT = /<!--[^]*?-->/g;
var REMOVED_NAMES = ["sup", "sub", "picture", "svg", "style", "script"];
var BLOCK_NAMES = [
  "address",
  "article",
  "aside",
  "blockquote",
  "center",
  "details",
  "dialog",
  "div",
  "dl",
  "fieldset",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "ul"
];
var INLINE_NAMES = [
  "a",
  "abbr",
  "b",
  "bdi",
  "bdo",
  "br",
  "cite",
  "code",
  "del",
  "dfn",
  "em",
  "font",
  "i",
  "img",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "span",
  "strike",
  "strong",
  "tt",
  "u",
  "var",
  "wbr"
];
var RE_ELEMENT = new RegExp(`<(?:${names(REMOVED_NAMES)})(?:${S}[^>]*)?>[^]*?</(?:${names(REMOVED_NAMES)})${S}*>`, "g");
var RE_TAG = new RegExp(`</?(?:${names([...BLOCK_NAMES, ...INLINE_NAMES], true)})(?:${S}[^<>]*)?/?>`, "g");
var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\xA0",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122"
};
var RE_ENTITY = new RegExp(`&(${Object.keys(ENTITIES).join("|")}|#[0-9]+|#[xX][0-9A-Fa-f]+);`, "g");
var RE_BLOCK_HTML = new RegExp(`^</?(?:${names(BLOCK_NAMES)})(?:${S}|[/>]|$)`);
var RE_BLOCK_LIST = /^(?:[-*+]|[0-9]{1,9}[.)])(?:[ \t]|$)/;
var RE_BLOCK_TABLE = /^[-|: \t]+$/;
var RE_BLOCK_DEFINITION = new RegExp(`^\\[[^\\]]+\\]:[ \\t]*${NS}`);
var s3 = (text) => text.replace(/^ {0,3}/, "");
var isQuote = (line2) => s3(line2).startsWith(">");
function unwrap(line2) {
  let text = s3(line2);
  if (!text.startsWith(">")) return text;
  while (text.startsWith(">")) {
    text = text.slice(1);
    if (text.startsWith(" ")) text = text.slice(1);
  }
  return s3(text);
}
var isIndented = (line2) => !isQuote(line2) && (line2.startsWith("    ") || line2.startsWith("	"));
var isEmpty = (line2) => trim(line2) === "";
function codeAndComments(lines, plain2) {
  const code = lines.map(() => false);
  const comment = lines.map(() => false);
  let i = 0;
  while (i < lines.length) {
    const fence = RE_FENCE.exec(plain2[i]);
    if (fence) {
      const mark = fence[1] ?? fence[2];
      const closing = new RegExp(`^${mark[0]}{${mark.length},}[${WS}]*$`, "u");
      code[i++] = true;
      while (i < lines.length) {
        code[i++] = true;
        if (closing.test(plain2[i - 1])) break;
      }
    } else if (s3(lines[i]).startsWith("<!--")) {
      while (i < lines.length) {
        comment[i++] = true;
        if (lines[i - 1].includes("-->")) break;
      }
    } else {
      i++;
    }
  }
  return { code, comment };
}
function entity(match, body) {
  if (body[0] !== "#") return ENTITIES[body];
  const hex = body[1] === "x" || body[1] === "X";
  const n = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
  if (!(n <= 1114111) || n >= 55296 && n <= 57343) return match;
  return String.fromCodePoint(n);
}
function emphasis(text) {
  const chars = codePoints(text);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "*" || ch === "_") {
      const before2 = i > 0 ? chars[i - 1] : " ";
      const after = i + 1 < chars.length ? chars[i + 1] : " ";
      if (ch === "*" && (!isWhiteSpace(before2) || !isWhiteSpace(after))) continue;
      if (ch === "_" && !(isLetterOrDigit(before2) && isLetterOrDigit(after))) continue;
    }
    out += ch;
  }
  return out;
}
function clean(input) {
  let text = input.replace(RE_IMAGE, "");
  text = text.replace(RE_FOOTNOTE, "");
  while (RE_LINK_ANY.test(text)) text = text.replace(RE_LINK, "$1");
  text = text.replace(RE_AUTOLINK, "$1");
  text = text.replace(RE_COMMENT, "");
  text = text.replace(RE_ELEMENT, "");
  text = text.replace(RE_TAG, "");
  text = text.replace(RE_ENTITY, entity);
  text = text.replaceAll("`", "").replaceAll("~~", "");
  text = emphasis(text);
  return collapse(text);
}
function emphasized(glue) {
  for (const marker of ["**", "__", "*", "_"]) {
    if (glue.startsWith(marker) && glue.endsWith(marker)) {
      return length(glue) > 2 * marker.length && !glue.slice(marker.length, -marker.length).includes(marker);
    }
  }
  return false;
}
var underlined = (block) => block.slice(1).some((line2) => RE_SETEXT.test(s3(line2)));
function skipped(block) {
  const first = s3(block[0]);
  const glue = trim(block.join(" "));
  return isIndented(block[0]) || RE_BLOCK_HTML.test(first) || RE_BLOCK_LIST.test(first) || first.startsWith("|") || block.length > 1 && RE_BLOCK_TABLE.test(s3(block[1])) || block.every((line2) => RE_BLOCK_DEFINITION.test(s3(line2))) || emphasized(glue) || !RE_ANY_LETTER_OR_DIGIT.test(clean(glue));
}
function decodeReadme(data) {
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(data);
  return (text.startsWith("\uFEFF") ? text.slice(1) : text).replace(/\r\n?/g, "\n");
}
function readme(text) {
  if (text === null || text === void 0) {
    return { title: null, description: null, diagnostics: [warning("project.title", "no-readme"), warning("project.description", "no-readme")] };
  }
  const lines = text.split("\n");
  const plain2 = lines.map(unwrap);
  const { code, comment } = codeAndComments(lines, plain2);
  const prose = (i) => !code[i] && !comment[i];
  let heading = -1;
  let headingText = null;
  for (let i = 0; i < lines.length; i++) {
    const match = prose(i) ? RE_HEADING.exec(plain2[i]) : null;
    if (!match) continue;
    const candidate = trim(match[1]);
    headingText = RE_ONLY_HASHES.test(candidate) ? "" : trim(candidate.replace(RE_CLOSING_HASHES, ""));
    heading = i;
    break;
  }
  if (heading < 0) {
    return { title: null, description: null, diagnostics: [warning("project.title", "no-heading"), warning("project.description", "no-heading")] };
  }
  const diagnostics = [];
  let title = clean(headingText);
  const [token2, end] = firstToken(title);
  if (isEmoji(token2)) title = trim(title.slice(end));
  if (title === "") {
    title = null;
    diagnostics.push(warning("project.title", "empty-heading"));
  } else if (GENERIC_TITLES.includes(asciiLower(title))) {
    title = null;
    diagnostics.push(warning("project.title", "generic-title"));
  } else if (!isLine(title)) {
    title = null;
    diagnostics.push(warning("project.title", "not-a-line"));
  }
  const blocks = [];
  let current = [];
  for (let i = heading + 1; i < lines.length; i++) {
    if (prose(i) && RE_SCOPE_END.test(plain2[i])) break;
    if (!prose(i) || isEmpty(lines[i]) || isQuote(lines[i])) {
      if (current.length) blocks.push(current);
      current = [];
      continue;
    }
    current.push(lines[i]);
  }
  if (current.length) blocks.push(current);
  let description = null;
  let reason = warning("project.description", "no-paragraph");
  for (const block of blocks) {
    if (underlined(block)) break;
    if (skipped(block)) continue;
    description = clean(trim(block.join(" ")));
    const n = length(description);
    if (n > DESCRIPTION_MAX) {
      reason = warning("project.description", "too-long", `${n} characters`);
      description = null;
    } else if (!isLine(description)) {
      reason = warning("project.description", "not-a-line");
      description = null;
    }
    break;
  }
  if (description === null) diagnostics.push(reason);
  return { title, description, diagnostics };
}

// node_modules/@octolab/hugs/record-core/guides.mjs
var file = ".github/hugs.json";
var limit = 4096;
var DeclarationError = class extends Error {
  constructor(field, message2) {
    super(message2);
    this.name = "DeclarationError";
    this.field = field;
  }
};
var refuse = (reason) => {
  throw new DeclarationError("project.guides", `${file}: ${reason}`);
};
var path = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*(\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*\/?$/;
var plain = (value) => value && typeof value === "object" && !Array.isArray(value);
function directory(url) {
  if (typeof url !== "string" || !isUrl(url) || !URL.canParse(url)) refuse("project.guides needs a valid project.url (HTTPS)");
  const base = new URL(url);
  base.search = base.hash = "";
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return base;
}
function resolveGuides({ url, guides }) {
  const base = directory(url);
  if (!plain(guides) || !Object.keys(guides).length) refuse("expected human and/or agent guide paths");
  return Object.fromEntries(Object.entries(guides).map(([key, value]) => {
    if (!["human", "agent"].includes(key) || typeof value !== "string" || !path.test(value)) refuse("expected simple relative human and/or agent guide paths");
    return [key, new URL(value, base).href];
  }));
}
function additions(project, topics = [], bytes) {
  const fields = {};
  const series = (topics ?? []).filter((t) => t.startsWith("series--")).map((t) => t.slice(8));
  if (series.length) {
    if (series.length !== 1 || !AXIS_VALUE.test(series[0]) || !project.family || !AXIS_VALUE.test(project.family))
      throw new DeclarationError("project.series", "project.series needs one series--<slug> and one family--<slug> topic");
    fields.series = series[0];
  }
  if (bytes !== void 0) {
    const shared = typeof SharedArrayBuffer !== "undefined" && bytes instanceof SharedArrayBuffer;
    if (!ArrayBuffer.isView(bytes) && !(bytes instanceof ArrayBuffer) && !shared) {
      throw new TypeError("guideFile must contain bytes");
    }
    if (bytes.byteLength > limit) refuse("over 4096 bytes");
    let config;
    try {
      config = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      refuse("invalid UTF-8 JSON");
    }
    if (!plain(config) || Object.keys(config).join() !== "guides") refuse("expected only guides");
    resolveGuides({ ...project, guides: config.guides });
    fields.guides = config.guides;
  }
  return fields;
}

// node_modules/@octolab/hugs/record-core/project.mjs
function workingGuide(root) {
  const parent = join(root, ".github");
  const stat = lstatSync(parent, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isDirectory()) refuse("expected a regular .github directory");
  const entry = lstatSync(join(root, file), { throwIfNoEntry: false });
  if (!entry) return;
  if (!entry.isFile() || entry.size > limit) refuse("expected a regular file up to 4096 bytes");
  const fd = openSync(join(root, file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const actual = fstatSync(fd);
    if (!actual.isFile() || actual.ino !== entry.ino || actual.dev !== entry.dev) refuse("file changed");
    const buf = Buffer.alloc(limit + 1);
    let n = 0;
    while (n < buf.length) {
      const read = readSync(fd, buf, n, buf.length - n);
      if (!read) break;
      n += read;
    }
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}
var oid = /^[a-f0-9]{40}$/;
async function remoteGuide(rest, repository, commit) {
  if (!oid.test(commit)) refuse("expected a commit SHA");
  const get = (suffix) => rest("GET", `/repos/${repository}/git/${suffix}`);
  let ref = commit;
  for (const name of file.split("/")) {
    const tree = await get(`trees/${ref}`);
    if (tree?.truncated !== false || !Array.isArray(tree.tree)) refuse("cannot verify tree");
    const entry = tree.tree.find((e) => e.path === name);
    if (!entry) return;
    if (!oid.test(entry.sha)) refuse("missing object ID");
    ref = entry.sha;
    if (name === ".github") {
      if (entry.mode !== "040000" || entry.type !== "tree") refuse("expected a .github tree");
    } else if (!/^100(644|755)$/.test(entry.mode) || entry.type !== "blob" || !Number.isInteger(entry.size) || entry.size < 0 || entry.size > limit) {
      refuse("expected a regular file up to 4096 bytes");
    } else {
      const blob = await get(`blobs/${ref}`);
      if (blob?.sha !== ref || blob.encoding !== "base64" || typeof blob.content !== "string") refuse("cannot verify blob");
      const bytes = Buffer.from(blob.content, "base64");
      if (bytes.length !== entry.size) refuse("wrong blob size");
      return bytes;
    }
  }
}

// scripts/check.mjs
import { existsSync as existsSync4, readFileSync as readFileSync7, statSync as statSync3 } from "node:fs";
import { join as join8 } from "node:path";

// scripts/attention.mjs
import { appendFileSync, readFileSync } from "node:fs";
var TITLE = "skills-action";
var ATTENTION = "SKILLS_ACTION_ATTENTION";
var escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var annotation = (kind, message2, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escapeData(message2)}`;
function warning2(message2, { title = TITLE, command: command2 } = {}, env = process.env) {
  const w = { title, message: String(message2), ...command2 ? { command: command2 } : {} };
  if (env[ATTENTION]) appendFileSync(env[ATTENTION], `${JSON.stringify(w)}
`);
  return annotation("warning", w.message, title);
}

// node_modules/@octolab/hugs/record-core/index.mjs
function projectCard(repo, { readme: input, guideFile, previewGuide } = {}) {
  if (guideFile !== void 0 && previewGuide !== void 0) {
    throw new TypeError("pass either guideFile or previewGuide");
  }
  if (previewGuide !== void 0 && typeof previewGuide !== "function") {
    throw new TypeError("previewGuide must be a function");
  }
  const { diagnostics: topicNotes, ...topics } = axes(repo.topics, Boolean(repo.is_template));
  const { diagnostics: descriptionNotes, ...description } = describe(repo.description);
  const { diagnostics: siteNotes, url } = homepage(repo.homepage);
  const text = input == null || typeof input === "string" ? input : decodeReadme(input);
  const { diagnostics: readmeNotes, ...document } = readme(text);
  const project = { ...topics, ...description, ...document, url, license: licenseId(repo.license) };
  const diagnostics = [...topicNotes, ...descriptionNotes, ...siteNotes, ...readmeNotes];
  if (previewGuide) {
    try {
      Object.assign(project, additions(project, repo.topics, previewGuide()));
    } catch (error) {
      if (!(error instanceof DeclarationError)) throw error;
      diagnostics.push(formError(error.field, "invalid-declaration", error.message));
    }
  } else {
    Object.assign(project, additions(project, repo.topics, guideFile));
  }
  return { project, diagnostics };
}

// scripts/core.mjs
function releaseLink(repository, tag) {
  let encoded = "";
  for (const byte of new TextEncoder().encode(tag)) {
    const ch = String.fromCharCode(byte);
    encoded += /[A-Za-z0-9._~\-/]/.test(ch) ? ch : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return `https://github.com/${repository}/releases/tag/${encoded}`;
}
function utcSeconds(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!m) throw new Error(`published_at is not RFC 3339: ${value}`);
  const [, y, mo, d, h, mi, s, z, sign, oh, om] = m;
  let time = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (!z) time -= (sign === "-" ? -1 : 1) * (+oh * 60 + +om) * 6e4;
  return new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z");
}
function slogan(tag, name) {
  const value = sloganValue(tag, name);
  return { slogan: value, diagnostics: value === null ? [warning("slogan", "no-slogan")] : [] };
}
function sloganValue(tag, name) {
  if (typeof name !== "string" || typeof tag !== "string") return null;
  const prefix = `${tag} \u2014 `;
  const trimmed = trim(name);
  if (!trimmed.startsWith(prefix)) return null;
  let text = trimmed.slice(prefix.length);
  if (text.endsWith(".") && !text.endsWith("..")) text = text.slice(0, -1);
  const n = length(text);
  return isLine(text) && n >= 1 && n <= 48 ? text : null;
}
function releaseFields(repository, release) {
  if (!release) {
    return { tag: null, sha: null, published_at: null, slogan: null, links: { release: null }, diagnostics: [] };
  }
  const { tag_name: tag, sha } = release;
  if (release.published_at === null || release.published_at === void 0) {
    return {
      tag,
      sha,
      published_at: null,
      slogan: null,
      links: { release: null },
      diagnostics: [warning("published_at", "no-release")]
    };
  }
  const s = slogan(tag, release.name);
  return {
    tag,
    sha,
    published_at: utcSeconds(release.published_at),
    slogan: s.slogan,
    links: { release: releaseLink(repository, tag) },
    diagnostics: s.diagnostics
  };
}
function flags(repo) {
  const fork = repo.fork === true;
  return {
    archived: repo.archived === true,
    fork,
    upstream: fork ? repo.parent?.full_name ?? null : null
  };
}
function outsideDictionary(values) {
  return Object.keys(DICTIONARIES).filter((axis) => values[axis] != null && !DICTIONARIES[axis].includes(values[axis])).map((axis) => ({ axis, value: values[axis] }));
}
var PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
var THUMB_SIZES = ["2400x1260", "1200x630"];
var THUMB_LIMIT = 2097152;
function thumb(bytes) {
  if (bytes === null || bytes === void 0) return { thumb: null, diagnostics: [warning("thumb", "no-file")] };
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const bad = (code, detail) => ({ thumb: null, diagnostics: [formError("thumb", code, detail)] });
  if (b.length < 24 || PNG_SIGNATURE.some((v, i) => b[i] !== v) || b.toString("latin1", 12, 16) !== "IHDR") {
    return bad("not-png");
  }
  const size = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  if (!THUMB_SIZES.includes(size)) return bad("wrong-size", size);
  if (b.length > THUMB_LIMIT) return bad("too-large", `${b.length} bytes`);
  return { thumb: "thumb.png", diagnostics: [] };
}
function buildCore(input) {
  const { repo, release } = input;
  const rel = releaseFields(repo.full_name, release ?? null);
  const { project, diagnostics: notes } = projectCard({ ...repo, is_template: repo.is_template === true }, {
    readme: input.readme == null ? null : decodeReadme(input.readme),
    guideFile: input.guideFile,
    previewGuide: input.previewGuide
  });
  const { title, about, description, emoji, url, kind, theme, family, status, series, guides } = project;
  const media = thumb(input.thumb ?? null);
  const core = {
    repository_id: repo.id,
    repository: repo.full_name,
    tag: rel.tag,
    sha: rel.sha,
    published_at: rel.published_at,
    slogan: rel.slogan,
    links: { release: rel.links.release },
    project: {
      title,
      about,
      description,
      emoji,
      url,
      kind,
      theme,
      family,
      status,
      ...flags(repo),
      license: typeof repo.license?.spdx_id === "string" ? project.license : null,
      ...series !== void 0 && { series },
      ...guides !== void 0 && { guides }
    },
    thumb: media.thumb
  };
  const metadata = /* @__PURE__ */ new Set(["project.emoji", "project.about", "project.url"]);
  const diagnostics = [
    ...rel.diagnostics,
    ...notes.filter(({ field }) => metadata.has(field)),
    ...notes.filter(({ field, code }) => !metadata.has(field) && code !== "invalid-declaration"),
    ...media.diagnostics,
    ...notes.filter((d) => d.code === "invalid-declaration")
  ];
  return { core, diagnostics };
}

// scripts/event.mjs
import { readFileSync as readFileSync2, statSync } from "node:fs";
import { resolve } from "node:path";
var REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var VISIBILITIES = ["public", "private", "internal"];
var EventInputError = class extends Error {
  constructor(message2) {
    super(message2);
    this.name = "EventInputError";
  }
};
var isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function validateRepository(repo, label = "repository", { requireVisibility = false } = {}) {
  if (!isPlainObject(repo)) throw new EventInputError(`${label}: expected a JSON object`);
  if (typeof repo.id !== "number" || !Number.isSafeInteger(repo.id) || repo.id <= 0) {
    throw new EventInputError(`${label}: id must be a positive safe integer`);
  }
  if (typeof repo.full_name !== "string" || !REPOSITORY.test(repo.full_name)) {
    throw new EventInputError(`${label}: full_name must be owner/name`);
  }
  if (repo.topics === void 0) {
    throw new EventInputError(`${label}: topics is required and must be an array of strings`);
  }
  if (!Array.isArray(repo.topics) || !repo.topics.every((t) => typeof t === "string")) {
    throw new EventInputError(`${label}: topics must be an array of strings`);
  }
  for (const flag of ["is_template", "archived", "fork"]) {
    if (typeof repo[flag] !== "boolean") {
      throw new EventInputError(`${label}: ${flag} must be a boolean`);
    }
  }
  for (const field of ["description", "homepage", "default_branch"]) {
    if (repo[field] !== void 0 && repo[field] !== null && typeof repo[field] !== "string") {
      throw new EventInputError(`${label}: ${field} must be a string or null`);
    }
  }
  if (repo.private !== void 0 && typeof repo.private !== "boolean") {
    throw new EventInputError(`${label}: private must be a boolean`);
  }
  if (repo.visibility === void 0) {
    if (requireVisibility) {
      throw new EventInputError(`${label}: visibility is required and must be one of ${VISIBILITIES.join(", ")}`);
    }
  } else if (typeof repo.visibility !== "string" || !VISIBILITIES.includes(repo.visibility)) {
    throw new EventInputError(`${label}: visibility must be one of ${VISIBILITIES.join(", ")}`);
  }
  if (repo.license !== void 0 && repo.license !== null) {
    if (!isPlainObject(repo.license)) throw new EventInputError(`${label}: license must be an object or null`);
    if (repo.license.spdx_id !== void 0 && repo.license.spdx_id !== null && typeof repo.license.spdx_id !== "string") {
      throw new EventInputError(`${label}: license.spdx_id must be a string or null`);
    }
  }
  if (repo.parent !== void 0 && repo.parent !== null) {
    if (!isPlainObject(repo.parent)) throw new EventInputError(`${label}: parent must be an object or null`);
    if (repo.parent.full_name !== void 0 && repo.parent.full_name !== null && typeof repo.parent.full_name !== "string") {
      throw new EventInputError(`${label}: parent.full_name must be a string or null`);
    }
  }
  return repo;
}
function repositoryFromEvent(payload, label = "event-file", opts = {}) {
  if (!isPlainObject(payload)) throw new EventInputError(`${label}: expected a JSON object`);
  if (!isPlainObject(payload.repository)) {
    throw new EventInputError(`${label}: event payload has no repository object (events such as schedule omit .repository; pass repository-file instead)`);
  }
  return validateRepository(payload.repository, `${label} (.repository)`, opts);
}
function checkRepositoryIdentity(repo, { repository, repositoryId } = {}) {
  const refusals = [];
  if (repository !== void 0 && repository !== null && repository !== "") {
    if (String(repository).toLowerCase() !== repo.full_name.toLowerCase()) {
      refusals.push(`${repo.full_name} does not match repository ${repository}`);
    }
  }
  if (repositoryId !== void 0 && repositoryId !== null && repositoryId !== "") {
    const wantId = Number(repositoryId);
    if (!Number.isSafeInteger(wantId) || wantId <= 0 || wantId !== repo.id) {
      refusals.push(`${repo.full_name} has id ${repo.id}, but the workflow runs in repository ${repositoryId}`);
    }
  }
  return refusals;
}
function readJsonInput(path2, label, { cwd, allowStdin = false, stdin }) {
  let raw;
  if (allowStdin && path2 === "-") {
    try {
      raw = stdin !== void 0 ? String(stdin) : readFileSync2(0, "utf8");
    } catch (err) {
      throw new EventInputError(`${label} -: ${err.message}`);
    }
  } else {
    const resolved = resolve(cwd, path2);
    try {
      if (!statSync(resolved).isFile()) throw new EventInputError(`${label} ${path2}: not a file`);
      raw = readFileSync2(resolved, "utf8");
    } catch (err) {
      if (err instanceof EventInputError) throw err;
      throw new EventInputError(`${label} ${path2}: ${err.code === "ENOENT" ? "no such file" : err.message}`);
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new EventInputError(`${label} ${path2}: not valid JSON`);
  }
  if (!isPlainObject(parsed)) throw new EventInputError(`${label} ${path2}: expected a JSON object`);
  return parsed;
}
function loadRepository({
  eventFile = "",
  repositoryFile = "",
  cwd = process.cwd(),
  allowStdin = false,
  stdin,
  requireVisibility = false
} = {}) {
  const hasEvent = Boolean(eventFile);
  const hasRepo = Boolean(repositoryFile);
  if (hasEvent && hasRepo) throw new EventInputError("event-file and repository-file exclude each other");
  if (!hasEvent && !hasRepo) throw new EventInputError("one of event-file or repository-file is required");
  if (hasEvent) {
    const payload2 = readJsonInput(eventFile, "event-file", { cwd, allowStdin, stdin });
    return repositoryFromEvent(payload2, `event-file ${eventFile}`, { requireVisibility });
  }
  const payload = readJsonInput(repositoryFile, "repository-file", { cwd, allowStdin, stdin });
  return validateRepository(payload, `repository-file ${repositoryFile}`, { requireVisibility });
}

// scripts/lib.mjs
import { createHash } from "node:crypto";
import { existsSync, lstatSync as lstatSync2, readdirSync, readFileSync as readFileSync3, realpathSync } from "node:fs";
import { join as join2, posix } from "node:path";
import { fileURLToPath } from "node:url";

// schema/provenance.mjs
var NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
function isRelativePath(path2) {
  return typeof path2 === "string" && path2 !== "" && !path2.startsWith("/") && !path2.split("/").includes("..");
}
function isSkillName(name) {
  return typeof name === "string" && NAME.test(name) && name.length <= 64 && !/^\d+$/.test(name);
}
function provenanceSkills(record) {
  if (record.skills !== void 0) {
    if (!record.skills || typeof record.skills !== "object" || Array.isArray(record.skills)) {
      throw new Error("provenance.json: skills must be a map from skill name to { path, digest }");
    }
    return new Map(Object.entries(record.skills).map(([n, s]) => [n, { path: s?.path, digest: s?.digest }]));
  }
  return /* @__PURE__ */ new Map([[record.tool, { path: record.source?.path, digest: record.digest?.value }]]);
}
function recordedSkills(record, tool) {
  const at = `plugins/${tool}/provenance.json`;
  if (record === null || record === void 0) throw new Error(`${at}: must be a JSON object`);
  let list;
  try {
    list = [...provenanceSkills(record)];
  } catch (err) {
    throw new Error(`plugins/${tool}/${err.message}`);
  }
  for (const [n, { path: path2 }] of list) {
    if (!isSkillName(n)) throw new Error(`${at}: ${JSON.stringify(n)} is not a skill name`);
    if (!isRelativePath(path2)) throw new Error(`${at}: skill ${n} has a path outside the repository`);
    if (path2 !== `skills/${n}`) throw new Error(`${at}: skill ${n} must have path skills/${n}`);
  }
  if (record.tool !== tool) throw new Error(`${at}: tool must be ${tool}`);
  if (!list.length) throw new Error(`${at}: skills must not be empty`);
  const [primary, first] = list[0];
  if (first.path !== record.source?.path || first.digest !== record.digest?.value) {
    throw new Error(`${at}: skills.${primary} must match source.path and digest`);
  }
  return list;
}

// schema/frontmatter.mjs
import { isUtf8 } from "node:buffer";
function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") throw new Error("SKILL.md must start with a --- frontmatter line");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("SKILL.md frontmatter has no closing --- line");
  const body = lines.slice(1, end);
  const data = {};
  let i = 0;
  const indent = (line2) => line2.length - line2.trimStart().length;
  const blank = (line2) => line2.trim() === "";
  const scalar = (raw, where) => {
    const v = raw.trim();
    if (v.startsWith('"')) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(v)) throw new Error(`${where}: unterminated or trailing double-quoted string`);
      return JSON.parse(v);
    }
    if (v.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(v)) throw new Error(`${where}: unterminated or trailing single-quoted string`);
      return v.slice(1, -1).replaceAll("''", "'");
    }
    if (/^[[\]{}&*!|>@`%,?#-]/.test(v) && !/^-[^\s]/.test(v)) {
      throw new Error(`${where}: quote values that start with ${v[0]}`);
    }
    if (/:\s|\s#/.test(v)) throw new Error(`${where}: quote values that contain ": " or " #"`);
    if (/^(?:~|null|true|false|yes|no|on|off|y|n)$/i.test(v)) throw new Error(`${where}: quote "${v}", YAML reads it as a non-string`);
    if (/^[-+]?(?:\d[\d_]*(?:\.\d*)?(?:e[-+]?\d+)?|\.\d+|0x[\da-f]+|0o[0-7]+|\.inf|\.nan)$/i.test(v)) {
      throw new Error(`${where}: quote "${v}", YAML reads it as a number`);
    }
    return v;
  };
  const block = (style, base, where) => {
    const out = [];
    while (i < body.length && (blank(body[i]) || indent(body[i]) > base)) {
      if (!blank(body[i]) && indent(body[i]) !== base + 2) throw new Error(`${where}: block lines must be indented by ${base + 2} spaces`);
      out.push(blank(body[i]) ? "" : body[i].slice(base + 2));
      i++;
    }
    while (out.length && out[out.length - 1] === "") out.pop();
    if (!out.length) throw new Error(`${where}: empty block scalar`);
    let joined = out.join("\n");
    if (style.startsWith(">")) {
      joined = "";
      let empty = 0;
      for (const line2 of out) {
        if (line2 === "") {
          empty++;
          continue;
        }
        if (joined) joined += empty ? "\n".repeat(empty) : " ";
        else if (empty) joined += "\n".repeat(empty);
        joined += line2;
        empty = 0;
      }
    }
    return style.endsWith("-") ? joined : joined + "\n";
  };
  const entries = (base, target, where) => {
    while (i < body.length) {
      const line2 = body[i];
      if (blank(line2) || line2.trimStart().startsWith("#")) {
        i++;
        continue;
      }
      if (indent(line2) < base) return;
      if (indent(line2) !== base) throw new Error(`${where}: inconsistent indentation: ${line2.trim()}`);
      const m = line2.slice(base).match(/^([A-Za-z0-9_.-]+):(?:[ ]+(.*))?$/);
      if (!m) throw new Error(`${where}: unsupported line: ${line2.trim()}`);
      const [, key, rest = ""] = m;
      const at = where ? `${where}.${key}` : key;
      if (Object.hasOwn(target, key)) throw new Error(`${at}: duplicate key`);
      i++;
      if (/^[>|]-?$/.test(rest)) target[key] = block(rest, base, at);
      else if (rest === "") {
        if (base > 0) throw new Error(`${at}: only one level of nesting is supported`);
        const map = {};
        entries(base + 2, map, at);
        if (!Object.keys(map).length) throw new Error(`${at}: empty value`);
        target[key] = map;
      } else target[key] = scalar(rest, at);
    }
  };
  entries(0, data, "");
  return { data, body: lines.slice(end + 1).join("\n") };
}
function bodyProblem(source) {
  if (Buffer.isBuffer(source) && !isUtf8(source)) return "invalid UTF-8";
  const text = source.toString("utf8");
  const end = /\n---(?:\r?\n|$)/.exec(text);
  if (!end || !/^---\r?\n/.test(text)) return "missing frontmatter delimiters";
  const body = text.slice(end.index + end[0].length);
  const size = Buffer.byteLength(body.match(new RegExp("\\P{White_Space}(?:.*\\P{White_Space})?", "su"))?.[0] ?? "");
  return size > 24e3 ? `Antigravity loads only 24000 UTF-8 bytes of the ${size}-byte body; move details to a linked reference` : null;
}
var isBlank = (text) => text.trim() === "";
var indentOf = (text) => text.length - text.trimStart().length;
var bytesOf = (text) => Buffer.byteLength(text, "utf8");
function fieldSpan(source, key) {
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source, "utf8");
  const lines = [];
  for (let at = 0; at < bytes.length; ) {
    const nl = bytes.indexOf(10, at);
    const stop = nl < 0 ? bytes.length : nl;
    const end = nl >= 0 && stop > at && bytes[stop - 1] === 13 ? stop - 1 : stop;
    lines.push({ start: at, end, text: bytes.subarray(at, end).toString("utf8") });
    at = nl < 0 ? bytes.length : nl + 1;
  }
  if (lines[0]?.text !== "---") throw new Error("SKILL.md must start with a --- frontmatter line");
  const close = lines.findIndex((line2, index) => index > 0 && line2.text === "---");
  if (close < 0) throw new Error("SKILL.md frontmatter has no closing --- line");
  let found = null;
  for (let i = 1; i < close; i++) {
    const { text: line2 } = lines[i];
    if (isBlank(line2) || line2.trimStart().startsWith("#") || indentOf(line2) > 0) continue;
    const m = line2.match(/^([A-Za-z0-9_.-]+):(?:([ ]+)(.*))?$/);
    if (!m) throw new Error(`unsupported line: ${line2.trim()}`);
    if (m[1] !== key) continue;
    if (found) throw new Error(`${key}: duplicate key`);
    const rest = m[3] ?? "";
    const from = lines[i].start + m[1].length + 1 + (m[2]?.length ?? 0);
    if (rest === "") throw new Error(`${key}: not a string`);
    if (/^[>|]-?$/.test(rest)) {
      const body = [];
      let last = i;
      for (let j = i + 1; j < close && (isBlank(lines[j].text) || indentOf(lines[j].text) > 0); j++) {
        const content = lines[j].text;
        if (!isBlank(content)) {
          if (indentOf(content) !== 2) throw new Error(`${key}: block lines must be indented by 2 spaces`);
          last = j;
        }
        body.push(isBlank(content) ? "" : content.slice(2));
      }
      if (last === i) throw new Error(`${key}: empty block scalar`);
      const kept = body.slice(0, last - i);
      let value2 = kept.join("\n");
      if (rest.startsWith(">")) {
        value2 = "";
        let empty = 0;
        for (const part of kept) {
          if (part === "") {
            empty++;
            continue;
          }
          if (value2) value2 += empty ? "\n".repeat(empty) : " ";
          else if (empty) value2 += "\n".repeat(empty);
          value2 += part;
          empty = 0;
        }
      }
      if (!rest.endsWith("-")) value2 += "\n";
      found = { value: value2, start: from, end: lines[last].end };
      i = last;
      continue;
    }
    const raw = rest.trim();
    const start = from + bytesOf(rest.slice(0, rest.length - rest.trimStart().length));
    const end = lines[i].end - bytesOf(rest.slice(rest.trimEnd().length));
    let value = raw;
    if (raw.startsWith('"')) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(raw)) throw new Error(`${key}: unterminated or trailing double-quoted string`);
      value = JSON.parse(raw);
    } else if (raw.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(raw)) throw new Error(`${key}: unterminated or trailing single-quoted string`);
      value = raw.slice(1, -1).replaceAll("''", "'");
    }
    found = { value, start, end };
  }
  return found;
}
function renameSkill(source, name) {
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source, "utf8");
  const span = fieldSpan(bytes, "name");
  if (!span) throw new Error("SKILL.md has no name in its frontmatter");
  const out = Buffer.concat([bytes.subarray(0, span.start), Buffer.from(JSON.stringify(name)), bytes.subarray(span.end)]);
  if (fieldSpan(out, "name")?.value !== name) throw new Error(`name cannot be replaced by ${name}`);
  return Buffer.isBuffer(source) ? out : out.toString("utf8");
}

// scripts/lib.mjs
var MARKETPLACE = ".claude-plugin/marketplace.json";
var PLUGINS = "plugins";
var VERSION = JSON.parse(readFileSync3(new URL("../package.json", import.meta.url), "utf8")).version;
var PUBLISHER = `octomation/skills-action@v${VERSION}`;
var PROVENANCE_SCHEMA = 1;
var DIGEST_ALGORITHM = "octolab-skill-sha256-v1";
var SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;
function isMain(url) {
  if (true) return false;
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url));
  } catch {
    return false;
  }
}
function readJSON(path2) {
  return JSON.parse(readFileSync3(path2, "utf8"));
}
function formatJSON(value) {
  return JSON.stringify(value, null, 2) + "\n";
}
function isRepository(name) {
  return typeof name === "string" && /^[\w.-]+\/[\w.-]+$/.test(name) && !name.split("/").some((p) => /^\.+$/.test(p));
}
function parseVersion(v) {
  const m = SEMVER.exec(String(v).replace(/^v/, ""));
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split(".") : [] };
}
function compareVersions(a, b) {
  const x = typeof a === "string" ? parseVersion(a) : a;
  const y = typeof b === "string" ? parseVersion(b) : b;
  for (const k of ["major", "minor", "patch"]) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return Math.sign(y.pre.length - x.pre.length);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === void 0) return -1;
    if (y.pre[i] === void 0) return 1;
    const [p, q] = [x.pre[i], y.pre[i]];
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (p === q) continue;
    if (np && nq) return +p < +q ? -1 : 1;
    if (np !== nq) return np ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}
function defaultRange(version) {
  const v = parseVersion(version);
  if (!v) throw new Error(`not a version: ${version}`);
  const base = `${v.major}.${v.minor}.${v.patch}`;
  if (v.pre.length || v.major === 0 && v.minor === 0) return `=${version}`;
  if (v.major === 0) return `>=${base} <0.${v.minor + 1}.0`;
  return `>=${base} <${v.major + 1}.0.0`;
}
function parseRange(range) {
  const parts = String(range).trim().split(/\s+/);
  if (!parts[0]) return null;
  const out = [];
  for (const p of parts) {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(p);
    if (!m || !parseVersion(m[2])) return null;
    out.push({ op: m[1] || "=", version: m[2] });
  }
  return out;
}
function checkRange(version, range) {
  const comparators = parseRange(range);
  if (!comparators) return "must be a version range";
  if (comparators.length === 1 && comparators[0].op === "=" && comparators[0].version === version) return null;
  const stable = !parseVersion(version).pre.length;
  if (stable && comparators.some((c) => parseVersion(c.version).pre.length)) {
    return "must not name prereleases for a stable release";
  }
  const def = parseRange(defaultRange(version));
  if (def.length === 1) {
    return comparators.length === 1 && comparators[0].op === "=" && comparators[0].version === version ? null : `must be ${defaultRange(version)}`;
  }
  const lower = comparators.filter((c) => c.op === ">=");
  const upper = comparators.filter((c) => c.op === "<");
  if (comparators.length !== 2 || lower.length !== 1 || upper.length !== 1) return 'must look like ">=X.Y.Z <A.B.C"';
  if (lower[0].version !== version) return `must start at the release: >=${version}`;
  const limit2 = def.find((c) => c.op === "<").version;
  if (compareVersions(upper[0].version, version) <= 0 || compareVersions(upper[0].version, limit2) > 0) {
    return `must end after ${version} and no later than <${limit2}`;
  }
  return null;
}
function listFiles(dir, prefix = "") {
  const files = [];
  for (const entry of readdirSync(join2(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.name.startsWith(".")) throw new Error(`${rel}: dotfiles are not allowed in a skill`);
    const st = lstatSync2(join2(dir, rel));
    if (st.isSymbolicLink()) throw new Error(`${rel}: symbolic links are not allowed in a skill`);
    if (st.isDirectory()) files.push(...listFiles(dir, rel));
    else if (st.isFile()) files.push(rel);
    else throw new Error(`${rel}: unsupported file type`);
  }
  return files.sort(byBytes);
}
function byBytes(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
function digestFiles(entries) {
  const hash = createHash("sha256");
  for (const [path2, bytes] of [...entries].sort(([a], [b]) => byBytes(a, b))) {
    hash.update(path2);
    hash.update("\0");
    hash.update(String(bytes.length));
    hash.update("\0");
    hash.update(bytes);
  }
  return `sha256:${hash.digest("hex")}`;
}
function digestDir(dir) {
  return digestFiles(listFiles(dir).map((rel) => [rel, readFileSync3(join2(dir, rel))]));
}
function checkSkill(tool, files, name = tool) {
  const errors = [];
  const text = files.get("SKILL.md");
  if (text === void 0) return { errors: ["SKILL.md: missing"] };
  let fm;
  try {
    fm = parseFrontmatter(text.toString("utf8"));
  } catch (err) {
    return { errors: [`SKILL.md: ${err.message}`] };
  }
  const problem = bodyProblem(text);
  if (problem) errors.push("SKILL.md: " + problem);
  const d = fm.data;
  if (d.name !== name) errors.push(`SKILL.md name: must be ${name}`);
  if (typeof d.description !== "string" || !d.description.trim() || d.description.length > 1024) {
    errors.push("SKILL.md description: required, at most 1024 characters");
  }
  if (d.compatibility !== void 0 && (typeof d.compatibility !== "string" || d.compatibility.length > 500)) {
    errors.push("SKILL.md compatibility: at most 500 characters");
  }
  const meta = d.metadata;
  if (!meta || typeof meta !== "object") {
    errors.push("SKILL.md metadata: required");
    return { errors, frontmatter: d };
  }
  for (const [k, v] of Object.entries(meta)) {
    if (typeof v !== "string") errors.push(`SKILL.md metadata.${k}: must be a string`);
  }
  if (meta.tool !== tool) errors.push(`SKILL.md metadata.tool: must be ${tool}`);
  if (!parseVersion(meta.version || "")) errors.push("SKILL.md metadata.version: must be a semantic version");
  const range = meta["tool-version-range"] || "";
  if (!range) errors.push("SKILL.md metadata.tool-version-range: required");
  else if (!/^[\x21-\x7e]+(?: [\x21-\x7e]+)*$/.test(range)) {
    errors.push("SKILL.md metadata.tool-version-range: separate the comparators with one space, no spaces at the ends");
  } else if (parseVersion(meta.version || "")) {
    const problem2 = checkRange(meta.version, range);
    if (problem2) errors.push(`SKILL.md metadata.tool-version-range: ${problem2}`);
  }
  for (const [rel, bytes] of files) {
    if (!rel.endsWith(".md")) continue;
    for (const [, target] of bytes.toString("utf8").matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
      const path2 = posix.normalize(posix.join(posix.dirname(rel), target.split("#")[0]));
      if (path2.startsWith("..") || path2.startsWith("/")) errors.push(`${rel}: link leaves the skill: ${target}`);
      else if (!files.has(path2) && ![...files.keys()].some((f) => f.startsWith(path2 + "/"))) {
        errors.push(`${rel}: broken link: ${target}`);
      }
    }
  }
  return { errors, frontmatter: d };
}
function provenanceRecord({ tool, version, repository, tag, commit, skills, publisher }) {
  const main9 = skills[0];
  return {
    schema: PROVENANCE_SCHEMA,
    tool,
    version,
    source: { repository, tag, commit, path: main9.path },
    digest: { algorithm: DIGEST_ALGORITHM, value: main9.digest },
    ...skills.length > 1 || main9.name !== tool ? { skills: Object.fromEntries(skills.map((s) => [s.name, { path: s.path, digest: s.digest }])) } : {},
    publisher
  };
}
function catalogTag(tool, version) {
  return `${tool}--v${version}`;
}
function published(root) {
  const dir = join2(root, PLUGINS);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join2(dir, e.name, "provenance.json"))).map((e) => e.name).sort();
}

// scripts/publish.mjs
import { appendFileSync as appendFileSync3 } from "node:fs";

// schema/manifests.mjs
import { isUtf8 as isUtf82 } from "node:buffer";
import { lstatSync as lstatSync3, readFileSync as readFileSync4 } from "node:fs";
import { join as join3 } from "node:path";
import { isDeepStrictEqual } from "node:util";
function dualWriter(writer, firstMinor) {
  const version = /@v(\d+)\.(\d+)\.\d+$/.exec(writer);
  return version && (+version[1] > 0 || +version[2] >= firstMinor);
}
var CLAUDE = ".claude-plugin/plugin.json";
var NATIVE = ".antigravity-plugin/plugin.json";
function duplicateKey(text) {
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const top = stack.at(-1);
      if (top?.keys && top.expectKey) {
        const key = JSON.parse(text.slice(i, j + 1));
        if (top.keys.has(key)) return key;
        top.keys.add(key);
        top.expectKey = false;
      }
      i = j;
    } else if (c === "{") stack.push({ keys: /* @__PURE__ */ new Set(), expectKey: true });
    else if (c === "[") stack.push({});
    else if (c === "}" || c === "]") stack.pop();
    else if (c === "," && stack.at(-1)?.keys) stack.at(-1).expectKey = true;
  }
  return null;
}
function parseObject(bytes, unique = true) {
  if (!isUtf82(bytes)) throw new Error("invalid UTF-8");
  const text = bytes.toString("utf8");
  const value = JSON.parse(text);
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("not a JSON object");
  const twice = unique ? duplicateKey(text) : null;
  if (twice !== null) throw new Error(`the key ${JSON.stringify(twice)} twice; JSON.parse and cue would read it apart`);
  return value;
}
function localManifest(root, base, rel) {
  const path2 = join3(root, base, rel);
  const dir = lstatSync3(join3(root, base, rel.split("/")[0]), { throwIfNoEntry: false });
  if (!dir) return null;
  if (!dir.isDirectory() || !lstatSync3(path2, { throwIfNoEntry: false })?.isFile()) throw new Error("missing or not a regular file");
  return readFileSync4(path2);
}
function manifests(root, base, required, problems, withoutCard = false) {
  const read = (rel, optional) => {
    try {
      const bytes = root instanceof Map ? root.get(rel) : localManifest(root, base, rel);
      if (bytes) return parseObject(bytes);
      if (!optional) throw new Error("missing or not a regular file");
    } catch (err) {
      problems.push(`${base}/${rel}: ${err.message}`);
    }
    return null;
  };
  const native = read(NATIVE, !required);
  const plugin = read(CLAUDE, withoutCard && !native && !required);
  if (native && plugin && !isDeepStrictEqual(native, plugin)) problems.push(`${base}/${NATIVE}: differs from ${CLAUDE}`);
  return { plugin, native };
}
function checkRelease(root, base, prov, primaryDescription, problems) {
  const { native } = manifests(root, base, dualWriter(prov.publisher, 7), problems, true);
  if (!native) return false;
  if (native.name !== prov.tool || native.version !== prov.version || native.description !== primaryDescription()) {
    problems.push(`${base}/${NATIVE}: name, version or primary description differs from the release`);
  }
  return true;
}

// scripts/contract.mjs
import { mkdtempSync as mkdtempSync2, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { join as join5 } from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";

// node_modules/@octolab/hugs/record-core/contract.mjs
var CONTRACT = 1;

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { lstatSync as lstatSync4, mkdirSync, mkdtempSync, readdirSync as readdirSync2, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join as join4 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var CUE_VERSION = "v0.18.0";
var CUE_SHA256 = {
  "darwin-amd64": "d122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9",
  "darwin-arm64": "9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5",
  "linux-amd64": "6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81",
  "linux-arm64": "20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451"
};
var CueError = class extends Error {
};
function cuePlatform(platform = process.platform, arch = process.arch) {
  const os = { darwin: "darwin", linux: "linux" }[platform];
  const cpu = { x64: "amd64", arm64: "arm64" }[arch];
  return os && cpu ? `${os}-${cpu}` : null;
}
function onPath(env) {
  try {
    const out = execFileSync("cue", ["version"], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\n")[0].trim() === `cue version ${CUE_VERSION}` ? "cue" : null;
  } catch {
    return null;
  }
}
function trusted(path2, kind) {
  let st;
  try {
    st = lstatSync4(path2);
  } catch {
    return false;
  }
  if (kind === "dir" ? !st.isDirectory() : !st.isFile()) return false;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) return false;
  return (st.mode & 18) === 0;
}
async function step(what, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CueError) throw err;
    throw new CueError(`${what}: ${String(err.stderr || err.message).trim()}`);
  }
}
async function ensureCue({ env = process.env, fetcher = fetch, platform = process.platform, arch = process.arch } = {}) {
  if (env.CUE_BIN) return env.CUE_BIN;
  const local = onPath(env);
  if (local) return local;
  const p = cuePlatform(platform, arch);
  if (!p) throw new CueError(`cue ${CUE_VERSION} has no pinned build for ${platform}/${arch}; run the job on Linux or macOS`);
  const base = env.RUNNER_TEMP || tmpdir();
  const cache = join4(base, `octolab-cue-${CUE_VERSION}-${p}`);
  const bin = join4(cache, "cue");
  try {
    mkdirSync(cache, { recursive: true, mode: 448 });
  } catch {
  }
  const ours = trusted(cache, "dir");
  if (ours && trusted(bin, "file")) return bin;
  const [os, cpu] = p.split("-");
  const name = `cue_${CUE_VERSION}_${os}_${cpu}.tar.gz`;
  const res = await step(`downloading ${name}`, () => fetcher(`https://github.com/cue-lang/cue/releases/download/${CUE_VERSION}/${name}`, { signal: AbortSignal.timeout(12e4) }));
  if (!res.ok) throw new CueError(`downloading ${name}: ${res.status}`);
  const bytes = await step(`downloading ${name}`, async () => Buffer.from(await res.arrayBuffer()));
  const sum = createHash2("sha256").update(bytes).digest("hex");
  if (sum !== CUE_SHA256[p]) throw new CueError(`${name}: sha256 ${sum} is not the pinned ${CUE_SHA256[p]}`);
  const own = await step(`unpacking ${name}`, () => mkdtempSync(join4(ours ? cache : base, "octolab-cue-")));
  let keep = false;
  try {
    await step(`unpacking ${name}`, () => {
      const archive = join4(own, name);
      writeFileSync(archive, bytes);
      execFileSync("tar", ["-xzf", archive, "-C", own, "cue"], { stdio: ["ignore", "ignore", "pipe"] });
      rmSync(archive, { force: true });
    });
    if (!ours) {
      keep = true;
      return join4(own, "cue");
    }
    await step(`caching ${name}`, () => renameSync(join4(own, "cue"), bin));
  } finally {
    if (!keep) rmSync(own, { recursive: true, force: true });
  }
  return bin;
}
function cueVet(cue, args, { cwd, maxBuffer = 64 << 20 } = {}) {
  try {
    execFileSync(cue, ["vet", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer });
    return [];
  } catch (err) {
    if (err.status === void 0 || err.status === null) throw new CueError(`running ${cue} vet: ${err.message}`);
    const text = `${err.stderr || ""}${err.stdout || ""}`.trim();
    return text ? text.split("\n") : [`cue vet exited with ${err.status}`];
  }
}
function schemaDirectory(caller = import.meta.url) {
  const url = true ? new URL("../schema/hugs/", caller) : new URL("../schema/", import.meta.url);
  return dirname(fileURLToPath2(new URL("core.cue", url)));
}
function schemaFiles(directory2) {
  return readdirSync2(directory2).filter((name) => name.endsWith(".cue")).sort().map((name) => join4(directory2, name));
}
function vetFiles(cue, definition, schemas, files, options) {
  if (files.length === 0) return [];
  const positional = [...schemas, ...files].map((file2) => file2.startsWith("-") ? `./${file2}` : file2);
  return cueVet(cue, ["-c", "-d", definition, ...positional], options);
}

// scripts/contract.mjs
var TYPE = "skills";
var PACKAGE = schemaFiles(schemaDirectory(import.meta.url));
var INVENTORY = fileURLToPath3(new URL("../schema/inventory.cue", import.meta.url));
var CueRunError = class extends Error {
};
function vetFiles2(cue, definition, files, schema = PACKAGE) {
  try {
    return vetFiles(cue, definition, schema, files);
  } catch (err) {
    if (err instanceof CueError) throw new CueRunError(err.message);
    throw err;
  }
}
function vetValue(cue, definition, value, name = "value.json") {
  const dir = mkdtempSync2(join5(tmpdir2(), "skills-contract-"));
  try {
    const file2 = join5(dir, name);
    writeFileSync2(file2, JSON.stringify(value, null, 2) + "\n");
    return vetFiles2(cue, definition, [file2]).map((line2) => line2.replaceAll(dir, "."));
  } finally {
    rmSync2(dir, { recursive: true, force: true });
  }
}
function showcaseProblem(bytes, showcase = "the showcase", contract = CONTRACT) {
  if (bytes === null || bytes === void 0) return `${showcase} has no hugs.json at its root, so it takes no records of contract ${contract}; its owner adds the file, or the publisher names another showcase`;
  let config;
  try {
    config = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    return `hugs.json of ${showcase}: not JSON`;
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) return `hugs.json of ${showcase}: not a JSON object`;
  if (config.type !== TYPE) return `hugs.json of ${showcase}: a showcase of type ${JSON.stringify(config.type ?? null)}; skills-action writes to a showcase of type ${TYPE}`;
  if (!Number.isSafeInteger(config.schema) || config.schema < 1) return `hugs.json of ${showcase}: schema ${JSON.stringify(config.schema ?? null)} is not the number of a contract`;
  if (config.schema < contract) return `hugs.json of ${showcase}: the showcase accepts contract ${config.schema}, and this action writes contract ${contract}; the showcase moves to a version of Hugs that accepts it first`;
  return null;
}

// scripts/github.mjs
var API = process.env.GITHUB_API_URL || "https://api.github.com";
var GRAPHQL = process.env.GITHUB_GRAPHQL_URL || `${API}/graphql`;
function client(token2) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "octomation-skills-action",
    ...token2 ? { Authorization: `Bearer ${token2}` } : {}
  };
  const rest = async (method, path2, body) => {
    const res = await fetch(`${API}${path2}`, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : void 0
    });
    if (res.status === 404 && method === "GET") return null;
    if (!res.ok) throw new Error(`${method} ${path2}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  const raw = async (path2) => {
    const res = await fetch(`${API}${path2}`, { headers: { ...headers, Accept: "application/vnd.github.raw" } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET ${path2}: ${res.status} ${await res.text()}`);
    return Buffer.from(await res.arrayBuffer());
  };
  const graphql = async (query, variables) => {
    const res = await fetch(GRAPHQL, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    const json = await res.json();
    if (!res.ok || json.errors) {
      const err = new Error(`graphql: ${res.status} ${JSON.stringify(json.errors || json)}`);
      err.graphql = json.errors || [];
      throw err;
    }
    return json.data;
  };
  return { rest, graphql, raw };
}
var decode = (content) => Buffer.from(content, "base64");
function isStale(err) {
  return (err.graphql || []).some((e) => e.type === "STALE_DATA" || /expected branch to point/i.test(e.message || ""));
}
var CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url signature { isValid state } }
  }
}`;

// scripts/hub.mjs
import { appendFileSync as appendFileSync2, existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync5, readdirSync as readdirSync3, rmdirSync, rmSync as rmSync3, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname2, join as join6, relative } from "node:path";
import { createHash as createHash3 } from "node:crypto";
var HubStale = class extends Error {
};
function commitMessage(message2) {
  const [headline, ...rest] = message2.split("\n");
  const body = rest.join("\n").replace(/^\n+/, "");
  return body ? { headline, body } : { headline };
}
function githubHub(api, repository) {
  const file2 = async (path2, ref) => {
    const url = `/repos/${repository}/contents/${path2}?ref=${encodeURIComponent(ref)}`;
    if (api.raw) return api.raw(url);
    const res = await api.rest("GET", url);
    if (!res || Array.isArray(res) || res.type !== "file") return null;
    if (res.encoding === "none" || res.content === "" && res.size > 0) return decode((await api.rest("GET", `/repos/${repository}/git/blobs/${res.sha}`)).content);
    return decode(res.content);
  };
  let head = null;
  return {
    repository,
    async state() {
      const ref = await api.rest("GET", `/repos/${repository}/git/ref/heads/main`);
      if (!ref) throw new Error(`${repository}: no main branch`);
      const oid2 = ref.object.sha;
      const tree = await api.rest("GET", `/repos/${repository}/git/trees/${oid2}?recursive=1`);
      if (tree.truncated) throw new Error(`${repository}: tree is too large to read`);
      head = oid2;
      return { oid: oid2, paths: tree.tree.filter((e) => e.type === "blob").map((e) => e.path) };
    },
    read: (path2, ref) => file2(path2, ref || head || "main"),
    // A variable of the hub: its own, or one of its organization shared with
    // it (PUB_SKILLS is the latter, docs/content/publish.md, "The gate").
    async variable(name) {
      const own = await api.rest("GET", `/repos/${repository}/actions/variables/${name}`);
      if (own) return own.value;
      for (let page = 1; ; page++) {
        const res = await api.rest("GET", `/repos/${repository}/actions/organization-variables?per_page=30&page=${page}`);
        const list = res?.variables || [];
        const hit = list.find((v) => v.name === name);
        if (hit) return hit.value;
        if (list.length < 30) return null;
      }
    },
    async commit(message2, changes, expected) {
      const additions2 = [];
      const deletions = [];
      for (const [path2, bytes] of changes) {
        if (bytes === null) deletions.push({ path: path2 });
        else additions2.push({ path: path2, contents: bytes.toString("base64") });
      }
      try {
        const data = await api.graphql(CREATE_COMMIT, {
          input: {
            branch: { repositoryNameWithOwner: repository, branchName: "main" },
            message: commitMessage(message2),
            expectedHeadOid: expected,
            fileChanges: { additions: additions2, deletions }
          }
        });
        return { oid: data.createCommitOnBranch.commit.oid };
      } catch (err) {
        if (isStale(err)) throw new HubStale(`${repository}: main moved`);
        throw err;
      }
    },
    async dir(path2, ref) {
      const tree = await api.rest("GET", `/repos/${repository}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
      if (!tree) return /* @__PURE__ */ new Map();
      if (tree.truncated) throw new Error(`${repository}@${ref}: tree is too large to read`);
      const files = /* @__PURE__ */ new Map();
      for (const e of tree.tree) {
        if (e.type !== "blob" || !e.path.startsWith(`${path2}/`)) continue;
        const blob = await api.rest("GET", `/repos/${repository}/git/blobs/${e.sha}`);
        files.set(e.path.slice(path2.length + 1), decode(blob.content));
      }
      return files;
    },
    async tag(name) {
      const ref = await api.rest("GET", `/repos/${repository}/git/ref/tags/${encodeURIComponent(name)}`);
      return ref ? ref.object.sha : null;
    },
    async createTag(name, oid2) {
      try {
        await api.rest("POST", `/repos/${repository}/git/refs`, { ref: `refs/tags/${name}`, sha: oid2 });
        return true;
      } catch (err) {
        if (/: 422 /.test(err.message)) return false;
        throw err;
      }
    },
    async verified(oid2) {
      const c = await api.rest("GET", `/repos/${repository}/commits/${oid2}`);
      return Boolean(c?.commit?.verification?.verified);
    },
    // The newest commit at or before head that touched path.
    async lastCommit(path2, headOid) {
      const list = await api.rest("GET", `/repos/${repository}/commits?sha=${headOid}&path=${encodeURIComponent(path2)}&per_page=1`);
      return list?.length ? list[0].sha : null;
    }
  };
}
function walk(dir, root = dir, out = []) {
  if (!existsSync2(dir)) return out;
  for (const e of readdirSync3(dir, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    const p = join6(dir, e.name);
    if (e.isDirectory()) walk(p, root, out);
    else if (e.isFile()) out.push(relative(root, p).split("\\").join("/"));
  }
  return out.sort();
}
function localHub(root, { log = null, variables = {} } = {}) {
  let oid2 = "local";
  let tags = {};
  const commits = [];
  const verified = /* @__PURE__ */ new Set();
  if (log && existsSync2(join6(log, "tags.json"))) tags = JSON.parse(readFileSync5(join6(log, "tags.json"), "utf8"));
  if (log && existsSync2(join6(log, "commits.jsonl"))) {
    const lines = readFileSync5(join6(log, "commits.jsonl"), "utf8").trim().split("\n").filter(Boolean);
    for (const l of lines) {
      const c = JSON.parse(l);
      commits.push(c);
      verified.add(c.oid);
      oid2 = c.oid;
    }
  }
  const save = () => {
    if (!log) return;
    mkdirSync2(log, { recursive: true });
    writeFileSync3(join6(log, "tags.json"), JSON.stringify(tags, null, 2) + "\n");
  };
  return {
    repository: `local:${root}`,
    root,
    commits,
    tags: () => ({ ...tags }),
    async state() {
      return { oid: oid2, paths: walk(root) };
    },
    async read(path2) {
      const p = join6(root, ...path2.split("/"));
      return existsSync2(p) ? readFileSync5(p) : null;
    },
    async variable(name) {
      return variables[name] ?? null;
    },
    // A local hub has one state: the ref is ignored.
    async dir(path2) {
      const files = /* @__PURE__ */ new Map();
      for (const p of walk(join6(root, ...path2.split("/")))) files.set(p, readFileSync5(join6(root, ...path2.split("/"), p)));
      return files;
    },
    async commit(message2, changes, expected) {
      if (expected !== void 0 && expected !== oid2) throw new HubStale(`${root}: main moved`);
      const h = createHash3("sha256").update(oid2).update(message2);
      for (const [path2, bytes] of [...changes].sort(([a], [b]) => a < b ? -1 : 1)) {
        const p = join6(root, ...path2.split("/"));
        h.update(path2).update(bytes === null ? "\0" : bytes);
        if (bytes === null) {
          rmSync3(p, { force: true });
          let dir = dirname2(p);
          for (let depth = path2.split("/").length - 1; depth > 0; depth--) {
            if (!existsSync2(dir) || readdirSync3(dir).length) break;
            rmdirSync(dir);
            dir = dirname2(dir);
          }
        } else {
          mkdirSync2(dirname2(p), { recursive: true });
          writeFileSync3(p, bytes);
        }
      }
      oid2 = h.digest("hex").slice(0, 40);
      const entry = { oid: oid2, message: message2, paths: [...changes.keys()].sort() };
      commits.push(entry);
      verified.add(oid2);
      if (log) {
        mkdirSync2(log, { recursive: true });
        appendFileSync2(join6(log, "commits.jsonl"), JSON.stringify(entry) + "\n");
      }
      return { oid: oid2 };
    },
    async tag(name) {
      return tags[name] ?? null;
    },
    async createTag(name, at) {
      if (tags[name]) return false;
      tags[name] = at;
      save();
      return true;
    },
    async verified(at) {
      return verified.has(at);
    },
    async lastCommit(path2) {
      for (let i = commits.length - 1; i >= 0; i--) if (commits[i].paths.includes(path2)) return commits[i].oid;
      return null;
    }
  };
}

// schema/ownership.mjs
var FILE = "ownership.yml";
var NAME2 = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var isName = (s) => NAME2.test(s) && s.length <= 64 && !/^\d+$/.test(s);
var LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var ID = /^[1-9][0-9]*$/;
var LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/;
var EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`;
var MISSING = `${FILE} is missing; every showcase holds its names in it`;
var isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s));
var before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0;
function parse(text) {
  const names2 = /* @__PURE__ */ new Map();
  if (text === "") return { names: names2 };
  const lines = text.split("\n");
  const tail = lines.pop();
  if (tail !== "") lines.push(null);
  let last = null;
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const m = lines[i] === null ? null : LINE.exec(lines[i]);
    if (!m || !isName(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { error: `${FILE}:${n}: ${EXPECTED}` };
    const [, name, id, label] = m;
    if (names2.has(name)) return { error: `${FILE}:${n}: ${name} appears twice` };
    if (last !== null && !before(last, name)) return { error: `${FILE}:${n}: ${name} is out of order; lines are sorted by name` };
    names2.set(name, { id: Number(id), label });
    last = name;
  }
  return { names: names2 };
}
var line = (name, { id, label }) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`;
function serialize(names2) {
  const sorted = [...names2].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return sorted.map(([name, v]) => `${line(name, v)}
`).join("");
}
var heldBy = (name, { id, label }) => `${name} is held by ${label} (repository ${id}) in ${FILE}; choose another name, or a maintainer moves the line`;
function recordProblem(names2, name, id) {
  const owner = names2.get(name);
  if (!owner) return `${name} has records but no line in ${FILE}`;
  if (owner.id !== id) return `repository ${id} does not hold ${name}; ${FILE} gives it to ${owner.label} (${owner.id})`;
  return null;
}

// scripts/ownership.mjs
var object = (bytes) => {
  try {
    const v = JSON.parse(bytes.toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
async function recordsOf(hub, tool, paths) {
  const ids = [];
  const files = [`catalog/${tool}/index.json`, ...paths.filter((p) => p.startsWith(`history/${tool}/`)).sort()];
  for (const p of files) {
    const bytes = await hub.read(p);
    if (!bytes) continue;
    const v = p.endsWith(".json") ? object(bytes) : null;
    if (!v || !Number.isSafeInteger(v.repository_id) || v.repository_id < 1) return { ids, unreadable: p };
    ids.push([p, v.repository_id]);
  }
  return { ids, unreadable: null };
}
async function holdsMore(hub, tool, paths) {
  const held = paths.filter((x) => x.startsWith(`catalog/${tool}/`) || x.startsWith(`${PLUGINS}/${tool}/`)).sort();
  if (held.length) return held[0];
  const market = await hub.read(MARKETPLACE);
  if (!market) return null;
  const m = object(market);
  if (!m) return `an unreadable ${MARKETPLACE}`;
  return (Array.isArray(m.plugins) ? m.plugins : []).some((e) => e?.name === tool) ? `an entry ${tool} of ${MARKETPLACE}` : null;
}
async function readNames(hub) {
  const bytes = await hub.read(FILE);
  if (!bytes) return { problem: MISSING };
  const { names: names2, error } = parse(bytes.toString("utf8"));
  return error ? { problem: error } : { names: names2 };
}
async function ownershipFor(hub, tool, repo, paths) {
  const read = await readNames(hub);
  if (read.problem) return { problem: read.problem };
  const { names: names2 } = read;
  const own = names2.get(tool);
  if (own && own.id !== repo.id) return { problem: heldBy(tool, own) };
  const { ids, unreadable } = await recordsOf(hub, tool, paths);
  if (unreadable) return { problem: `${unreadable}: no repository id can be read from it; the records of ${tool} are not readable: a maintainer repairs or removes them, then publish again` };
  if (own) {
    for (const [p, id] of ids) {
      const wrong = recordProblem(names2, tool, id);
      if (wrong) return { problem: `${p}: ${wrong}; the showcase is inconsistent: a maintainer fixes the record or the line, then publish again` };
    }
    if (own.label === repo.full_name) return { change: null, notice: null };
    names2.set(tool, { id: repo.id, label: repo.full_name });
    return { change: Buffer.from(serialize(names2)), notice: `${FILE}: the line of ${tool} names ${own.label}; this publication writes ${repo.full_name}, the owner/repo of repository ${repo.id} now` };
  }
  const other = ids.find(([, id]) => id !== repo.id);
  if (other) return { problem: `${other[0]}: repository ${other[1]} holds records of ${tool}, and ${FILE} has no line of ${tool}; the showcase is inconsistent: a maintainer adds the line of ${tool} or removes the records, then publish again` };
  if (!ids.length) {
    const held = await holdsMore(hub, tool, paths);
    if (held) return { problem: `${tool} has records but no line in ${FILE} (${held}), and no record of ${tool} gives its repository id; the showcase is inconsistent: a maintainer adds the line of ${tool} or removes the records, then publish again` };
  }
  names2.set(tool, { id: repo.id, label: repo.full_name });
  return { change: Buffer.from(serialize(names2)), notice: `${FILE}: ${tool} is claimed for ${repo.full_name} (repository ${repo.id}) by this publication` };
}

// scripts/record.mjs
var PLATFORMS = ["macos", "linux", "windows"];
var NAME3 = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var AXES = /^(kind|theme|family|series|status)--/;
var WS2 = /[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u;
var CONTROL = /[\p{Cc}\u2028\u2029]/u;
var OTHER_WS = /[\u0009-\u000d\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u;
function isLine2(s) {
  if (typeof s !== "string" || s === "") return false;
  if (WS2.test([...s][0]) || WS2.test([...s].at(-1))) return false;
  return !s.includes("  ") && !CONTROL.test(s) && !OTHER_WS.test(s);
}
var runes = (s) => [...s].length;
function skillMeta(files, index) {
  const text = files.get("SKILL.md");
  const fm = parseFrontmatter(text.toString("utf8")).data;
  const meta = fm.metadata || {};
  const warnings = [];
  let summary = null;
  if (meta.summary !== void 0) {
    if (isLine2(meta.summary) && runes(meta.summary) <= 160) summary = meta.summary;
    else warnings.push({ field: `skills[${index}].summary`, class: "form-error", code: "summary", detail: "metadata.summary must be one line of at most 160 characters" });
  } else {
    warnings.push({ field: `skills[${index}].summary`, class: "warning", code: "no-summary", detail: "SKILL.md has no metadata.summary" });
  }
  let platforms = null;
  if (meta.platforms !== void 0) {
    const list = parsePlatforms(meta.platforms);
    if (list) platforms = list;
    else warnings.push({ field: `skills[${index}].platforms`, class: "form-error", code: "platforms", detail: `metadata.platforms must name ${PLATFORMS.join(", ")}, separated by spaces` });
  } else {
    warnings.push({ field: `skills[${index}].platforms`, class: "warning", code: "no-platforms", detail: "SKILL.md has no metadata.platforms; the hub shows none for this skill" });
  }
  return {
    description: fm.description,
    summary,
    platforms,
    range: meta["tool-version-range"],
    version: meta.version,
    warnings
  };
}
function parsePlatforms(value) {
  if (typeof value !== "string") return null;
  const list = value.split(/[ \t\n]+/).filter(Boolean);
  if (!list.length || list.some((p) => !PLATFORMS.includes(p)) || new Set(list).size !== list.length) return null;
  return list;
}
function channelEnv(env, args) {
  if (Object.hasOwn(env, "EXTRA_SKILLS")) throw new Error("EXTRA_SKILLS was removed; set SKILLS instead");
  if (!args.length) return env;
  const [flag, inline] = args[0].split(/=(.*)/s);
  if (flag !== "--skills") throw new Error(`unknown option ${flag}`);
  const skills = inline ?? args[1];
  if (!skills?.trim() || args.length !== (inline === void 0 ? 2 : 1)) throw new Error("pass --skills once with the complete ordered list");
  return { ...env, SKILLS: skills };
}
function parseInputs(tool, inputs) {
  const warnings = [];
  const errors = [];
  if (Object.hasOwn(inputs, "extraSkills") || Object.hasOwn(inputs, "extra-skills")) {
    errors.push("extra-skills was removed; pass the complete ordered list in skills");
  }
  if (inputs.skills !== void 0 && typeof inputs.skills !== "string") errors.push("skills: expected a list of names separated by whitespace");
  const value = typeof inputs.skills === "string" ? inputs.skills.trim() : "";
  const names2 = value ? value.split(/\s+/) : [tool];
  if (!isSkillName(tool)) errors.push(`tool: ${tool} is not a skill name (kebab-case, at most 64 characters, not only digits)`);
  const seen = /* @__PURE__ */ new Set();
  for (const name of names2) {
    if (!isSkillName(name)) errors.push(`skills: ${name} is not a skill name (kebab-case, at most 64 characters, not only digits)`);
    else if (seen.has(name)) errors.push(`skills: ${name} twice`);
    seen.add(name);
  }
  let platforms = null;
  if ((inputs.platforms || "").trim()) {
    platforms = parsePlatforms(inputs.platforms.trim());
    if (!platforms) warnings.push({ field: "platforms", class: "form-error", code: "platforms", detail: `input platforms must name ${PLATFORMS.join(", ")}, separated by spaces` });
  }
  let guide = null;
  if ((inputs.guide || "").trim()) {
    const g = inputs.guide.trim();
    if (isHttpsURL(g)) guide = g;
    else warnings.push({ field: "guide", class: "form-error", code: "guide", detail: "input guide must be an https URL" });
  }
  const bool = (name, value2) => {
    const v = (value2 ?? "").trim() || "false";
    if (v === "true" || v === "false") return v === "true";
    warnings.push({ field: `surface.${name}`, class: "form-error", code: name, detail: `input ${name} must be true or false` });
    return false;
  };
  const embedded = bool("embedded", inputs.embedded);
  const mcp = bool("mcp", inputs.mcp);
  let binary = null;
  if (embedded) {
    const b = (inputs.binary || "").trim() || tool;
    if (NAME3.test(b) && b.length <= 64) binary = b;
    else {
      warnings.push({ field: "surface.binary", class: "form-error", code: "binary", detail: "input binary must be a command name" });
      binary = tool;
    }
  }
  const surface = { embedded, binary, mcp };
  const agents = inputs.binaryAgents ?? "";
  if (typeof agents !== "string") errors.push("binary-agents: expected a space-separated list");
  else if (agents.trim()) {
    const list = agents.trim().split(/\s+/);
    if (!embedded) errors.push("binary-agents requires embedded: true");
    else if (warnings.some((w) => w.field === "surface.binary")) errors.push("binary-agents requires a valid binary");
    else if (list.some((a) => !["antigravity", "codex", "claude-code"].includes(a)) || new Set(list).size !== list.length) {
      errors.push("binary-agents: list antigravity, codex or claude-code at most once each");
    } else surface.agents = list;
  }
  return { names: names2, platforms, surface, guide, warnings, errors };
}
var URL_RE = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
var isHttpsURL = (s) => typeof s === "string" && URL_RE.test(s);
function assemble({ profile, writtenBy, tool, core, neighbors = [], skills, range, platforms, surface, guide, digest }) {
  const { project, ...top } = core;
  return {
    schema: CONTRACT,
    type: TYPE,
    profile,
    repository_id: top.repository_id,
    repository: top.repository,
    tag: top.tag,
    sha: top.sha,
    published_at: top.published_at,
    slogan: top.slogan,
    links: top.links,
    written_by: writtenBy,
    project: { name: tool, ...project },
    neighbors,
    thumb: top.thumb ?? null,
    skills,
    tool_version_range: range,
    platforms: profile === "derived" ? null : platforms,
    surface: profile === "derived" ? null : surface,
    guide: profile === "derived" ? null : guide,
    digest
  };
}
var keywords = (topics) => (topics || []).filter((t) => !AXES.test(t));
function pluginJSON({ tool, version, description, record, topics }) {
  const owner = record.repository.split("/")[0];
  return {
    name: tool,
    version,
    description,
    author: { name: owner, url: `https://github.com/${owner}` },
    ...record.project.url ? { homepage: record.project.url } : {},
    repository: `https://github.com/${record.repository}`,
    ...record.project.license ? { license: record.project.license } : {},
    keywords: keywords(topics)
  };
}
function marketplaceWith(marketplace, tool, description) {
  const entry = { name: tool, description, source: `./plugins/${tool}` };
  const plugins = [...marketplace.plugins || []];
  const i = plugins.findIndex((p) => p.name === tool);
  if (i >= 0) plugins[i] = entry;
  else plugins.push(entry);
  return { ...marketplace, plugins };
}
function formatRecord(value) {
  return JSON.stringify(value, null, 2) + "\n";
}
var historyPath = (tool, tag) => `history/${tool}/${tag}.json`;
function historyOf(record, { listedAt = null, notes = null, ref = null } = {}) {
  return {
    schema: CONTRACT,
    type: TYPE,
    profile: record.profile,
    repository_id: record.repository_id,
    tag: record.tag,
    sha: record.sha,
    published_at: record.published_at,
    listed_at: listedAt,
    slogan: record.slogan,
    links: { release: record.links.release },
    notes,
    written_by: record.written_by,
    ref,
    skills: record.skills.map((s) => s.name),
    tool_version_range: record.tool_version_range ?? null
  };
}
function notesOf(record) {
  const c = (record.neighbors || []).find((n) => n?.type === "changelog" && typeof n.notes === "string");
  if (!c) return null;
  const slogan2 = isLine2(c.slogan) && runes(c.slogan) <= 48 ? c.slogan : null;
  return { url: c.notes, slogan: slogan2 };
}
var NeighborsError = class extends Error {
};
function neighborsOf(raw, { showcase, vet: vet2 = null } = {}) {
  const notes = [];
  if (raw === void 0 || raw === null || typeof raw === "string" && raw.trim() === "") {
    notes.push("input links is empty: the card has no neighbours");
    return { neighbors: [], notes };
  }
  let links = raw;
  if (typeof raw === "string") {
    try {
      links = JSON.parse(raw);
    } catch {
      throw new NeighborsError("links: not JSON; it is the array of the links of the other channels, as `jq -s '.' .hub-links/*.json` gives it");
    }
  }
  if (!Array.isArray(links)) throw new NeighborsError("links: not a JSON array; it is the array of the links of the other channels, as `jq -s '.' .hub-links/*.json` gives it");
  const own = typeof showcase === "string" ? showcase.toLowerCase() : null;
  const neighbors = [];
  const seen = /* @__PURE__ */ new Map();
  for (const [i, l] of links.entries()) {
    if (!l || typeof l !== "object" || Array.isArray(l)) throw new NeighborsError(`links[${i}]: not a JSON object`);
    if (own && typeof l.showcase === "string" && l.showcase.toLowerCase() === own) {
      notes.push(`links[${i}]: the link to ${l.showcase} itself: dropped`);
      continue;
    }
    neighbors.push([i, l]);
  }
  if (vet2 && neighbors.length) {
    const problems = vet2("#Neighbors", neighbors.map(([, l]) => l));
    if (problems.length) throw new NeighborsError(`links: not the links of contract ${CONTRACT} (#Neighbor of schema/hugs/core.cue):
${problems.join("\n")}`);
  }
  for (const [i, l] of neighbors) {
    const pair = `${l.type} ${String(l.showcase).toLowerCase()}`;
    if (seen.has(pair)) throw new NeighborsError(`links[${i}]: a second link of type ${l.type} to ${l.showcase}, after links[${seen.get(pair)}]; one channel to a showcase gives one link`);
    seen.set(pair, i);
  }
  return { neighbors: neighbors.map(([, l]) => l), notes };
}

// scripts/source.mjs
import { existsSync as existsSync3, readFileSync as readFileSync6, readdirSync as readdirSync4, statSync as statSync2 } from "node:fs";
import { join as join7, posix as posix2 } from "node:path";
var SourceError = class extends Error {
};
var fail = (message2) => {
  throw new SourceError(message2);
};
function checkEntry(path2, rel, kind) {
  if (kind === "link") fail(`${path2}: symbolic links are not allowed in a skill`);
  if (rel.split("/").some((part) => part.startsWith("."))) fail(`${path2}: dotfiles are not allowed in a skill`);
  if (kind !== "file" && kind !== "dir") fail(`${path2}: ${kind} entries (submodules) are not allowed in a skill`);
}
function githubSource(rest, repository, raw = null) {
  let name = typeof repository === "string" && repository.includes("/") ? repository : null;
  const byId = name ? null : String(repository);
  const repoPath = async () => {
    if (!name) name = (await source.repo()).full_name;
    return `/repos/${name}`;
  };
  const pages = async (path2) => {
    const all = [];
    for (let page = 1; ; page++) {
      const list = await rest("GET", `${path2}?per_page=100&page=${page}`) || [];
      all.push(...list);
      if (list.length < 100) return all;
    }
  };
  const source = {
    guide: (commit) => remoteGuide(rest, name, commit),
    async repo() {
      const r = await rest("GET", byId && !name ? `/repositories/${byId}` : `/repos/${name}`);
      if (!r) fail(`${repository}: repository not found`);
      if (r.private) fail(`${r.full_name}: the repository is private`);
      name = r.full_name;
      return r;
    },
    async resolveTag(tag) {
      const base = await repoPath();
      const ref = await rest("GET", `${base}/git/ref/tags/${encodeURIComponent(tag)}`);
      if (!ref) return null;
      if (ref.object.type !== "tag") return { commit: ref.object.sha, annotated: false, verified: false, reason: "lightweight" };
      const obj = await rest("GET", `${base}/git/tags/${ref.object.sha}`);
      if (obj.object.type !== "commit") fail(`${tag}: must point at a commit`);
      return {
        commit: obj.object.sha,
        annotated: true,
        verified: Boolean(obj.verification?.verified),
        reason: obj.verification?.reason || "unsigned"
      };
    },
    async release(tag) {
      return rest("GET", `${await repoPath()}/releases/tags/${encodeURIComponent(tag)}`);
    },
    async tags() {
      return (await pages(`${await repoPath()}/tags`)).map((t) => t.name);
    },
    async releases() {
      return (await pages(`${await repoPath()}/releases`)).map((r) => ({ tag_name: r.tag_name, draft: Boolean(r.draft), prerelease: Boolean(r.prerelease) }));
    },
    async file(path2, ref) {
      const url = `${await repoPath()}/contents/${path2}?ref=${encodeURIComponent(ref)}`;
      if (raw) return raw(url);
      const res = await rest("GET", url);
      if (!res || Array.isArray(res) || res.type !== "file") return null;
      if (res.encoding === "none" || res.content === "" && res.size > 0) return decode((await rest("GET", `${await repoPath()}/git/blobs/${res.sha}`)).content);
      return decode(res.content);
    },
    async dir(path2, ref) {
      const base = await repoPath();
      const tree = await rest("GET", `${base}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
      if (!tree) fail(`${name}@${ref}: no such ref`);
      if (tree.truncated) fail(`${name}@${ref}: tree is too large to read`);
      const prefix = `${path2}/`;
      const files = /* @__PURE__ */ new Map();
      for (const entry of tree.tree) {
        if (!entry.path.startsWith(prefix)) continue;
        const rel = entry.path.slice(prefix.length);
        const kind = entry.mode === "120000" ? "link" : entry.type === "tree" ? "dir" : entry.type === "blob" ? "file" : entry.type;
        checkEntry(entry.path, rel, kind);
        if (kind === "dir") continue;
        const blob = await rest("GET", `${base}/git/blobs/${entry.sha}`);
        files.set(rel, decode(blob.content));
      }
      return files;
    }
  };
  return source;
}
function readTree(dir, prefix = "") {
  const files = /* @__PURE__ */ new Map();
  if (!existsSync3(dir)) return files;
  for (const entry of readdirSync4(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const path2 = join7(dir, entry.name);
    const kind = entry.isSymbolicLink() ? "link" : entry.isDirectory() ? "dir" : entry.isFile() ? "file" : "other";
    checkEntry(path2, rel, kind);
    if (kind === "dir") for (const [k, v] of readTree(path2, rel)) files.set(k, v);
    else files.set(rel, readFileSync6(path2));
  }
  return files;
}
var SNAPSHOT_FILES = {
  "README.md": "README.md",
  "docs/public/thumb.png": "thumb.png",
  "docs/public/icon.svg": "icon.svg"
};
var readJSONFile = (path2) => JSON.parse(readFileSync6(path2, "utf8"));
function snapshotSource(root, { skills = null, overlay = null, thumb: thumb2 = null, files = {} } = {}) {
  const main9 = readJSONFile(join7(root, "release.json"));
  const shaOf = (dir) => {
    const rel = existsSync3(join7(dir, "release.json")) ? readJSONFile(join7(dir, "release.json")) : null;
    const files2 = existsSync3(join7(dir, "files.json")) ? readJSONFile(join7(dir, "files.json")) : {};
    return rel?.sha || files2.ref_sha || null;
  };
  const dirs2 = [root, join7(root, "head"), ...existsSync3(join7(root, "tags")) ? readdirSync4(join7(root, "tags")).map((t) => join7(root, "tags", t)) : []];
  const variant = (ref) => {
    if (ref && /^[0-9a-f]{40}$/.test(ref)) return dirs2.find((d) => existsSync3(d) && shaOf(d) === ref) || null;
    if (ref && main9 && main9.tag_name === ref) return root;
    if (ref && existsSync3(join7(root, "tags", ref.replace(/\//g, "__"), "release.json"))) return join7(root, "tags", ref.replace(/\//g, "__"));
    if (ref === "HEAD" || ref === null) return existsSync3(join7(root, "head")) ? join7(root, "head") : root;
    return null;
  };
  const releaseAt = (ref) => {
    const v = variant(ref);
    return v ? readJSONFile(join7(v, "release.json")) : null;
  };
  return {
    previewGuide: () => workingGuide(variant(null)),
    guide(ref) {
      const dir = variant(ref);
      if (!dir) fail("No snapshot for the project declaration");
      return workingGuide(dir);
    },
    async repo() {
      const r = readJSONFile(join7(root, "repo.json"));
      if (r.private) fail(`${r.full_name}: the repository is private`);
      return overlay ? { ...r, topics: [...r.topics || [], ...overlay.filter((t) => !(r.topics || []).includes(t))] } : r;
    },
    async resolveTag(tag) {
      const rel = releaseAt(tag);
      if (!rel || rel.tag_name !== tag) {
        const names2 = existsSync3(join7(root, "tags.json")) ? readJSONFile(join7(root, "tags.json")).names : [];
        if (names2.includes(tag)) fail(`${tag}: the snapshot holds no commit of this tag`);
        return null;
      }
      const annotated = rel.tag_object === "annotated";
      return { commit: rel.sha, annotated, verified: annotated, reason: annotated ? "valid" : "lightweight" };
    },
    async release(tag) {
      const rel = releaseAt(tag);
      if (!rel || rel.tag_name !== tag || rel.published_at === null) return null;
      return { tag_name: rel.tag_name, name: rel.name, published_at: rel.published_at, prerelease: rel.prerelease, draft: false };
    },
    async tags() {
      return existsSync3(join7(root, "tags.json")) ? readJSONFile(join7(root, "tags.json")).names : [];
    },
    // releases are the published releases the snapshot holds: its main one
    // and those of tags/.
    async releases() {
      const list = [];
      for (const d of dirs2) {
        if (d === join7(root, "head") || !existsSync3(join7(d, "release.json"))) continue;
        const rel = readJSONFile(join7(d, "release.json"));
        if (rel?.tag_name && rel.published_at !== null && rel.published_at !== void 0) list.push({ tag_name: rel.tag_name, draft: false, prerelease: Boolean(rel.prerelease) });
      }
      return list;
    },
    async file(path2, ref) {
      if (path2 === "docs/public/thumb.png" && thumb2) return readFileSync6(thumb2);
      if (files[path2]) return readFileSync6(files[path2]);
      const v = variant(ref);
      const name = SNAPSHOT_FILES[path2];
      if (!v || !name) return null;
      return existsSync3(join7(v, name)) ? readFileSync6(join7(v, name)) : null;
    },
    async dir(path2) {
      const m = /^skills\/([^/]+)$/.exec(path2);
      if (!m || !skills) return /* @__PURE__ */ new Map();
      return readTree(join7(skills, m[1]));
    }
  };
}
function snapshotIndex(dir) {
  const byId = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const name of readdirSync4(dir)) {
    const repo = join7(dir, name, "repo.json");
    if (!existsSync3(repo)) continue;
    const r = readJSONFile(repo);
    byId.set(String(r.id), join7(dir, name));
    byName.set(r.full_name.toLowerCase(), join7(dir, name));
  }
  return { byId, byName };
}
var joinPosix = posix2.join;

// scripts/publish.mjs
var ATTEMPTS = 5;
var GATE = "PUB_SKILLS";
var PublishError = class extends Error {
};
function fail2(message2) {
  throw new PublishError(message2);
}
var sleep = (ms) => new Promise((resolve5) => setTimeout(resolve5, ms));
var GATE_FORM = '{"<repository id>": "owner/repo"}';
var GATE_KEY = /^[1-9][0-9]*$/;
var GATE_VALUE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
function parseGate(raw, name = GATE) {
  if (raw === null || raw === void 0 || raw === "") fail2(`${name}: the hub has no such variable`);
  let gate;
  try {
    gate = JSON.parse(raw);
  } catch {
    fail2(`${name}: not JSON`);
  }
  if (!gate || typeof gate !== "object" || Array.isArray(gate)) fail2(`${name}: not a JSON object`);
  for (const [k, v] of Object.entries(gate)) {
    if (!GATE_KEY.test(k) || !Number.isSafeInteger(Number(k))) fail2(`${name}: a key is not a repository id; the gate is ${GATE_FORM}`);
    if (typeof v !== "string" || !GATE_VALUE.test(v)) fail2(`${name}: a value is not an owner/repo string; the gate is ${GATE_FORM}`);
  }
  return gate;
}
function admits(gate, repo) {
  const key = String(repo.id);
  if (!Object.hasOwn(gate, key)) return { admitted: false, renamed: false };
  return { admitted: true, renamed: gate[key].toLowerCase() !== String(repo.full_name).toLowerCase() };
}
var remote = (hub) => typeof hub === "string" && hub.includes("/") && !hub.startsWith("local:");
function renamedNotice(hub, repo, name = GATE) {
  return `${name}: the value of the key of ${repo.full_name} is not its owner/repo (renamed or moved?); the id admits it and the value decides nothing${remote(hub) ? `; an owner may update it: ${admission(hub, repo.full_name)}` : ""}`;
}
function renamedWarning(hub, repo) {
  return warning2(renamedNotice(hub, repo), { title: GATE, command: remote(hub) ? admission(hub, repo.full_name) : void 0 });
}
function gateRefusal(hub, repo, raw) {
  if (raw === null || raw === void 0 || raw === "") {
    const how2 = remote(hub) ? `; an owner of the organization of ${hub} shares it with the showcase: ${sharing(hub)}; or, when the organization has none, creates it with the admission of ${repo.full_name}: ${admission(hub, repo.full_name)}` : "";
    return `${GATE}: the hub has no such variable${how2}`;
  }
  const how = remote(hub) ? `; an owner of the organization of ${hub} runs: ${admission(hub, repo.full_name)}` : "";
  return `${GATE}: ${repo.full_name} (${repo.id}) is not admitted to publish${how}`;
}
var FORM = 'type == "object" and all(to_entries[]; (.key | test("^[1-9][0-9]*$")) and (.value | type == "string"))';
var NOT_FORM = 'error("PUB_SKILLS is not in the form {\\"<repository id>\\": \\"owner/repo\\"}")';
function admission(hub, repository) {
  const [org, name] = hub.split("/");
  const api = `orgs/${org}/actions/variables/${GATE}`;
  return `id=$(gh api repos/${repository} -q .id) && if cur=$(gh variable get ${GATE} --org ${org} 2>/dev/null); then v=$(printf '%s' "$cur" | jq -ce --arg id "$id" --arg r ${repository} 'if ${FORM} then . + {($id): $r} else ${NOT_FORM} end') && gh api -X PATCH ${api} -f value="$v" >/dev/null; else gh api ${api} 2>&1 >/dev/null | grep -q 'HTTP 404' && v=$(jq -nc --arg id "$id" --arg r ${repository} '{($id): $r}') && gh variable set ${GATE} --org ${org} --visibility selected --repos ${name} --body "$v"; fi && gh variable get ${GATE} --org ${org} | jq -e --arg id "$id" '.[$id] != null' >/dev/null`;
}
function sharing(hub) {
  const org = hub.split("/")[0];
  return `gh api -X PUT orgs/${org}/actions/variables/${GATE}/repositories/$(gh api repos/${hub} -q .id)`;
}
function releaseOf(tag, commit, release, annotated) {
  return {
    tag_name: tag,
    name: release ? release.name : null,
    published_at: release ? release.published_at : null,
    prerelease: release ? release.prerelease : null,
    sha: commit,
    tag_object: annotated ? "annotated" : "lightweight"
  };
}
async function verifyPublication(hub, ref, release) {
  const { tool, version, repository, tag, commit, skills } = release;
  const raw = await hub.read(`${PLUGINS}/${tool}/provenance.json`, ref);
  const record = raw && JSON.parse(raw.toString("utf8"));
  if (!record) return `${ref} has no provenance for ${tool}`;
  const s = record.source;
  if (!s || typeof s.repository !== "string") return `${ref} has a provenance.json of ${tool} without its source`;
  let sameRepository = s.repository.toLowerCase() === repository.toLowerCase();
  if (!sameRepository && Number.isSafeInteger(release.repositoryId)) {
    for (const at of [ref, void 0]) {
      const held = await hub.read(`catalog/${tool}/index.json`, at);
      let id = null;
      try {
        id = held ? JSON.parse(held.toString("utf8")).repository_id : null;
      } catch {
      }
      if (id === release.repositoryId) {
        sameRepository = true;
        break;
      }
    }
  }
  if (record.version !== version || !sameRepository || s.tag !== tag || s.commit !== commit) {
    return `${ref} publishes ${s.repository}@${s.tag} (${s.commit}), not ${repository}@${tag} (${commit})`;
  }
  let recorded;
  try {
    recorded = new Map(recordedSkills(record, tool));
  } catch (err) {
    return err.message;
  }
  const names2 = (list) => [...list].join(", ");
  if (names2(recorded.keys()) !== names2(skills.map((k) => k.name))) {
    return `${ref} publishes the skills [${names2(recorded.keys())}], not [${names2(skills.map((k) => k.name))}]`;
  }
  const base = `${PLUGINS}/${tool}`;
  const files = await hub.dir(base, ref);
  const problems = [];
  checkRelease(files, base, record, () => skills[0].meta.description, problems);
  if (problems.length) return `${ref}: ${problems.join("; ")}`;
  const payloads = new Map(skills.map(({ name }) => [name, /* @__PURE__ */ new Map()]));
  for (const [path2, bytes] of files) {
    if (!path2.startsWith("skills/")) continue;
    const [, name, ...parts] = path2.split("/");
    if (!payloads.has(name) || !parts.length) return `${ref}: unexpected ${base}/${path2}`;
    payloads.get(name).set(parts.join("/"), bytes);
  }
  for (const { name, digest } of skills) {
    if (recorded.get(name).digest !== digest) return `${ref} records ${name} as ${recorded.get(name).digest}, not ${digest}`;
    const held = digestFiles(payloads.get(name));
    if (held !== digest) return `the files of ${name} at ${ref} hash to ${held}, not ${digest}`;
  }
  return null;
}
async function requireVerified(hub, oid2, wait) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (await hub.verified(oid2)) return;
    await wait(2e3 * (attempt + 1));
  }
  fail2(`${oid2} is not a verified commit; refusing to tag it`);
}
async function createTag(hub, ctag, oid2, release) {
  if (await hub.createTag(ctag, oid2)) return oid2;
  const existing = await hub.tag(ctag);
  if (existing === oid2) return oid2;
  const problem = await verifyPublication(hub, ctag, release);
  if (problem) fail2(`${ctag} was created concurrently with different content: ${problem}`);
  return existing;
}
var escape = (m) => String(m).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var SKIP = Object.freeze({ decision: "skip", changed: false, "catalog-tag": "", "catalog-commit": "", record: "", warnings: "[]", "payload-digest": "", "skills-digests": "" });
var contractOf = (cue) => {
  let bin = null;
  return async () => {
    bin ??= await cue();
    return (definition, value, name) => {
      try {
        return vetValue(bin, definition, value, name);
      } catch (err) {
        if (err instanceof CueRunError) fail2(err.message);
        throw err;
      }
    };
  };
};
async function publish(inputs, { source, hub, log = console.log, wait = sleep, publisher = PUBLISHER, now = () => /* @__PURE__ */ new Date(), cue = () => ensureCue() } = {}) {
  const { tool } = inputs;
  const dryRun = inputs.dryRun === true || inputs.dryRun === "true";
  let { tag } = inputs;
  if (!tool) fail2("tool is required");
  const showcase = inputs.catalog || hub.repository;
  const refused = showcaseProblem(await hub.read("hugs.json"), showcase);
  if (refused) fail2(refused);
  const contract = contractOf(cue);
  if (!tag) {
    tag = await latestTag(source);
    if (!tag) fail2("tag is empty and the repository has no stable vX.Y.Z release");
    log(`tag: ${tag}, the newest stable release`);
  }
  const version = tag.replace(/^v/, "");
  const parsed = parseVersion(version);
  if (!tag.startsWith("v") || !parsed) fail2(`${tag}: release tags look like vX.Y.Z`);
  if (parsed.pre.length) {
    log(`::notice::skip: ${tag} is a pre-release; the skills hub publishes stable releases only, nothing changes`);
    return { ...SKIP };
  }
  const ch = parseInputs(tool, inputs);
  if (ch.errors.length) fail2(ch.errors.join("; "));
  const names2 = ch.names;
  let nb;
  try {
    nb = neighborsOf(inputs.links, { showcase, vet: await contract() });
  } catch (err) {
    if (err instanceof NeighborsError) fail2(err.message);
    throw err;
  }
  for (const n of nb.notes) log(`::notice::${escape(n)}`);
  const repo = await source.repo();
  if (inputs.callerId && String(repo.id) !== String(inputs.callerId)) {
    fail2(`the workflow runs in repository ${inputs.callerId}, but the source is ${repo.full_name} (${repo.id})`);
  }
  const raw = await hub.variable(GATE);
  if (raw === null || raw === void 0 || raw === "") fail2(`${gateRefusal(hub.repository, repo, raw)}; then rerun the failed job`);
  const { admitted, renamed } = admits(parseGate(raw), repo);
  if (!admitted) fail2(`${gateRefusal(hub.repository, repo, raw)}; then rerun the failed job`);
  if (renamed) log(renamedWarning(hub.repository, repo));
  const early = await ownershipFor(hub, tool, repo, (await hub.state()).paths);
  if (early.problem) fail2(early.problem);
  const resolved = await source.resolveTag(tag);
  if (!resolved) fail2(`${repo.full_name}: tag ${tag} not found`);
  if (!resolved.annotated) fail2(`${tag}: lightweight tag; release tags must be annotated and signed`);
  if (!resolved.verified) fail2(`${tag}: tag signature is not verified (${resolved.reason}); release tags must be signed`);
  const commit = resolved.commit;
  if (inputs.sha && inputs.sha !== commit) fail2(`${tag} points at ${commit}, but the workflow released ${inputs.sha}`);
  const rel = await source.release(tag);
  if (!rel) fail2(`${repo.full_name}: no GitHub release for ${tag}; a skills hub publishes the files of a release`);
  if (rel.draft || rel.prerelease) {
    log(`::notice::skip: the release ${tag} is ${rel.draft ? "a draft" : "marked a pre-release"}; the skills hub publishes stable releases only, nothing changes`);
    return { ...SKIP };
  }
  const skills = [];
  for (const name of names2) {
    const path2 = `skills/${name}`;
    const files = await source.dir(path2, commit);
    if (!files.size) fail2(`${repo.full_name}@${tag}: no files under ${path2}`);
    const { errors, frontmatter } = checkSkill(tool, files, name);
    if (errors.length) fail2(`${repo.full_name}@${tag}/${path2}: ${errors.join("; ")}`);
    if (frontmatter.metadata.version !== version) fail2(`${path2}/SKILL.md metadata.version ${frontmatter.metadata.version} does not match ${tag}`);
    const digest = digestFiles(files);
    log(`${tool} ${tag}: ${path2}: ${files.size} file(s), ${digest}`);
    skills.push({ name, path: path2, files, digest, meta: skillMeta(files, skills.length) });
  }
  const readme2 = await source.file("README.md", commit);
  const thumbBytes = await source.file("docs/public/thumb.png", commit);
  const { core, diagnostics } = buildCore(
    { repo, release: releaseOf(tag, commit, rel, resolved.annotated), readme: readme2, thumb: thumbBytes, guideFile: await source.guide(commit) }
  );
  const warnings = [...diagnostics, ...ch.warnings, ...skills.flatMap((s) => s.meta.warnings)];
  const record = assemble({
    profile: "published",
    writtenBy: publisher,
    tool,
    core,
    neighbors: nb.neighbors,
    skills: skills.map((s) => ({ name: s.name, summary: s.meta.summary, platforms: s.meta.platforms })),
    range: skills[0].meta.range,
    platforms: ch.platforms,
    surface: ch.surface,
    guide: ch.guide,
    digest: skills[0].digest
  });
  const vet2 = await contract();
  const wrong = vet2("#SkillsRecord", record, "index.json");
  if (wrong.length) fail2(`the card of ${tool} ${tag} does not pass #SkillsRecord of the contract; nothing is written:
${wrong.join("\n")}`);
  for (const w of warnings) log(warning2(`${w.field}: ${w.class}${w.detail ? `: ${w.detail}` : ` (${w.code})`}`));
  const ctag = catalogTag(tool, version);
  const base = { tool, version, repository: repo.full_name, tag, commit };
  const release = { ...base, skills, repositoryId: repo.id };
  const notes = notesOf(record);
  const outputs2 = {
    "catalog-tag": ctag,
    record: JSON.stringify(record),
    warnings: JSON.stringify(warnings.map(({ field, class: cls, code, detail }) => ({ field, class: cls, code, ...detail ? { detail } : {} }))),
    "payload-digest": skills[0].digest,
    "skills-digests": JSON.stringify(Object.fromEntries(skills.map((k) => [k.name, k.digest])))
  };
  const hpath = historyPath(tool, tag);
  const historyFor = async (listedAt) => {
    const held = readJSONBytes(await hub.read(hpath));
    if (held && held.sha !== commit) fail2(`${hpath} records ${tag} at ${held.sha}, not ${commit}; a version keeps its commit`);
    if (held && held.repository_id !== record.repository_id) fail2(`${hpath} belongs to repository ${held.repository_id}, not ${record.repository_id}`);
    const listed = held ? held.listed_at ?? null : listedAt;
    const file2 = historyOf(record, { listedAt: listed, notes, ref: ctag });
    const wrong2 = vet2("#SkillsVersion", file2, `${tag}.json`);
    if (wrong2.length) fail2(`${hpath} does not pass #SkillsVersion of the contract; nothing is written:
${wrong2.join("\n")}`);
    return Buffer.from(formatRecord(file2));
  };
  const sameBytes = (a, b) => a === null && b === null || a !== null && b !== null && a.equals(b);
  const DRY = "dry-run";
  const plan = (message2, changes) => {
    log(`dry run: would commit to ${hub.repository || "the hub"}:
${message2.replace(/^/gm, "  | ")}`);
    for (const [p, b] of changes) log(`  ${b === null ? "delete" : "write"} ${p}`);
  };
  const commitIfChanged = async (message2, changes, state) => {
    for (const [p, b] of [...changes]) if (sameBytes(b, await hub.read(p))) changes.delete(p);
    if (!changes.size) return null;
    if (dryRun) {
      plan(message2, changes);
      return DRY;
    }
    const created = await hub.commit(message2, changes, state.oid);
    await requireVerified(hub, created.oid, wait);
    return created.oid;
  };
  const committed = (oid2) => oid2 && oid2 !== DRY ? oid2 : "";
  const recordFiles = async (market, state, listedAt) => {
    const changes = /* @__PURE__ */ new Map();
    const root = `${PLUGINS}/${tool}`;
    const description = skills[0].meta.description;
    const manifest = Buffer.from(formatJSON(pluginJSON({ tool, version, description, record, topics: repo.topics })));
    changes.set(`${root}/${NATIVE}`, manifest);
    changes.set(`${root}/${CLAUDE}`, manifest);
    changes.set(MARKETPLACE, Buffer.from(formatJSON(marketplaceWith(market, tool, description))));
    changes.set(`catalog/${tool}/index.json`, Buffer.from(formatRecord(record)));
    if (record.thumb) changes.set(`catalog/${tool}/thumb.png`, thumbBytes);
    for (const p of state.paths) if (p.startsWith(`catalog/${tool}/`) && !changes.has(p)) changes.set(p, null);
    changes.set(hpath, await historyFor(listedAt));
    return changes;
  };
  const readMarket = async () => {
    const raw2 = await hub.read(MARKETPLACE);
    if (!raw2) fail2(`${MARKETPLACE}: missing in the hub; its header is the catalog's`);
    return JSON.parse(raw2.toString("utf8"));
  };
  const sourceLine = `Source: ${repo.full_name}@${commit} (${tag})`;
  const retry = (err, attempt) => {
    if (!(err instanceof HubStale) || attempt >= ATTEMPTS) throw err;
    log(`main moved while publishing (attempt ${attempt}); retrying`);
  };
  for (let attempt = 1; ; attempt++) {
    const state = await hub.state();
    const owner = await ownershipFor(hub, tool, repo, state.paths);
    if (owner.problem) fail2(owner.problem);
    const claim = (changes) => {
      if (owner.change) changes.set(FILE, owner.change);
      return changes;
    };
    const told = (oid2) => {
      if (oid2 && owner.change && owner.notice) log(`::notice::${escape(dryRun ? `dry run: ${owner.notice}` : owner.notice)}`);
    };
    const current = await hub.read(`${PLUGINS}/${tool}/provenance.json`);
    const prov = current && JSON.parse(current.toString("utf8"));
    if (prov && !parseVersion(prov.version || "")) fail2(`${PLUGINS}/${tool}/provenance.json on main has an invalid version`);
    const order = prov ? compareVersions(version, prov.version) : 1;
    const tagged = await hub.tag(ctag);
    if (tagged) {
      const problem = await verifyPublication(hub, ctag, release);
      if (problem) fail2(`${ctag} already exists with different content (${problem}); a published release is frozen, ship a new version`);
    }
    try {
      if (order < 0) {
        if (!tagged) fail2(`${tool} ${version} is older than ${prov.version} on main and the hub has no ${ctag}: the hub holds no artifact of that version; a history file needs one`);
        const changes2 = claim(/* @__PURE__ */ new Map([[hpath, await historyFor(tagged ? null : utcNow(now))]]));
        const oid3 = await commitIfChanged(`chore(${tool}): history ${tag}

${sourceLine}
Published-by: ${publisher}`, changes2, state);
        told(oid3);
        log(oid3 ? `${oid3 === DRY ? "would write" : "wrote"} ${hpath}; ${tool} ${prov.version} stays the current version` : `${hpath} is up to date`);
        return { decision: "history", changed: Boolean(committed(oid3)), ...outputs2, "catalog-commit": committed(oid3) };
      }
      if (order === 0) {
        const problem = await verifyPublication(hub, state.oid, release);
        if (problem) fail2(`${tool} ${version} is on main with different content: ${problem}; a published release is frozen, ship a new version`);
        if (!tagged) {
          const oid4 = await hub.lastCommit(`${PLUGINS}/${tool}/provenance.json`, state.oid) || state.oid;
          if (dryRun) log(`dry run: ${tool} ${version} is on main without ${ctag}; would tag ${oid4}`);
          else {
            log(`${tool} ${version} is on main without ${ctag}; tagging ${oid4}`);
            await requireVerified(hub, oid4, wait);
            await createTag(hub, ctag, oid4, release);
          }
        }
        const changes2 = claim(await recordFiles(await readMarket(), state, tagged ? null : utcNow(now)));
        const oid3 = await commitIfChanged(`chore(${tool}): publish ${tag} again

${sourceLine}
Published-by: ${publisher}`, changes2, state);
        told(oid3);
        log(oid3 ? `${tool} ${tag}: the record is ${oid3 === DRY ? "to be written again" : `written again (${oid3})`}; the artifact and ${ctag} stay` : `${ctag} is already published; the record is up to date`);
        return { decision: oid3 ? "publish" : "unchanged", changed: Boolean(committed(oid3)), ...outputs2, "catalog-commit": committed(oid3) };
      }
      if (tagged) fail2(`${ctag} exists, but main holds ${tool} ${prov ? prov.version : "nothing"}; the hub is not consistent`);
      const changes = claim(await recordFiles(await readMarket(), state, utcNow(now)));
      const root = `${PLUGINS}/${tool}`;
      for (const s of skills) for (const [rel2, bytes] of s.files) changes.set(`${root}/skills/${s.name}/${rel2}`, bytes);
      changes.set(
        `${root}/provenance.json`,
        Buffer.from(formatJSON(provenanceRecord({ tool, version, repository: repo.full_name, tag, commit, skills, publisher })))
      );
      for (const p of state.paths) if (p.startsWith(`${root}/`) && !changes.has(p)) changes.set(p, null);
      const message2 = `chore(${tool}): publish ${tag}

${sourceLine}
${skills.length > 1 ? skills.map((k) => `Digest: ${k.digest} (${k.name})`).join("\n") : `Digest: ${skills[0].digest}`}
Published-by: ${publisher}`;
      if (dryRun) {
        plan(message2, changes);
        told(DRY);
        log(`dry run: would tag the commit ${ctag}`);
        return { decision: "publish", changed: false, ...outputs2, "catalog-commit": "" };
      }
      const created = await hub.commit(message2, changes, state.oid);
      await requireVerified(hub, created.oid, wait);
      told(created.oid);
      const oid2 = await createTag(hub, ctag, created.oid, release);
      log(`published ${tool} ${tag} as ${ctag} (${oid2})`);
      return { decision: "publish", changed: true, ...outputs2, "catalog-commit": oid2 };
    } catch (err) {
      retry(err, attempt);
    }
  }
}
var readJSONBytes = (bytes) => bytes ? JSON.parse(bytes.toString("utf8")) : null;
var utcNow = (now) => now().toISOString().replace(/\.\d{3}Z$/, "Z");
async function latestTag(source) {
  const tags = (await source.releases()).filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name || "")).map((r) => r.tag_name);
  tags.sort((a, b) => compareVersions(a.slice(1), b.slice(1)));
  return tags.at(-1) || null;
}
function inputsFromEnv(env) {
  return {
    tool: env.TOOL,
    skills: env.SKILLS,
    platforms: env.PLATFORMS,
    embedded: env.EMBEDDED,
    binary: env.BINARY,
    binaryAgents: env.BINARY_AGENTS,
    mcp: env.MCP,
    guide: env.GUIDE,
    tag: env.SOURCE_TAG,
    links: env.LINKS,
    catalog: env.CATALOG_REPOSITORY,
    callerId: env.CALLER_REPOSITORY_ID,
    dryRun: env.DRY_RUN === "true"
  };
}
var OUTPUTS = ["decision", "changed", "catalog-commit", "catalog-tag", "record", "payload-digest", "skills-digests"];
function writeOutputs(out) {
  if (!process.env.GITHUB_OUTPUT) return;
  const lines = Object.entries(out).map(([k, v]) => {
    const value = String(v);
    if (!value.includes("\n")) return `${k}=${value}
`;
    const d = `EOF_${Math.random().toString(36).slice(2)}`;
    return `${k}<<${d}
${value}
${d}
`;
  });
  appendFileSync3(process.env.GITHUB_OUTPUT, lines.join(""));
}
async function main() {
  try {
    const env = channelEnv(process.env, process.argv.slice(2));
    if (!env.CATALOG_REPOSITORY) fail2("catalog-repository is required for publish; there is no default");
    if (!env.CATALOG_TOKEN) fail2("token is required for publish");
    const inputs = inputsFromEnv(env);
    const hubApi = client(env.CATALOG_TOKEN);
    const srcApi = client(env.SOURCE_TOKEN || env.CATALOG_TOKEN);
    const out = await publish(inputs, {
      source: githubSource(srcApi.rest, inputs.callerId || env.CALLER_REPOSITORY, srcApi.raw),
      hub: githubHub(hubApi, env.CATALOG_REPOSITORY)
    });
    writeOutputs(Object.fromEntries(OUTPUTS.map((k) => [k, out[k] ?? ""])));
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
if (isMain(import.meta.url)) main();

// scripts/check.mjs
var TOPICS_MAX = 20;
var AXES2 = ["kind", "theme", "family", "status"];
var RELEASE_FIELDS = /* @__PURE__ */ new Set(["tag", "sha", "published_at", "slogan", "links.release"]);
var UsageError = class extends Error {
  constructor(message2) {
    super(message2);
    this.name = "UsageError";
  }
};
var readLocal = (root, rel) => {
  const p = join8(root, ...rel.split("/"));
  return existsSync4(p) && statSync3(p).isFile() ? readFileSync7(p) : null;
};
function occupancy(topics) {
  const used = topics.length;
  const need = ["kind", "theme", "family"].filter((a) => !topics.some((t) => t.startsWith(`${a}--`))).length;
  return { used, max: TOPICS_MAX, missing: Math.max(0, used + need - TOPICS_MAX), need };
}
function check(inputs = {}, opts = {}) {
  const { tool } = inputs;
  if (!tool) throw new UsageError("tool is required");
  const path2 = inputs.path || opts.cwd || process.cwd();
  if (inputs.callerRepository && !REPOSITORY.test(inputs.callerRepository)) {
    throw new UsageError(`the repository ${inputs.callerRepository} is not owner/name`);
  }
  let repo;
  try {
    if (inputs.repo !== void 0) {
      if (inputs.eventFile || inputs.repositoryFile) {
        throw new UsageError("repo cannot be combined with event-file or repository-file");
      }
      repo = validateRepository(inputs.repo, "repository");
    } else {
      repo = loadRepository({
        eventFile: inputs.eventFile,
        repositoryFile: inputs.repositoryFile,
        cwd: path2,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin
      });
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message);
    throw err;
  }
  const refusals = [];
  refusals.push(...checkRepositoryIdentity(repo, { repository: inputs.callerRepository, repositoryId: inputs.callerId }));
  const ch = parseInputs(tool, inputs);
  refusals.push(...ch.errors);
  refusals.push(...ch.warnings.map((w) => `${w.field}: ${w.detail}`));
  const names2 = ch.errors.length ? [] : ch.names;
  let version = null;
  if (inputs.tag) {
    const v = inputs.tag.replace(/^v/, "");
    const parsed = parseVersion(v);
    if (!inputs.tag.startsWith("v") || !parsed) refusals.push(`${inputs.tag}: release tags look like vX.Y.Z`);
    else if (parsed.pre.length) refusals.push(`${inputs.tag}: prereleases are not published to the hub`);
    else version = v;
  }
  const readFile = opts.readFile || ((rel) => readLocal(path2, rel));
  const readDir = opts.readDir || ((rel) => readTree(join8(path2, ...rel.split("/"))));
  const previewGuide = opts.previewGuide || (() => workingGuide(path2));
  const skills = [];
  const skillWarnings = [];
  let range = null;
  for (const [i, name] of names2.entries()) {
    const dir = `skills/${name}`;
    let files;
    try {
      files = readDir(dir);
    } catch (err) {
      if (err instanceof SourceError) {
        refusals.push(err.message);
        continue;
      }
      throw err;
    }
    if (!files.size) {
      refusals.push(`${dir}: no files`);
      continue;
    }
    const { errors, frontmatter } = checkSkill(tool, files, name);
    refusals.push(...errors.map((e) => `${dir}/${e}`));
    if (errors.length) continue;
    if (parseVersion(frontmatter.metadata.version)?.pre.length) {
      refusals.push(`${dir}/SKILL.md metadata.version ${frontmatter.metadata.version}: prereleases are not published to the hub`);
    }
    if (version && frontmatter.metadata.version !== version) {
      refusals.push(`${dir}/SKILL.md metadata.version ${frontmatter.metadata.version} does not match ${inputs.tag}`);
    }
    const meta = skillMeta(files, i);
    for (const w of meta.warnings) w.class === "form-error" ? refusals.push(`${w.field}: ${w.detail}`) : skillWarnings.push(w);
    skills.push({ name, summary: meta.summary, platforms: meta.platforms, version: frontmatter.metadata.version, digest: digestFiles(files) });
    if (i === 0) range = meta.range;
  }
  const versions = [...new Set(skills.map((s) => s.version))];
  if (versions.length > 1) refusals.push(`skills: metadata.version differs between the skills (${skills.map((s) => `${s.name} ${s.version}`).join(", ")}); one release carries them all`);
  const toolPlatforms = ch.platforms;
  for (const [i, s] of skills.entries()) {
    const ref = i === 0 ? toolPlatforms : skills[0].platforms || toolPlatforms;
    if (!s.platforms || !ref) continue;
    const same = s.platforms.length === ref.length && s.platforms.every((p) => ref.includes(p));
    if (i === 0 && !same) skillWarnings.push({ field: "skills[0].platforms", class: "warning", code: "platforms-main", detail: `the main skill names ${s.platforms.join(" ")}, the tool ${ref.join(" ")}` });
    if (i > 0 && !s.platforms.every((p) => ref.includes(p))) skillWarnings.push({ field: `skills[${i}].platforms`, class: "warning", code: "platforms-extra", detail: `${s.name} names ${s.platforms.join(" ")}, more than ${ref.join(" ")}` });
  }
  const digest = skills.length && skills[0].name === names2[0] ? skills[0].digest : null;
  for (const s of skills) {
    delete s.version;
    delete s.digest;
  }
  const readme2 = readFile("README.md");
  const thumbBytes = readFile("docs/public/thumb.png");
  const { core, diagnostics } = buildCore({ repo, previewGuide, release: null, readme: readme2, thumb: thumbBytes });
  const own = diagnostics.filter((d) => !RELEASE_FIELDS.has(d.field));
  const warnings = [...own.filter((d) => d.class !== "form-error"), ...skillWarnings];
  const formErrors = own.filter((d) => d.class === "form-error");
  refusals.push(...formErrors.map((d) => `${d.field}: error of form (${d.code}${d.detail ? `: ${d.detail}` : ""})`));
  const topics = repo.topics || [];
  const occ = formErrors.some((d) => d.field === "project.series" || AXES2.some((a) => d.field === `project.${a}`)) ? occupancy(topics) : null;
  const notes = [];
  if (repo.fork && !core.project.upstream) {
    notes.push("project.upstream is null: repository is a fork, but parent.full_name is not in the input; publish reads it from the GitHub API");
  }
  const preview = {
    repository_id: core.repository_id,
    repository: core.repository,
    project: { name: tool, ...core.project },
    thumb: core.thumb,
    skills,
    tool_version_range: range,
    platforms: ch.platforms,
    surface: ch.surface,
    guide: ch.guide,
    digest
  };
  const axesRead = Object.fromEntries(AXES2.map((a) => [a, core.project[a]]));
  return { ok: refusals.length === 0, preview, warnings, refusals, notes, occupancy: occ, axes: axesRead, outside: outsideDictionary(axesRead) };
}
function print(res, write = (s) => process.stdout.write(s)) {
  write(`preview:
${JSON.stringify(res.preview, null, 2)}
`);
  if (res.axes) write(`axes: ${AXES2.map((a) => `${a}=${res.axes[a] ?? "-"}`).join(" ")}
`);
  for (const o of res.outside || []) write(`info: project.${o.axis}: ${o.axis}--${o.value} is not in the values in use today (${DICTIONARIES[o.axis].join(", ")}); the hubs show it as is
`);
  for (const n of res.notes || []) write(`note: ${n}
`);
  for (const w of res.warnings) write(`${warning2(`${w.field}: ${w.class} (${w.code})${w.detail ? `: ${w.detail}` : ""}`)}
`);
  if (res.occupancy) {
    const o = res.occupancy;
    write(`topics: ${o.used} of ${o.max} places taken; ${o.missing ? `${o.missing} missing to declare ${o.need} more ax${o.need === 1 ? "is" : "es"}` : "room enough"}
`);
  }
  for (const r of res.refusals) write(`refused: ${r}
`);
  write(res.ok ? "check: OK\n" : `check: ${res.refusals.length} refusal(s)
`);
}
var FLAGS = {
  "--path": "HUB_PATH",
  "--tool": "TOOL",
  "--skills": "SKILLS",
  "--platforms": "PLATFORMS",
  "--embedded": "EMBEDDED",
  "--binary": "BINARY",
  "--binary-agents": "BINARY_AGENTS",
  "--mcp": "MCP",
  "--guide": "GUIDE",
  "--tag": "SOURCE_TAG",
  "--repository": "CALLER_REPOSITORY",
  "--event-file": "EVENT_FILE",
  "--repository-file": "REPOSITORY_FILE"
};
var REJECTED_FLAGS = /* @__PURE__ */ new Set(["--hub", "--catalog", "--catalog-repository", "--token"]);
function envFromArgs(args, env) {
  if (Object.hasOwn(env, "EXTRA_SKILLS")) throw new UsageError("EXTRA_SKILLS was removed; set SKILLS instead");
  const out = { ...env };
  let listed = false;
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s);
    if (REJECTED_FLAGS.has(flag)) {
      throw new UsageError(`check does not take ${flag}: check is pure and makes zero network calls`);
    }
    if (!FLAGS[flag]) throw new UsageError(`check: unknown option ${flag}; options: ${Object.keys(FLAGS).join(" ")}`);
    if (inline === void 0 && i + 1 >= args.length) throw new UsageError(`check: ${flag} requires a value`);
    const value = inline ?? args[++i];
    if (flag === "--skills") {
      if (listed || !value.trim()) throw new UsageError("pass --skills once with the complete ordered list");
      listed = true;
    }
    out[FLAGS[flag]] = value;
  }
  return out;
}
function main2() {
  let env = process.env;
  try {
    env = envFromArgs(process.argv.slice(2), env);
    const res = check(
      {
        path: env.HUB_PATH || ".",
        eventFile: env.EVENT_FILE || "",
        repositoryFile: env.REPOSITORY_FILE || "",
        tool: env.TOOL,
        skills: env.SKILLS,
        platforms: env.PLATFORMS,
        embedded: env.EMBEDDED,
        binary: env.BINARY,
        binaryAgents: env.BINARY_AGENTS,
        mcp: env.MCP,
        guide: env.GUIDE,
        tag: env.SOURCE_TAG,
        callerRepository: env.CALLER_REPOSITORY || env.GITHUB_REPOSITORY || "",
        callerId: env.CALLER_REPOSITORY_ID || env.GITHUB_REPOSITORY_ID || ""
      },
      { allowStdin: env.SKILLS_ACTION_STDIN !== "0" }
    );
    print(res);
    writeOutputs({ decision: res.ok ? "pass" : "refuse", changed: false, record: JSON.stringify(res.preview) });
    if (!res.ok) process.exit(1);
  } catch (err) {
    console.error(`::error::${err.message}`);
    if (err instanceof UsageError || err instanceof EventInputError) process.exit(2);
    writeOutputs({ decision: "refuse", changed: false });
    process.exit(1);
  }
}
if (isMain(import.meta.url)) main2();

// scripts/link.mjs
import { mkdirSync as mkdirSync3, readdirSync as readdirSync5, writeFileSync as writeFileSync4, existsSync as existsSync5, readFileSync as readFileSync8 } from "node:fs";
import { dirname as dirname3, join as join9, resolve as resolve2 } from "node:path";
var refOf = ({ showcase, tool, tag, skills }) => ({ type: TYPE, showcase, name: tool, tag, skills });
async function link(inputs, { source, hub, log = console.log }) {
  const { tool } = inputs;
  let { tag } = inputs;
  if (!tool) throw new PublishError("link: tool is required");
  if (!isRepository(hub)) throw new PublishError(`link: catalog-repository ${hub || "(none)"} is not owner/name; it names the showcase the channel publishes into`);
  if (!tag) {
    tag = await latestTag(source);
    if (!tag) {
      log("no link: the repository has no stable vX.Y.Z release");
      return null;
    }
    log(`tag: ${tag}, the newest stable release`);
  }
  const parsed = /^v/.test(tag) ? parseVersion(tag.slice(1)) : null;
  if (!parsed || parsed.pre.length) {
    log(`no link: ${tag} is not a release vX.Y.Z of the skills channel`);
    return null;
  }
  const ch = parseInputs(tool, inputs);
  if (ch.errors.length) throw new PublishError(`link: ${ch.errors.join("; ")}`);
  let repo;
  try {
    repo = await source.repo();
  } catch (err) {
    if (/is private$/.test(err.message)) {
      log("no link: the repository is private");
      return null;
    }
    throw err;
  }
  if (repo.private) {
    log("no link: the repository is private");
    return null;
  }
  const resolved = await source.resolveTag(tag);
  if (!resolved) throw new PublishError(`link: ${repo.full_name} has no tag ${tag}`);
  const rel = await source.release(tag);
  if (!rel || rel.draft || rel.prerelease) {
    log(`no link: ${tag} has ${!rel ? "no GitHub release" : rel.draft ? "a draft release" : "a release marked a pre-release"}; the skills showcase publishes releases only`);
    return null;
  }
  const names2 = ch.names;
  for (const name of names2) {
    const there = await source.file(`skills/${name}/SKILL.md`, resolved.commit) || (await source.dir(`skills/${name}`, resolved.commit)).get("SKILL.md");
    if (!there) {
      throw new PublishError(`link: ${repo.full_name}@${tag} has no skills/${name}/SKILL.md`);
    }
    const { data } = parseFrontmatter(there.toString("utf8"));
    if (data.name !== name || data.metadata?.tool !== tool) {
      throw new PublishError(`link: skills/${name}/SKILL.md must have name ${name} and metadata.tool ${tool}`);
    }
  }
  return refOf({ showcase: hub, tool, tag, skills: names2 });
}
function mainOf(entries) {
  const named = entries.filter((e) => e.tool.toLowerCase() === (e.repository || "").split("/")[1]?.toLowerCase());
  if (named.length) return [...named].sort((a, b) => a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0)[0];
  const version = (e) => typeof e.tag === "string" && /^v/.test(e.tag) ? parseVersion(e.tag.slice(1)) : null;
  return [...entries].sort((a, b) => {
    const va = version(a);
    const vb = version(b);
    if (va && vb) {
      const c = compareVersions(b.tag.slice(1), a.tag.slice(1));
      if (c) return c;
    } else if (va || vb) return va ? -1 : 1;
    return a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0;
  })[0];
}
function linksOfHub(root, hub) {
  if (!isRepository(hub)) throw new PublishError(`link --hub: ${hub || "(none)"} is not owner/name; name the showcase with --repository`);
  const dir = join9(root, "catalog");
  if (!existsSync5(dir)) throw new PublishError(`link --hub: ${root} has no catalog/`);
  const by = /* @__PURE__ */ new Map();
  const skipped2 = [];
  for (const tool of readdirSync5(dir).sort()) {
    const path2 = join9(dir, tool, "index.json");
    if (!existsSync5(path2)) {
      skipped2.push({ tool, reason: "no card" });
      continue;
    }
    const record = JSON.parse(readFileSync8(path2, "utf8"));
    const skills = Array.isArray(record.skills) ? record.skills.map((s) => s?.name) : [];
    if (record.schema !== CONTRACT || record.type !== TYPE || !Number.isSafeInteger(record.repository_id) || record.project?.name !== tool || !isSkillName(tool) || !skills.length || !skills.every(isSkillName) || new Set(skills).size !== skills.length) {
      skipped2.push({ tool, reason: `not a card of contract ${CONTRACT} of ${tool}` });
      continue;
    }
    const id = String(record.repository_id);
    if (!by.has(id)) by.set(id, []);
    by.get(id).push({ tool, tag: record.tag, repository: record.repository, link: { repository: record.repository, ...refOf({ showcase: hub, tool, tag: record.tag, skills }) } });
  }
  const links = {};
  const notes = [];
  for (const [id, entries] of [...by].sort(([a], [b]) => Number(a) - Number(b))) {
    const main9 = mainOf(entries);
    links[id] = main9.link;
    const others = entries.filter((e) => e !== main9).map((e) => e.tool);
    if (others.length) notes.push(`${main9.repository}: ${[main9.tool, ...others].join(", ")} share the repository; the link is ${main9.tool}'s`);
  }
  return { links, skipped: skipped2, notes };
}
function hubOf(root) {
  try {
    const cfg = readFileSync8(join9(root, ".git", "config"), "utf8");
    return /url = .*github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/m.exec(cfg)?.[1] || null;
  } catch {
    return null;
  }
}
async function main3() {
  const args = process.argv.slice(2);
  try {
    const at = args.indexOf("--hub");
    if (at >= 0) {
      const env2 = process.env;
      if (args.some((arg) => /^--(?:extra-skills|extraSkills|skills)(?:=|$)/.test(arg))) throw new Error("link --hub reads skill names from the catalog");
      const root = resolve2(args[at + 1] || env2.HUB_PATH || ".");
      const named = args.indexOf("--repository");
      const hub = named >= 0 ? args[named + 1] : env2.CATALOG_REPOSITORY || hubOf(root);
      const { links, skipped: skipped2, notes } = linksOfHub(root, hub);
      for (const s of skipped2) console.error(`skipped: ${s.tool}: ${s.reason}`);
      for (const n of notes) console.error(`::notice::${escape(n)}`);
      process.stdout.write(JSON.stringify(links, null, 2) + "\n");
      return;
    }
    const env = channelEnv(process.env, args);
    const api = client(env.SOURCE_TOKEN || env.GITHUB_TOKEN);
    const source = githubSource(api.rest, env.CALLER_REPOSITORY_ID || env.CALLER_REPOSITORY, api.raw);
    const result = await link(
      { tool: env.TOOL, skills: env.SKILLS, tag: env.SOURCE_TAG },
      { source, hub: env.CATALOG_REPOSITORY, log: (s) => console.error(s) }
    );
    if (!result) {
      writeOutputs({ decision: "none", changed: false, link: "" });
      return;
    }
    const text = JSON.stringify(result);
    if (env.LINK_FILE) {
      mkdirSync3(dirname3(env.LINK_FILE), { recursive: true });
      writeFileSync4(env.LINK_FILE, text + "\n");
    }
    process.stdout.write(text + "\n");
    writeOutputs({ decision: "link", changed: false, link: text });
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
if (isMain(import.meta.url)) main3();

// scripts/describe.mjs
import { execFileSync as execFileSync2 } from "node:child_process";
import { existsSync as existsSync7, mkdirSync as mkdirSync4, readFileSync as readFileSync10, rmSync as rmSync4, writeFileSync as writeFileSync5 } from "node:fs";
import { dirname as dirname4, join as join11, resolve as resolve3 } from "node:path";

// scripts/vet.mjs
import { spawnSync } from "node:child_process";
import { createHash as createHash4 } from "node:crypto";
import { existsSync as existsSync6, lstatSync as lstatSync5, readdirSync as readdirSync6, readFileSync as readFileSync9, realpathSync as realpathSync2, statSync as statSync4 } from "node:fs";
import { join as join10, relative as relative2 } from "node:path";
function usage(msg) {
  if (msg) process.stderr.write(`vet: ${msg}
`);
  process.stderr.write("usage: node schema/vet.mjs <showcase> [--mode transition|strict]\n");
  process.exit(2);
}
function parseArgs(argv) {
  let hub = null;
  let mode = "transition";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode") mode = argv[++i];
    else if (a.startsWith("--mode=")) mode = a.slice(7);
    else if (a.startsWith("-")) usage(`unknown flag ${a}`);
    else if (hub === null) hub = a;
    else usage("one showcase at a time");
  }
  if (!hub) usage("no showcase");
  if (mode !== "transition" && mode !== "strict") usage(`unknown mode ${mode}`);
  return { hub, mode };
}
function cueVet2(definition, file2, schema) {
  const bin = process.env.CUE_BIN || "cue";
  try {
    return vetFiles2(bin, definition, [file2], schema).join("\n");
  } catch (err) {
    if (err instanceof CueRunError) throw new Error(`vet: cue: ${err.message}; vet needs cue v0.18 ${process.env.CUE_BIN ? "in CUE_BIN" : "on PATH"}`);
    throw err;
  }
}
var vetContract = (definition, file2) => cueVet2(definition, file2);
var vetInventory = (definition, file2) => cueVet2(definition, file2, [INVENTORY]);
var ROOT = ".";
function readJSON2(path2, problems, { unique = false } = {}) {
  try {
    return parseObject(readFileSync9(path2), unique);
  } catch (err) {
    problems.push(`${relative2(ROOT, path2) || path2}: ${err.message}`);
    return null;
  }
}
function thumbProblem(path2) {
  if (!existsSync6(path2)) return "missing";
  if (!statSync4(path2).isFile()) return "not a file";
  const b = readFileSync9(path2);
  if (b.length > 2097152) return `${b.length} bytes, more than 2097152`;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (b.length < 24 || !b.subarray(0, 8).equals(sig) || b.toString("latin1", 12, 16) !== "IHDR") return "not a PNG with IHDR first";
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  if (!(w === 2400 && h === 1260 || w === 1200 && h === 630)) return `${w}\xD7${h}, not 2400\xD71260 or 1200\xD7630`;
  return "";
}
function dirs(path2) {
  if (!existsSync6(path2)) return [];
  return readdirSync6(path2, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort();
}
function agentDescription(hub, tool, primary, problems) {
  const path2 = join10(hub, "plugins", tool, "skills", primary, "SKILL.md");
  try {
    const { data } = parseFrontmatter(readFileSync9(path2, "utf8"));
    if (typeof data.description !== "string") throw new Error("no description");
    return data.description;
  } catch (err) {
    problems.push(`${join10("plugins", tool, "skills", primary, "SKILL.md")}: ${err.message}`);
    return null;
  }
}
var UTF8 = new TextDecoder("utf-8", { fatal: true });
function utf8Name(bytes) {
  try {
    return UTF8.decode(bytes);
  } catch {
    return null;
  }
}
function entriesOf(d) {
  return readdirSync6(d, { withFileTypes: true, encoding: "buffer" }).map((dirent) => ({ name: utf8Name(dirent.name), dirent }));
}
var lossy = (bytes) => Buffer.from(bytes).toString("utf8");
function folderFiles(dir) {
  const files = /* @__PURE__ */ new Map();
  const walk2 = (d, prefix) => {
    for (const { name, dirent: e } of entriesOf(d)) {
      if (name === null) throw new Error(`${prefix ? `${prefix}/` : ""}${lossy(e.name)}: a file name that is no UTF-8`);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (e.isDirectory()) walk2(join10(d, name), rel);
      else if (e.isFile()) {
        if (files.has(rel)) throw new Error(`${rel}: two files of one path`);
        files.set(rel, readFileSync9(join10(d, name)));
      }
    }
  };
  walk2(dir, "");
  return files;
}
function filesDigest(files) {
  const h = createHash4("sha256");
  for (const rel of [...files.keys()].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
    const bytes = files.get(rel);
    h.update(rel).update("\0").update(String(bytes.length)).update("\0").update(bytes);
  }
  return `sha256:${h.digest("hex")}`;
}
function checkBody(bytes, path2, problems) {
  const problem = bodyProblem(bytes);
  if (problem) problems.push(`${path2}: ${problem}`);
}
function checkDigests(hub, tool, prov, problems, native) {
  const list = prov.skills ? Object.entries(prov.skills).map(([n2, s]) => [n2, s?.digest]) : [[tool, prov.digest?.value]];
  const on = new Set(dirs(join10(hub, "plugins", tool, "skills")));
  let n = 0;
  for (const [name, want] of list) {
    const dir = join10(hub, "plugins", tool, "skills", name);
    if (!on.has(name)) {
      problems.push(`plugins/${tool}/skills/${name}: missing; provenance.json lists it`);
      continue;
    }
    let got;
    try {
      const files = folderFiles(dir);
      const skill = files.get("SKILL.md");
      if (!skill) problems.push(`plugins/${tool}/skills/${name}/SKILL.md: missing`);
      else if (native) checkBody(skill, `plugins/${tool}/skills/${name}/SKILL.md`, problems);
      got = filesDigest(files);
    } catch (err) {
      problems.push(`plugins/${tool}/skills/${name}/${err.message}`);
      continue;
    }
    if (got !== want) problems.push(`plugins/${tool}/skills/${name}: hashes to ${got}, provenance.json records ${want}`);
    n++;
  }
  for (const name of on) if (!list.some(([n2]) => n2 === name)) problems.push(`plugins/${tool}/skills/${name}: not listed in provenance.json`);
  return n;
}
function bundlesOf(config) {
  const out = /* @__PURE__ */ new Map();
  const bundles = config?.bundles;
  if (!bundles || typeof bundles !== "object" || Array.isArray(bundles)) return out;
  for (const [name, bundle] of Object.entries(bundles)) {
    const skills = bundle?.skills && typeof bundle.skills === "object" && !Array.isArray(bundle.skills) ? bundle.skills : {};
    out.set(name, { description: bundle?.description, skills: new Map(Object.entries(skills).filter(([, from]) => typeof from === "string")) });
  }
  return out;
}
function declaredBundles(hub) {
  try {
    return bundlesOf(JSON.parse(readFileSync9(join10(hub, "hugs.json"), "utf8")));
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
function readBundles(hub, problems) {
  const path2 = join10(hub, "hugs.json");
  if (!existsSync6(path2)) return /* @__PURE__ */ new Map();
  const config = readJSON2(path2, problems, { unique: true });
  if (!config || !Object.hasOwn(config, "bundles")) return /* @__PURE__ */ new Map();
  const err = vetContract("#Showcase", path2);
  if (err) {
    problems.push(`hugs.json: does not match #Showcase:
${err.replace(/^/gm, "    ")}`);
    return /* @__PURE__ */ new Map();
  }
  return bundlesOf(config);
}
function treeOf(dir) {
  const files = /* @__PURE__ */ new Map();
  const odd = [];
  const why = /* @__PURE__ */ new Map();
  const walk2 = (d, prefix) => {
    for (const { name, dirent } of entriesOf(d)) {
      const rel = prefix ? `${prefix}/${name ?? lossy(dirent.name)}` : name ?? lossy(dirent.name);
      if (name === null) {
        odd.push(rel);
        why.set(rel, "a file name that is no UTF-8");
        continue;
      }
      const st = lstatSync5(join10(d, name));
      if (st.isDirectory()) walk2(join10(d, name), rel);
      else if (st.isFile()) files.set(rel, readFileSync9(join10(d, name)));
      else odd.push(rel);
    }
  };
  walk2(dir, "");
  return { files, odd, why: (rel) => why.get(rel) ?? "a symbolic link or not a regular file" };
}
var under = (files, prefix) => new Map([...files].filter(([rel]) => rel.startsWith(`${prefix}/`)).map(([rel, bytes]) => [rel.slice(prefix.length + 1), bytes]));
function sourceDigest(hub, plugin, skill) {
  let prov;
  try {
    prov = JSON.parse(readFileSync9(join10(hub, "plugins", plugin, "provenance.json"), "utf8"));
  } catch {
    return null;
  }
  if (prov?.tool !== plugin) return null;
  if (prov.skills === void 0 && (skill !== plugin || prov.source?.path !== `skills/${plugin}`)) return null;
  const digest = prov.skills !== void 0 ? prov.skills?.[skill]?.digest : prov.digest?.value;
  return typeof digest === "string" && existsSync6(join10(hub, "plugins", plugin, "skills", skill)) ? digest : null;
}
var nameOf = (bytes) => {
  const span = fieldSpan(bytes, "name");
  if (!span) throw new Error("no name in its frontmatter");
  return span.value;
};
var BUNDLE_FILES = [NATIVE, CLAUDE, "README.md", "bundle.json"];
function checkBundle(hub, name, declared, bundles, owner, problems, warnings, mode) {
  const { description, skills } = declared;
  const base = `plugins/${name}`;
  const dir = join10(hub, base);
  if (existsSync6(join10(dir, "provenance.json"))) problems.push(`${base}/provenance.json: ${name} is a bundle of hugs.json, and a bundle has none; name the bundle otherwise, a tool holds the name`);
  for (const rel of [`catalog/${name}`, `history/${name}`]) {
    if (existsSync6(join10(hub, rel))) problems.push(`${rel}: ${name} is a bundle of hugs.json; a bundle has no card and no history`);
  }
  const { files, odd, why } = treeOf(dir);
  for (const rel of odd) problems.push(`${base}/${rel}: ${why(rel)}; a bundle holds regular files only`);
  const keys = new Set(skills.keys());
  let recorded = null;
  let requireNative = mode === "strict";
  const bRel = `${base}/bundle.json`;
  if (!files.has("bundle.json")) problems.push(`${bRel}: missing; hugs bundle --mode write builds the bundle ${name} of hugs.json`);
  else {
    const b = readJSON2(join10(hub, bRel), problems, { unique: true });
    const err = b && vetInventory("#Bundle", join10(hub, bRel));
    if (err) problems.push(`${bRel}: does not match #Bundle:
${err.replace(/^/gm, "    ")}`);
    else if (b) {
      recorded = b.skills;
      requireNative ||= dualWriter(b.builder, 4);
      if (b.bundle !== name) problems.push(`${bRel}: names the bundle ${b.bundle}, but lies under plugins/${name}`);
      for (const [key, from] of skills) {
        const rec = b.skills[key];
        if (!rec) problems.push(`${bRel}: no skill ${key}; hugs.json takes it from ${from}`);
        else if (rec.from !== from) problems.push(`${bRel}: ${key} from ${rec.from}; hugs.json takes it from ${from}`);
      }
      for (const key of Object.keys(b.skills)) {
        keys.add(key);
        if (!skills.has(key)) problems.push(`${bRel}: ${key} is not a skill of the bundle ${name} in hugs.json`);
      }
    }
  }
  if (keys.has(name)) problems.push(`${base}: names a skill ${name}, the name of the index of the bundle`);
  const stray = /* @__PURE__ */ new Set();
  for (const rel of [...files.keys(), ...odd]) {
    if (BUNDLE_FILES.includes(rel) || rel === "provenance.json" || rel === `skills/${name}/SKILL.md`) continue;
    const m = /^skills\/([^/]+)\/./.exec(rel);
    if (m && m[1] !== name && keys.has(m[1])) continue;
    stray.add(m && m[1] !== name ? `skills/${m[1]}` : rel);
  }
  for (const rel of stray) problems.push(`${base}/${rel}: not a file of the bundle; a bundle holds plugin.json, README.md, bundle.json, its skills and its index only`);
  const pjRel = `${base}/${CLAUDE}`;
  const { plugin: pj, native } = manifests(hub, base, requireNative, problems);
  if (pj) {
    const err = vetInventory("#BundlePlugin", join10(hub, pjRel));
    if (err) problems.push(`${pjRel}: does not match #BundlePlugin, which carries no version or other field:
${err.replace(/^/gm, "    ")}`);
    else {
      if (pj.name !== name) problems.push(`${pjRel}: name is ${JSON.stringify(pj.name)}, not ${name}`);
      if (pj.description !== description) problems.push(`${pjRel}: the description is not the one of the bundle ${name} in hugs.json`);
      if (JSON.stringify(pj.author ?? null) !== JSON.stringify(owner ?? null)) problems.push(`${pjRel}: author is not the owner of .claude-plugin/marketplace.json`);
    }
  }
  const index = `skills/${name}/SKILL.md`;
  if (!files.has(index)) problems.push(`${base}/${index}: missing; the index skill of the bundle`);
  else {
    try {
      if (native) checkBody(files.get(index), `${base}/${index}`, problems);
      const own = nameOf(files.get(index));
      if (own !== name) problems.push(`${base}/${index}: names the skill ${JSON.stringify(own)}; the index of a bundle is named as the bundle`);
    } catch (e) {
      problems.push(`${base}/${index}: ${e.message}`);
    }
  }
  if (!recorded) return;
  for (const [key, rec] of Object.entries(recorded)) {
    if (key === name) continue;
    const at = `${base}/skills/${key}`;
    const copy = under(files, `skills/${key}`);
    if (!copy.size) {
      problems.push(`${at}: missing; bundle.json lists it`);
      continue;
    }
    const [plugin, skill] = rec.from.split(":");
    if (key === skill && rec.copy !== rec.source) problems.push(`${bRel}: ${key} keeps the name of ${rec.from}, and its copy ${rec.copy} is not its source ${rec.source}: a copy under the name of its source is a byte copy`);
    if (!copy.has("SKILL.md")) problems.push(`${at}/SKILL.md: missing`);
    else {
      try {
        if (native) checkBody(copy.get("SKILL.md"), `${at}/SKILL.md`, problems);
        const own = nameOf(copy.get("SKILL.md"));
        if (own !== key) problems.push(`${at}/SKILL.md: names the skill ${JSON.stringify(own)}, and lies in skills/${key}`);
      } catch (e) {
        problems.push(`${at}/SKILL.md: ${e.message}`);
      }
    }
    if (odd.some((rel) => rel.startsWith(`skills/${key}/`) || rel === `skills/${key}`)) continue;
    const got = filesDigest(copy);
    if (got !== rec.copy) {
      problems.push(`${at}: hashes to ${got}, bundle.json records ${rec.copy}; nobody edits a bundle: hugs bundle --mode write builds it again`);
      continue;
    }
    if (bundles.has(plugin)) {
      problems.push(`${bRel}: ${key} from ${rec.from}, a skill of a bundle, not of a tool`);
      continue;
    }
    const current = sourceDigest(hub, plugin, skill);
    if (current === null) {
      warnings.push(`${at}: its source ${rec.from} is not in the showcase (its tool revoked, or the skill no longer published); the bundle keeps the copy built before: drop ${key} from the bundle in hugs.json, or publish ${rec.from} again`);
      continue;
    }
    if (current !== rec.source) {
      warnings.push(`${at}: its source ${rec.from} is ${current} now, bundle.json records ${rec.source}; the bundle is behind until hugs bundle --mode write builds it again`);
      continue;
    }
    const source = treeOf(join10(hub, "plugins", plugin, "skills", skill));
    if (source.odd.length) {
      problems.push(`plugins/${plugin}/skills/${skill}/${source.odd[0]}: ${source.why(source.odd[0])} in the source of ${at}`);
      continue;
    }
    let want;
    try {
      if (key !== skill) source.files.set("SKILL.md", renameSkill(source.files.get("SKILL.md") ?? Buffer.alloc(0), key));
      want = filesDigest(source.files);
    } catch (e) {
      problems.push(`${at}: its source ${rec.from} cannot be renamed ${key}: ${e.message}`);
      continue;
    }
    if (want !== rec.copy) problems.push(`${at}: not the copy of ${rec.from}: the source hashes to ${rec.source}, as bundle.json records, and its copy${key === skill ? "" : ` named ${key}`} to ${want}, not ${rec.copy}`);
  }
}
function marketOwner(hub) {
  try {
    return JSON.parse(readFileSync9(join10(hub, ".claude-plugin", "marketplace.json"), "utf8"))?.owner ?? null;
  } catch {
    return null;
  }
}
function checkTags(hub, versions, refs, problems, warnings, mode, bundles = /* @__PURE__ */ new Map()) {
  const missing = mode === "strict" ? problems : warnings;
  const top = spawnSync("git", ["-C", hub, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  const own = top.status === 0 && realpathSync2(top.stdout.trim()) === realpathSync2(hub);
  const res = own ? spawnSync("git", ["-C", hub, "tag", "-l", "*--v*"], { encoding: "utf8" }) : { status: 1 };
  const tags = res.status === 0 ? res.stdout.split("\n").filter(Boolean) : [];
  if (!tags.length) {
    warnings.push("tags: not checked; the checkout has no <tool>--v* tags (fetch them with fetch-depth: 0 or git fetch --tags)");
    return 0;
  }
  for (const t of tags) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)--v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(t);
    if (!m) problems.push(`tag ${t}: not <tool>--v<version>`);
    else if (bundles.has(m[1])) problems.push(`tag ${t}: ${m[1]} is a bundle of hugs.json, and a bundle has no version; delete the tag`);
  }
  for (const [tool, version] of versions) {
    if (!tags.includes(`${tool}--v${version}`)) missing.push(`plugins/${tool}: no tag ${tool}--v${version} for the published version; publish sets it right after its commit`);
  }
  for (const [rel, ref] of refs) {
    if (!tags.includes(ref)) missing.push(`${rel}: ref ${ref} is not a tag of the checkout`);
  }
  return tags.length;
}
var previous = (rel, tool, what) => `${rel}: not of contract ${CONTRACT}: it carries ${what}, as the records of skills-action v0.3.3 and earlier and the hand-written ones before them; publish ${tool} again with this version`;
var HISTORY_FIELDS = ["schema", "type", "profile", "repository_id", "tag", "sha", "published_at", "slogan", "links", "notes", "written_by", "skills", "tool_version_range"];
var isLine3 = (s) => typeof s === "string" && s !== "" && !/^\s|\s$|\s{2}|[\p{Cc}\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u.test(s);
function notesOf2(rec) {
  const c = (rec.neighbors || []).find((n) => n?.type === "changelog" && typeof n.notes === "string");
  if (!c) return null;
  return { url: c.notes, slogan: isLine3(c.slogan) && [...c.slogan].length <= 48 ? c.slogan : null };
}
function checkHistory(hub, records, plugins, problems, refs) {
  let count = 0;
  const root = join10(hub, "history");
  for (const tool of dirs(root)) {
    if (!plugins.includes(tool)) problems.push(`history/${tool}: no plugins/${tool}/; a revoked tool takes its history with it`);
    const rec = records.get(tool);
    for (const name of readdirSync6(join10(root, tool)).sort()) {
      const rel = `history/${tool}/${name}`;
      const path2 = join10(root, tool, name);
      const file2 = readJSON2(path2, problems);
      if (!file2) continue;
      count++;
      if (Object.hasOwn(file2, "install") || Object.hasOwn(file2, "publisher")) {
        problems.push(`${previous(rel, tool, "install or publisher")} at its tag ${name.replace(/\.json$/, "")}: run the Hubs workflow (cd.hub.yml) of the tool by hand with that tag`);
        continue;
      }
      const err = vetContract("#SkillsVersion", path2);
      if (err) {
        problems.push(`${rel}: does not match #SkillsVersion:
${err.replace(/^/gm, "    ")}`);
        continue;
      }
      if (name !== `${file2.tag}.json`) problems.push(`${rel}: holds ${file2.tag}; the file of a version is <tag>.json`);
      if (file2.ref !== null && file2.ref !== `${tool}--${file2.tag}`) problems.push(`${rel}: ref must be ${tool}--${file2.tag} or null`);
      if (file2.ref !== null) refs.push([rel, file2.ref]);
    }
  }
  for (const [tool, rec] of records) {
    const rel = `history/${tool}/${rec.tag}.json`;
    const path2 = join10(hub, rel);
    if (!existsSync6(path2)) {
      problems.push(`catalog/${tool}/index.json: version ${rec.tag} without its file ${rel}; publish ${tool} again`);
      continue;
    }
    let file2;
    try {
      file2 = JSON.parse(readFileSync9(path2, "utf8"));
    } catch {
      continue;
    }
    const want = {
      ...Object.fromEntries(HISTORY_FIELDS.map((k) => [k, rec[k]])),
      links: { release: rec.links.release },
      notes: notesOf2(rec),
      skills: rec.skills.map((s) => s.name)
    };
    const differ = HISTORY_FIELDS.filter((k) => JSON.stringify(file2[k] ?? null) !== JSON.stringify(want[k] ?? null));
    if (differ.length) problems.push(`${rel}: ${differ.join(", ")} differ from catalog/${tool}/index.json`);
  }
  return count;
}
function checkOwnership(hub, problems, bundles = /* @__PURE__ */ new Map()) {
  const path2 = join10(hub, FILE);
  if (!existsSync6(path2) || !lstatSync5(path2).isFile()) {
    problems.push(MISSING);
    return 0;
  }
  const { names: names2, error } = parse(readFileSync9(path2, "utf8"));
  if (error) {
    problems.push(error);
    return 0;
  }
  const held = /* @__PURE__ */ new Set([...dirs(join10(hub, "catalog")), ...dirs(join10(hub, "history")), ...dirs(join10(hub, "plugins"))]);
  const idOf = (path3) => {
    try {
      const v = JSON.parse(readFileSync9(path3, "utf8"));
      return Number.isSafeInteger(v?.repository_id) ? v.repository_id : null;
    } catch {
      return null;
    }
  };
  for (const name of [...held].sort()) {
    if (bundles.has(name)) continue;
    if (!names2.has(name)) {
      problems.push(recordProblem(names2, name, null));
      continue;
    }
    const files = [`catalog/${name}/index.json`];
    if (existsSync6(join10(hub, "history", name))) {
      for (const f of readdirSync6(join10(hub, "history", name)).sort()) if (f.endsWith(".json")) files.push(`history/${name}/${f}`);
    }
    for (const rel of files) {
      if (!existsSync6(join10(hub, rel))) continue;
      const id = idOf(join10(hub, rel));
      if (id === null) continue;
      const wrong = recordProblem(names2, name, id);
      if (wrong) problems.push(`${rel}: ${wrong}`);
    }
  }
  for (const name of bundles.keys()) {
    if (!names2.has(name)) problems.push(`plugins/${name}: the bundle ${name} has no line in ${FILE}; a maintainer adds one for the showcase, so that no tool takes the name`);
  }
  return names2.size;
}
function vet({ hub, mode = "transition" }) {
  ROOT = hub;
  const problems = [];
  const warnings = [];
  if (!existsSync6(hub) || !statSync4(hub).isDirectory()) {
    return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no showcase at ${hub}, mode ${mode}` };
  }
  const counts = { published: 0, derived: 0 };
  const records = /* @__PURE__ */ new Map();
  const versions = /* @__PURE__ */ new Map();
  let digests = 0;
  for (const tool of dirs(join10(hub, "catalog"))) {
    const rel = join10("catalog", tool, "index.json");
    const path2 = join10(hub, rel);
    if (!existsSync6(path2)) continue;
    const rec = readJSON2(path2, problems);
    if (!rec) continue;
    if (Object.hasOwn(rec, "link") || Object.hasOwn(rec, "publisher")) {
      problems.push(previous(rel, tool, "link or publisher"));
      continue;
    }
    if (rec.schema !== CONTRACT || rec.type !== TYPE) {
      problems.push(`${rel}: schema ${JSON.stringify(rec.schema ?? null)}, type ${JSON.stringify(rec.type ?? null)}; a card here is of contract ${CONTRACT}, type ${TYPE}`);
      continue;
    }
    const err = vetContract("#SkillsRecord", path2);
    if (err) {
      problems.push(`${rel}: does not match #SkillsRecord:
${err.replace(/^/gm, "    ")}`);
      continue;
    }
    if (rec.project.name !== tool) {
      problems.push(`${rel}: names ${rec.project.name}, but lies under catalog/${tool}`);
      continue;
    }
    if (rec.thumb === "thumb.png") {
      const bad = thumbProblem(join10(hub, "catalog", tool, "thumb.png"));
      if (bad) problems.push(`catalog/${tool}/thumb.png: ${bad}; the card names it`);
    }
    counts[rec.profile]++;
    records.set(tool, rec);
  }
  const plugins = dirs(join10(hub, "plugins"));
  const bundles = readBundles(hub, problems);
  for (const name of bundles.keys()) {
    if (!plugins.includes(name)) problems.push(`plugins/${name}: missing; hugs.json declares the bundle ${name}: commit what hugs bundle --mode write builds with the declaration`);
  }
  const descriptions = /* @__PURE__ */ new Map();
  const skillNames = /* @__PURE__ */ new Map();
  for (const tool of plugins) {
    const base = join10("plugins", tool);
    if (bundles.has(tool)) {
      checkBundle(hub, tool, bundles.get(tool), bundles, marketOwner(hub), problems, warnings, mode);
      continue;
    }
    const provPath = join10(hub, base, "provenance.json");
    const prov = existsSync6(provPath) ? readJSON2(provPath, problems) : null;
    if (!prov) {
      if (existsSync6(provPath)) continue;
      problems.push(`${base}/provenance.json: missing`);
      continue;
    }
    const err = vetInventory("#Provenance", provPath);
    if (err) {
      problems.push(`${base}/provenance.json: does not match #Provenance:
${err.replace(/^/gm, "    ")}`);
      continue;
    }
    let provSkills;
    try {
      provSkills = recordedSkills(prov, tool).map(([name]) => name);
    } catch (err2) {
      problems.push(err2.message);
      continue;
    }
    skillNames.set(tool, provSkills);
    descriptions.set(tool, agentDescription(hub, tool, provSkills[0], problems));
    const rec = records.get(tool);
    const requireNative = mode === "strict" || dualWriter(prov.publisher, 7) || rec?.profile === "published" && dualWriter(rec.written_by, 7);
    const { plugin: pj, native } = manifests(hub, base, requireNative, problems, !rec);
    digests += checkDigests(hub, tool, prov, problems, native);
    versions.set(tool, prov.version);
    const pjRel = join10(base, CLAUDE);
    const pjPath = join10(hub, pjRel);
    if (!rec) {
      if (native || mode === "strict") problems.push(`${base}: no card catalog/${tool}/index.json; describe in the showcase writes a derived one`);
      else if (!existsSync6(join10(hub, "catalog", tool, "index.json"))) warnings.push(`${base}: no card yet; describe in the showcase writes a derived one`);
      continue;
    }
    const stale = [];
    if (rec.tag !== prov.source.tag) stale.push(`tag ${rec.tag}, provenance.json ${prov.source.tag}`);
    if (rec.sha !== prov.source.commit) stale.push(`sha ${rec.sha}, provenance.json ${prov.source.commit}`);
    if (stale.length) problems.push(`catalog/${tool}/index.json: ${stale.join("; ")}: the card is behind ${base}; publish ${tool} again: run the Hubs workflow (cd.hub.yml) of ${rec.repository} by hand with an empty tag`);
    else if (rec.digest !== prov.digest.value) problems.push(`catalog/${tool}/index.json: digest ${rec.digest}, provenance.json ${prov.digest.value}; publish ${tool} again`);
    if (rec.repository.toLowerCase() !== prov.source.repository.toLowerCase()) {
      warnings.push(`catalog/${tool}/index.json: repository ${rec.repository}, provenance.json ${prov.source.repository} (renamed?)`);
    }
    const recSkills = rec.skills.map((s) => s.name);
    if (!stale.length && recSkills.join(" ") !== provSkills.join(" ")) {
      problems.push(`catalog/${tool}/index.json: skills ${recSkills.join(", ")}, provenance.json ${provSkills.join(", ")}`);
    }
    if (!pj) continue;
    const offRule = [];
    const pjErr = vetInventory("#Plugin", pjPath);
    if (pjErr) offRule.push(`does not match #Plugin:
${pjErr.replace(/^/gm, "    ")}`);
    const owner = rec.repository.split("/")[0];
    const want = {
      version: prov.version,
      description: descriptions.get(tool),
      "author.name": owner,
      "author.url": `https://github.com/${owner}`,
      homepage: rec.project.url ?? void 0,
      license: rec.project.license ?? void 0
    };
    const got = {
      version: pj.version,
      description: pj.description,
      "author.name": pj.author?.name,
      "author.url": pj.author?.url,
      homepage: pj.homepage,
      license: pj.license
    };
    for (const [k, v] of Object.entries(want)) {
      if (v === null) continue;
      if (got[k] !== v) offRule.push(`${k} is ${JSON.stringify(got[k])}, the rule gives ${JSON.stringify(v)}`);
    }
    const identity = [];
    if (pj.name !== tool) identity.push(`name is ${JSON.stringify(pj.name)}, not ${tool}`);
    const repoOK = typeof pj.repository === "string" && (native || mode === "strict" ? pj.repository === `https://github.com/${rec.repository}` : [rec.repository, prov.source.repository].some((r) => `https://github.com/${r}`.toLowerCase() === pj.repository.toLowerCase()));
    if (!repoOK) {
      const want2 = native || mode === "strict" ? `https://github.com/${rec.repository}` : "the one of the card or provenance.json";
      identity.push(`repository is ${JSON.stringify(pj.repository)}, not ${want2}`);
    }
    for (const o of identity) problems.push(`${pjRel}: ${o}`);
    if (!native && offRule.length && mode === "transition" && rec.profile === "derived") {
      for (const o of offRule) warnings.push(`${pjRel}: ${o}; the next publication of ${tool} (publish again) restores the rule`);
    } else {
      for (const o of offRule) problems.push(`${pjRel}: ${o}`);
    }
  }
  for (const tool of records.keys()) {
    if (!plugins.includes(tool)) problems.push(`catalog/${tool}/index.json: no plugins/${tool}/`);
  }
  const mRel = join10(".claude-plugin", "marketplace.json");
  const mPath = join10(hub, mRel);
  let entries = 0;
  if (!existsSync6(mPath)) problems.push(`${mRel}: missing`);
  else {
    const m = readJSON2(mPath, problems, { unique: bundles.size > 0 });
    const err = m && vetInventory("#Marketplace", mPath);
    if (err) problems.push(`${mRel}: does not match #Marketplace:
${err.replace(/^/gm, "    ")}`);
    else if (m) {
      const seen = /* @__PURE__ */ new Set();
      for (const p of m.plugins) {
        entries++;
        if (seen.has(p.name)) problems.push(`${mRel}: ${p.name} twice`);
        seen.add(p.name);
        if (!plugins.includes(p.name)) {
          problems.push(`${mRel}: ${p.name} has no plugins/${p.name}/`);
          continue;
        }
        if (bundles.has(p.name)) {
          if (p.description !== bundles.get(p.name).description) problems.push(`${mRel}: ${p.name}: the description is not the one of the bundle in hugs.json`);
          continue;
        }
        const rule = descriptions.get(p.name);
        if (rule === null || rule === void 0 || p.description === rule) continue;
        if (mode === "transition" && (records.get(p.name)?.profile ?? "derived") === "derived") {
          warnings.push(`${mRel}: ${p.name}: the description is not the one of its main SKILL.md; the next publication of ${p.name} (publish again) restores the rule`);
          continue;
        }
        problems.push(`${mRel}: ${p.name}: the description is not the one of its main SKILL.md`);
      }
      for (const tool of plugins) {
        if (!seen.has(tool)) problems.push(`${mRel}: no entry for plugins/${tool}/`);
      }
    }
  }
  const notices = [];
  const byName = /* @__PURE__ */ new Map();
  for (const [tool, names2] of skillNames) for (const name of names2) byName.set(name, [...byName.get(name) || [], tool]);
  for (const [name, tools] of [...byName].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (tools.length > 1) notices.push(sameSkill(name, tools));
  }
  const refs = [];
  const histories = checkHistory(hub, records, plugins, problems, refs);
  const tags = checkTags(hub, versions, refs, problems, warnings, mode, bundles);
  const lines = checkOwnership(hub, problems, bundles);
  const summary = `${records.size} cards (${counts.published} published, ${counts.derived} derived), ${plugins.length} plugins (${[...bundles.keys()].filter((b) => plugins.includes(b)).length} bundles), ${digests} skill folders hashed, ${histories} files of versions, ${tags} tags, ${entries} marketplace entries, ${lines} lines of ${FILE}, mode ${mode}`;
  return { ok: problems.length === 0, problems, warnings, notices, summary };
}
var sameSkill = (name, tools) => `skill ${name} is in the plugins ${tools.join(", ")}; the marketplace keeps them apart (${tools.map((t) => `${t}:${name}`).join(", ")}), but the skills CLI installs only the first of two skills of one name`;
function report({ problems, warnings, notices = [], summary }, write = (s) => process.stdout.write(s)) {
  for (const n of notices) write(`notice: ${n}
`);
  for (const w of warnings) write(`warning: ${w}
`);
  for (const p of problems) write(`FAIL ${p}
`);
  if (problems.length) {
    write(`FAIL ${problems.length} problem(s); ${summary}
`);
    return 1;
  }
  write(`OK ${summary}
`);
  return 0;
}
function main4() {
  try {
    process.exit(report(vet(parseArgs(process.argv.slice(2)))));
  } catch (err) {
    process.stderr.write(`${err.message}
`);
    process.exit(2);
  }
}

// scripts/describe.mjs
var Skip = class extends Error {
};
var skip = (reason) => {
  throw new Skip(reason);
};
var readJSON3 = (bytes) => bytes ? JSON.parse(bytes.toString("utf8")) : null;
var ofContract = (record) => record?.schema === CONTRACT && record.type === TYPE && !Object.hasOwn(record, "link") && !Object.hasOwn(record, "publisher");
function decide(previous2, { schema = CONTRACT, accepts = [CONTRACT], ofContract: isCard = () => true } = {}) {
  if (previous2 && previous2.profile === "published" && !isCard(previous2)) return "previous";
  if (previous2 && typeof previous2.schema === "number" && previous2.schema > schema) return "skipped";
  if (previous2 && accepts.includes(previous2.schema) && previous2.profile === "published") return "kept";
  return previous2 ? "replaced-by-derived" : "written";
}
function linksFor(files, id, repository) {
  const out = [];
  for (const file2 of files || []) {
    let link2 = id != null ? file2[String(id)] : void 0;
    if (!link2 && repository) link2 = Object.values(file2).find((l) => typeof l?.repository === "string" && l.repository.toLowerCase() === repository.toLowerCase());
    if (link2 && typeof link2 === "object" && !Array.isArray(link2)) {
      const { repository: _, ...ref } = link2;
      out.push(ref);
    }
  }
  return out;
}
function hubGit(root) {
  const git = (...args) => execFileSync2("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return {
    // [{ tag: 'vX.Y.Z', ref: '<tool>--vX.Y.Z', date }]
    tags(tool) {
      let out = "";
      try {
        out = git("for-each-ref", "--format=%(refname:short) %(creatordate:iso-strict)", `refs/tags/${tool}--v*`);
      } catch {
        return [];
      }
      return out.split("\n").filter(Boolean).map((l) => {
        const [ref, date] = l.split(" ");
        return { ref, tag: ref.slice(tool.length + 2), date: new Date(date).toISOString().replace(/\.\d{3}Z$/, "Z") };
      }).filter((t) => /^v\d+\.\d+\.\d+$/.test(t.tag));
    },
    show(ref, path2) {
      try {
        return Buffer.from(git("show", `${ref}:${path2}`));
      } catch {
        return null;
      }
    }
  };
}
var rangeOf = (bytes) => {
  if (!bytes) return null;
  try {
    const r = parseFrontmatter(bytes.toString("utf8")).data?.metadata?.["tool-version-range"];
    return typeof r === "string" && r ? r : null;
  } catch {
    return null;
  }
};
async function historyOfVersion({ tool, version, record, source, git, publisher, warnings }) {
  const prov = readJSON3(git.show(version.ref, `${PLUGINS}/${tool}/provenance.json`));
  if (!prov?.source?.commit || prov.source.tag !== version.tag) {
    warnings.push({ field: `history.${version.tag}`, class: "warning", code: "history", detail: `${version.ref} holds no provenance.json of ${version.tag}; no history file` });
    return null;
  }
  const resolved = await source.resolveTag(version.tag);
  if (!resolved || resolved.commit !== prov.source.commit) {
    warnings.push({ field: `history.${version.tag}`, class: "warning", code: "history", detail: `the tag ${version.tag} of ${record.repository} is not the commit ${prov.source.commit} of provenance.json; no history file` });
    return null;
  }
  const rel = await source.release(version.tag);
  const facts = releaseOnly(record.repository, version.tag, rel);
  const skills = recordedSkills(prov, tool).map(([name]) => name);
  const range = rangeOf(git.show(version.ref, `${PLUGINS}/${tool}/skills/${skills[0]}/SKILL.md`));
  const file2 = historyOf(
    {
      repository_id: record.repository_id,
      tag: version.tag,
      sha: resolved.commit,
      published_at: facts.published_at,
      slogan: facts.slogan,
      links: { release: facts.release },
      profile: "derived",
      written_by: publisher,
      skills: skills.map((name) => ({ name })),
      tool_version_range: range
    },
    { listedAt: version.date, ref: version.ref }
  );
  return file2;
}
function releaseOnly(repository, tag, rel) {
  const { core } = buildCore(
    { repo: { id: 1, full_name: repository, topics: [] }, release: releaseOf(tag, "0".repeat(40), rel && !rel.draft && !rel.prerelease ? rel : null, true), readme: null, thumb: null }
  );
  return { published_at: core.published_at, slogan: core.slogan, release: core.links.release };
}
var OWN = { ofContract };
async function describeTool(tool, { hub, sourceFor, links, git, publisher, log, showcase, vet: vet2, names: names2 }) {
  const prov = readJSON3(await hub.read(`${PLUGINS}/${tool}/provenance.json`));
  if (!prov) skip("no provenance.json");
  if (prov.schema !== 1 || !prov.source?.tag || !prov.source?.commit) skip("provenance.json is not of schema 1");
  const rec = readJSON3(await hub.read(`catalog/${tool}/index.json`));
  const action = decide(rec, OWN);
  if (action === "previous") skip(`a published card of a contract before ${CONTRACT} (with link or publisher); publish ${tool} again with this version`);
  if (action === "skipped") skip(`the record is of schema ${rec.schema}, newer than this package knows`);
  const warnings = [];
  const files = /* @__PURE__ */ new Map();
  let record = rec;
  const line2 = names2.get(tool);
  let owner = null;
  if (action === "kept") {
    const wrong = line2 ? recordProblem(names2, tool, rec.repository_id) : null;
    if (wrong) skip(`catalog/${tool}/index.json: ${wrong}`);
    if (!line2) owner = { id: rec.repository_id, label: rec.repository };
    if (rec.tag !== prov.source.tag) warnings.push({ field: "tag", class: "warning", code: "behind", detail: `the published record is of ${rec.tag}, the artifact of ${prov.source.tag}; the next publication brings it up` });
  } else {
    let id = line2 ? line2.id : ofContract(rec) && Number.isSafeInteger(rec.repository_id) ? rec.repository_id : await historyId(hub, tool);
    const source2 = sourceFor(id ?? prov.source.repository);
    const repo = await source2.repo();
    if (id === null) {
      id = repo.id;
      warnings.push({ field: "repository_id", class: "warning", code: "by-name", detail: `no card or file of a version gives the repository of ${tool}: ${id}, read by the name ${prov.source.repository} of provenance.json; make sure it is the publisher's (a name can move to another repository, an id does not)` });
    } else if (repo.full_name.toLowerCase() !== prov.source.repository.toLowerCase()) {
      warnings.push({ field: "repository", class: "warning", code: "renamed", detail: `provenance.json names ${prov.source.repository}, the repository ${id} is ${repo.full_name}` });
    }
    if (!line2) owner = { id, label: repo.full_name };
    const tag = prov.source.tag;
    const resolved = await source2.resolveTag(tag);
    if (!resolved) skip(`${repo.full_name}: tag ${tag} of provenance.json not found`);
    if (resolved.commit !== prov.source.commit) skip(`${repo.full_name}: tag ${tag} points at ${resolved.commit}, provenance.json at ${prov.source.commit}`);
    const rel = await source2.release(tag);
    const readme2 = await source2.file("README.md", resolved.commit);
    const thumbBytes = await source2.file("docs/public/thumb.png", resolved.commit);
    const { core, diagnostics } = buildCore(
      { repo, release: releaseOf(tag, resolved.commit, rel && !rel.draft ? rel : null, resolved.annotated), readme: readme2, thumb: thumbBytes, guideFile: await source2.guide(resolved.commit) }
    );
    warnings.push(...diagnostics);
    const ordered = recordedSkills(prov, tool).map(([name]) => name);
    const skills = [];
    let range = null;
    for (const [i, name] of ordered.entries()) {
      const meta = skillMeta(readTree(join11(hub.root, PLUGINS, tool, "skills", name)), i);
      warnings.push(...meta.warnings);
      skills.push({ name, summary: meta.summary, platforms: meta.platforms });
      if (i === 0) range = meta.range;
    }
    let neighbors = [];
    const found = linksFor(links, repo.id, repo.full_name);
    if (found.length) {
      try {
        const nb = neighborsOf(found, { showcase, vet: vet2 });
        neighbors = nb.neighbors;
        warnings.push(...nb.notes.map((detail) => ({ field: "neighbors", class: "warning", code: "neighbors", detail })));
      } catch (err) {
        if (!(err instanceof NeighborsError)) throw err;
        warnings.push({ field: "neighbors", class: "warning", code: "neighbors", detail: `${err.message}; the card has no neighbours` });
      }
    }
    record = assemble({ profile: "derived", writtenBy: publisher, tool, core, neighbors, skills, range, platforms: null, surface: null, guide: null, digest: prov.digest?.value });
    const wrong = vet2("#SkillsRecord", record, "index.json");
    if (wrong.length) skip(`its derived card does not pass #SkillsRecord of the contract:
${wrong.join("\n")}`);
    files.set(`catalog/${tool}/index.json`, Buffer.from(formatRecord(record)));
    if (record.thumb) files.set(`catalog/${tool}/thumb.png`, thumbBytes);
    const { paths } = await hub.state();
    for (const p of paths) if (p.startsWith(`catalog/${tool}/`) && !files.has(p)) files.set(p, null);
  }
  const source = sourceFor(record.repository_id);
  const versions = git.tags(tool);
  if (!versions.some((v) => v.tag === prov.source.tag)) versions.push({ ref: null, tag: prov.source.tag, date: null });
  versions.sort((a, b) => compareVersions(a.tag.slice(1), b.tag.slice(1)));
  let written = 0;
  for (const version of versions) {
    const path2 = historyPath(tool, version.tag);
    if (await hub.read(path2)) continue;
    let file2 = null;
    if (version.tag === record.tag) {
      file2 = historyOf(record, { listedAt: version.date, notes: notesOf(record), ref: version.ref });
    } else if (version.ref) {
      file2 = await historyOfVersion({ tool, version, record, source, git, publisher, warnings });
    }
    if (file2) {
      const wrong = vet2("#SkillsVersion", file2, `${version.tag}.json`);
      if (wrong.length) {
        warnings.push({ field: `history.${version.tag}`, class: "warning", code: "history", detail: `${path2} does not pass #SkillsVersion of the contract; not written:
${wrong.join("\n")}` });
        continue;
      }
      files.set(path2, Buffer.from(formatRecord(file2)));
      written++;
    }
  }
  log(`${tool}: ${action} (${record.repository}@${record.tag}); history: ${written} new file(s) of ${versions.length} version(s)`);
  return { files, warnings, action, owner };
}
async function historyId(hub, tool) {
  const { paths } = await hub.state();
  const ids = /* @__PURE__ */ new Set();
  for (const p of paths.filter((x) => x.startsWith(`history/${tool}/`) && x.endsWith(".json"))) {
    let file2 = null;
    try {
      file2 = readJSON3(await hub.read(p));
    } catch {
    }
    if (Number.isSafeInteger(file2?.repository_id)) ids.add(file2.repository_id);
  }
  if (ids.size > 1) skip(`the files of the versions of ${tool} name ${ids.size} repositories; a plugin name belongs to one repository: fix history/${tool}/ first`);
  return ids.size ? [...ids][0] : null;
}
async function seedOwnership(hub) {
  const { paths } = await hub.state();
  const ids = /* @__PURE__ */ new Map();
  const labels = /* @__PURE__ */ new Map();
  const fileOf = async (p) => {
    try {
      return readJSON3(await hub.read(p));
    } catch {
      return null;
    }
  };
  for (const p of paths.filter((x) => /^(catalog\/[^/]+\/index\.json|history\/[^/]+\/[^/]+\.json)$/.test(x)).sort()) {
    const [dir, name] = p.split("/");
    const v = await fileOf(p);
    if (!Number.isSafeInteger(v?.repository_id) || v.repository_id <= 0) continue;
    if (!ids.has(name)) ids.set(name, /* @__PURE__ */ new Set());
    ids.get(name).add(v.repository_id);
    if (dir === "catalog" && typeof v.repository === "string") labels.set(name, v.repository);
  }
  const names2 = /* @__PURE__ */ new Map();
  for (const [name, set] of ids) {
    if (set.size > 1) throw new Error(`describe: ${FILE} is missing, and the records of ${name} name the repositories ${[...set].join(", ")}: a maintainer writes the line of ${name}`);
    const one = /* @__PURE__ */ new Map([[name, { id: [...set][0], label: labels.get(name) }]]);
    if (labels.has(name) && !parse(serialize(one)).error) names2.set(name, one.get(name));
  }
  return names2;
}
async function describe2({ root, tool = null, links = [], repository = null }, { sourceFor, git = hubGit(root), log = console.log, publisher = PUBLISHER, cue = () => ensureCue() } = {}) {
  const bin = await cue();
  const vet2 = (definition, value, name) => vetValue(bin, definition, value, name);
  const hub = localHub(root);
  const { paths } = await hub.state();
  const tools = [...new Set(paths.filter((p) => /^plugins\/[^/]+\/provenance\.json$/.test(p)).map((p) => p.split("/")[1]))].sort();
  const chosen = tool ? tools.filter((t) => t === tool) : tools;
  if (tool && !chosen.length) throw new Error(`${tool}: no plugins/${tool}/provenance.json in the hub`);
  const held = await hub.read(FILE);
  const parsed = held ? parse(held.toString("utf8")) : { names: await seedOwnership(hub) };
  if (parsed.error) throw new Error(`describe: ${parsed.error}`);
  const names2 = parsed.names;
  const changes = /* @__PURE__ */ new Map();
  const described = [];
  const skipped2 = [];
  const warnings = [];
  let claimed = 0;
  for (const t of chosen) {
    try {
      const out = await describeTool(t, { hub, sourceFor, links, git, publisher, log, showcase: repository, vet: vet2, names: names2 });
      if (out.owner) {
        names2.set(t, out.owner);
        claimed++;
        log(`${t}: ${FILE} gets its line, repository ${out.owner.id} (${out.owner.label}); review it with the rest`);
      }
      for (const [p, b] of out.files) changes.set(p, b);
      warnings.push(...out.warnings.map((w) => ({ tool: t, ...w })));
      described.push({ tool: t, action: out.action });
    } catch (err) {
      const reason = err instanceof Skip ? err.message : `error: ${err.message}`;
      log(`${t}: skipped: ${reason}`);
      skipped2.push({ tool: t, reason });
    }
  }
  if (claimed || !held) changes.set(FILE, Buffer.from(serialize(names2)));
  for (const [p, b] of [...changes]) {
    const cur = await hub.read(p);
    if (b === null && cur === null || b !== null && cur !== null && b.equals(cur)) changes.delete(p);
  }
  return { changes, described, skipped: skipped2, warnings };
}
var message = (described, changes, publisher = PUBLISHER) => `chore(hub): describe ${described.length} tool(s)

${described.map((d) => `- ${d.tool}: ${d.action}`).join("\n")}
${changes.size} file(s) changed

Described-by: ${publisher}`;
function writeChanges(dir, changes) {
  for (const [p, b] of changes) {
    const file2 = join11(dir, ...p.split("/"));
    if (b === null) rmSync4(file2, { force: true });
    else {
      mkdirSync4(dirname4(file2), { recursive: true });
      writeFileSync5(file2, b);
    }
  }
}
async function run(opts, { sourceFor, git, log = console.log, write = (s) => process.stdout.write(s) } = {}) {
  const res = await describe2(opts, { sourceFor, git, log });
  for (const w of res.warnings) log(`warning: ${w.tool}: ${w.field}: ${w.class}${w.detail ? `: ${w.detail}` : ` (${w.code})`}`);
  if (!res.changes.size) {
    log("describe: nothing to change");
    return { ok: true, ...res };
  }
  if (opts.out) {
    writeChanges(opts.out, res.changes);
    log(`describe: ${res.changes.size} file(s) written to ${opts.out}; the checkout is as it was`);
    return { ok: true, ...res };
  }
  writeChanges(opts.root, res.changes);
  const checked = vet({ hub: opts.root });
  report(checked, write);
  log(checked.ok ? `describe: ${res.changes.size} file(s) written; review and commit them:

${message(res.described, res.changes)}` : "describe: the check of the working copy failed; fix it before a commit");
  return { ok: checked.ok, ...res, checked };
}
function originOf(root) {
  try {
    const url = execFileSync2("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(url)?.[1] || null;
  } catch {
    return null;
  }
}
function parseArgs2(args) {
  const opts = { root: null, tool: null, links: [], out: null, offline: null, repository: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = () => {
      if (i + 1 >= args.length) throw new Error(`describe: ${a} needs a value`);
      return args[++i];
    };
    if (a === "--tool") opts.tool = value();
    else if (a === "--repository") opts.repository = value();
    else if (a === "--out") opts.out = resolve3(value());
    else if (a === "--offline") opts.offline = resolve3(value());
    else if (a === "--links") {
      const file2 = JSON.parse(readFileSync10(value(), "utf8"));
      if (!file2 || typeof file2 !== "object" || Array.isArray(file2)) throw new Error(`describe: --links ${args[i]}: not a JSON object of repository ids and links`);
      opts.links.push(file2);
    } else if (a.startsWith("--")) throw new Error(`describe: unknown option ${a}`);
    else if (opts.root === null) opts.root = resolve3(a);
    else throw new Error(`describe: one hub checkout, not ${a}`);
  }
  opts.root ??= resolve3(".");
  if (!existsSync7(join11(opts.root, PLUGINS))) throw new Error(`describe: ${opts.root} has no ${PLUGINS}/`);
  opts.repository ??= originOf(opts.root);
  if (!opts.repository) throw new Error("describe: the checkout has no origin on GitHub; name the showcase with --repository owner/name");
  return opts;
}
function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync2("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}
async function main5() {
  try {
    const opts = parseArgs2(process.argv.slice(2));
    let sourceFor;
    if (opts.offline) {
      const index = snapshotIndex(opts.offline);
      sourceFor = (ref) => snapshotSource(String(ref).includes("/") ? index.byName.get(String(ref).toLowerCase()) : index.byId.get(String(ref)));
    } else {
      const api = client(token());
      sourceFor = (id) => githubSource(api.rest, id, api.raw);
    }
    const res = await run(opts, { sourceFor });
    if (!res.ok) process.exit(1);
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
if (isMain(import.meta.url)) main5();

// scripts/claude-validate.mjs
import { execFileSync as execFileSync3 } from "node:child_process";
import { join as join12 } from "node:path";
var EMPTY = "Marketplace has no plugins defined";
function findings(report2) {
  const out = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    for (const kind of ["errors", "warnings"]) {
      for (const f of Array.isArray(node[kind]) ? node[kind] : []) {
        out.push({ kind, path: f.path, message: f.message, file: node.file });
      }
    }
    for (const [k, v] of Object.entries(node)) if (k !== "errors" && k !== "warnings") visit(v);
  };
  visit(report2);
  return out;
}
function blocking(report2, { emptyCatalog }) {
  return findings(report2).filter(
    (f) => !(emptyCatalog && f.kind === "warnings" && f.path === "plugins" && f.message === EMPTY)
  );
}
function run2(target) {
  const [cmd, ...pre] = (process.env.CLAUDE || "claude").split(" ");
  let stdout;
  try {
    stdout = execFileSync3(cmd, [...pre, "plugin", "validate", "--json", target], { encoding: "utf8" });
  } catch (err) {
    stdout = err.stdout;
    if (!stdout) throw err;
  }
  return JSON.parse(stdout);
}
function main6() {
  const root = process.cwd();
  const emptyCatalog = readJSON(join12(root, MARKETPLACE)).plugins.length === 0;
  const targets = [".", ...published(root).map((name) => `plugins/${name}`)];
  let failed = false;
  for (const target of targets) {
    const report2 = run2(target);
    const problems = blocking(report2, { emptyCatalog });
    for (const p of problems) console.error(`${target}: ${p.kind.slice(0, -1)}: ${p.path}: ${p.message}`);
    if (problems.length || report2.success === false) failed = true;
    else console.log(`${target}: valid`);
  }
  if (failed) process.exit(1);
}
if (isMain(import.meta.url)) main6();

// scripts/inspect.mjs
import { appendFileSync as appendFileSync4, existsSync as existsSync8, lstatSync as lstatSync6, readdirSync as readdirSync7, readFileSync as readFileSync11 } from "node:fs";
import { join as join13 } from "node:path";
function inspect(root, tool) {
  if (!isSkillName(tool)) return { errors: [`${JSON.stringify(tool)} is not a tool name`] };
  const at = `${PLUGINS}/${tool}`;
  const base = join13(root, PLUGINS, tool);
  if (!existsSync8(join13(base, "provenance.json"))) return { errors: [`${at}/provenance.json: missing; ${tool} is not published here`] };
  for (const [path2, name] of [[join13(root, PLUGINS), PLUGINS], ...["", "/provenance.json", "/skills"].map((rel) => [base + rel, at + rel])]) {
    if (existsSync8(path2) && lstatSync6(path2).isSymbolicLink()) return { errors: [`${name}: a symbolic link, not read`] };
  }
  let prov;
  try {
    prov = readJSON(join13(base, "provenance.json"));
  } catch (err) {
    return { errors: [`${at}/provenance.json: ${err.message}`] };
  }
  const where = `${at}/provenance.json`;
  if (!prov || typeof prov !== "object" || Array.isArray(prov)) return { errors: [`${where}: must be a JSON object`] };
  if (prov.schema !== PROVENANCE_SCHEMA) return { errors: [`${where}: schema ${JSON.stringify(prov.schema)} is not ${PROVENANCE_SCHEMA}`] };
  if (prov.tool !== tool) return { errors: [`${where}: tool must be ${tool}`] };
  let list;
  try {
    list = recordedSkills(prov, tool);
  } catch (err) {
    return { errors: [err.message] };
  }
  const errors = [];
  const version = prov.version;
  if (typeof version !== "string" || version.startsWith("v") || !parseVersion(version)) errors.push(`${where}: version must be a semantic version`);
  const source = prov.source || {};
  if (!isRepository(source.repository)) errors.push(`${where}: source.repository must be owner/repo`);
  if (source.tag !== `v${version}`) errors.push(`${where}: source.tag must be v${version}`);
  if (typeof source.commit !== "string" || !/^[0-9a-f]{40}$/.test(source.commit)) errors.push(`${where}: source.commit must be a full SHA`);
  if (prov.digest?.algorithm !== DIGEST_ALGORITHM) errors.push(`${where}: digest.algorithm must be ${DIGEST_ALGORITHM}`);
  const dir = join13(base, "skills");
  const entries = existsSync8(dir) ? readdirSync7(dir, { withFileTypes: true }) : [];
  const recorded = new Set(list.map(([n]) => n));
  for (const e of entries) {
    if (!e.isDirectory()) errors.push(`${at}/skills/${e.name}: not a skill folder`);
    else if (!recorded.has(e.name)) errors.push(`${at}/skills/${e.name}: not listed in provenance.json`);
  }
  const present = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
  const payloads = /* @__PURE__ */ new Map();
  for (const [name, { digest }] of list) {
    if (!present.has(name)) {
      errors.push(`${at}/skills/${name}: missing; provenance.json lists it`);
      continue;
    }
    let actual;
    try {
      actual = digestDir(join13(dir, name));
      payloads.set(name, readFileSync11(join13(dir, name, "SKILL.md")));
    } catch (err) {
      errors.push(`${at}/skills/${name}/${err.message}`);
      continue;
    }
    if (actual !== digest) errors.push(`${at}/skills/${name}: files hash to ${actual}, provenance.json records ${digest}`);
  }
  if (errors.length) return { errors };
  try {
    const primaryDescription = () => parseFrontmatter(payloads.get(list[0][0]).toString("utf8")).data.description;
    if (checkRelease(root, at, prov, primaryDescription, errors)) {
      for (const [name, bytes] of payloads) {
        const problem = bodyProblem(bytes);
        if (problem) errors.push(`${at}/skills/${name}/SKILL.md: ${problem}`);
      }
    }
  } catch (err) {
    errors.push(`${at}: ${err.message}`);
  }
  if (errors.length) return { errors };
  return {
    record: {
      tool,
      version,
      source: { repository: source.repository, tag: source.tag, commit: source.commit },
      skills: Object.fromEntries(list.map(([n, { path: path2, digest }]) => [n, { path: path2, digest }]))
    }
  };
}
function outputs(record) {
  const skills = Object.entries(record.skills);
  return {
    version: record.version,
    "source-repository": record.source.repository,
    "source-tag": record.source.tag,
    "source-commit": record.source.commit,
    "skills-paths": JSON.stringify(Object.fromEntries(skills.map(([n, s]) => [n, s.path]))),
    "skills-digests": JSON.stringify(Object.fromEntries(skills.map(([n, s]) => [n, s.digest])))
  };
}
function main7() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error("usage: octolab-skills inspect <tool>");
    process.exit(2);
  }
  const { errors, record } = inspect(process.cwd(), args[0]);
  if (errors) {
    for (const e of errors) console.error(`::error::${e}`);
    process.exit(1);
  }
  console.log(JSON.stringify(record, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync4(process.env.GITHUB_OUTPUT, Object.entries(outputs(record)).map(([k, v]) => `${k}=${v}
`).join(""));
  }
}
if (isMain(import.meta.url)) main7();

// scripts/discovery.mjs
import { existsSync as existsSync9, readdirSync as readdirSync8, readFileSync as readFileSync12 } from "node:fs";
import { join as join14, resolve as resolve4 } from "node:path";
var readJSON4 = (path2) => JSON.parse(readFileSync12(path2, "utf8"));
function publishedSkills(hub) {
  const out = /* @__PURE__ */ new Map();
  const dir = join14(hub, PLUGINS);
  const tools = existsSync9(dir) ? readdirSync8(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
  for (const tool of tools) {
    const prov = join14(dir, tool, "provenance.json");
    if (!existsSync9(prov)) continue;
    for (const [name] of recordedSkills(readJSON4(prov), tool)) out.set(`${tool}/${name}`, { tool, name, path: `${PLUGINS}/${tool}/skills/${name}` });
  }
  for (const [bundle, { skills }] of declaredBundles(hub)) {
    if (!tools.includes(bundle) || existsSync9(join14(dir, bundle, "provenance.json"))) continue;
    out.set(`${bundle}/${bundle}`, { tool: bundle, name: bundle, path: `${PLUGINS}/${bundle}/skills/${bundle}`, bundle });
    for (const [name, from] of skills) out.set(`${bundle}/${name}`, { tool: bundle, name, path: `${PLUGINS}/${bundle}/skills/${name}`, bundle, from });
  }
  return out;
}
var pluginOf = (s) => {
  if (typeof s.pluginName === "string" && s.pluginName) return s.pluginName;
  const m = typeof s.path === "string" ? /^plugins\/([^/]+)\/skills\/([^/]+)$/.exec(s.path) : null;
  return m && m[2] === s.name ? m[1] : null;
};
function listingSkills(listing) {
  const skills = Array.isArray(listing) ? listing : listing?.skills;
  if (!Array.isArray(skills)) throw new Error("the listing is neither an array of skills nor { skills: [...] } (resolveSource of the skills CLI)");
  for (const [i, s] of skills.entries()) {
    if (!s || typeof s.name !== "string" || !s.name) throw new Error(`the listing: skills[${i}] has no name`);
  }
  return skills;
}
function discovery({ hub, listing }) {
  const problems = [];
  const warnings = [];
  if (!existsSync9(hub)) return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no hub at ${hub}` };
  let found;
  try {
    found = listingSkills(listing);
  } catch (err) {
    return { ok: false, problems: [err.message], warnings, summary: "no listing" };
  }
  if (!Array.isArray(listing)) {
    if (listing.source?.type !== void 0 && listing.source.type !== "local") problems.push(`the listing is of a ${listing.source.type} source (${listing.source.url ?? listing.source.input}), not of the hub checkout`);
    const url = listing.source?.url;
    if (listing.source?.type === "local" && typeof url === "string" && url !== "<hub>" && resolve4(url) !== resolve4(hub)) warnings.push(`the listing is of ${url}, not of ${resolve4(hub)}`);
    for (const w of listing.warnings || []) warnings.push(`skills CLI: ${w?.code ? `${w.code}: ` : ""}${w?.message ?? w}`);
  }
  let want;
  try {
    want = publishedSkills(hub);
  } catch (err) {
    return { ok: false, problems: [err.message], warnings, summary: "invalid plugin inventory" };
  }
  let market = /* @__PURE__ */ new Map();
  try {
    market = new Map(readJSON4(join14(hub, MARKETPLACE)).plugins.map((p) => [p.name, p.source]));
  } catch {
    problems.push(`${MARKETPLACE}: missing or not JSON`);
  }
  const byName = /* @__PURE__ */ new Map();
  for (const w of want.values()) byName.set(w.name, [...byName.get(w.name) || [], w]);
  const label = (w) => byName.get(w.name).length > 1 ? `${w.tool}:${w.name}` : w.name;
  const notices = [];
  for (const [name, ws] of byName) {
    const apart = ws.filter((w) => !(w.from && ws.some((o) => o !== w && `${o.tool}:${o.name}` === w.from)));
    if (apart.length > 1) notices.push(sameSkill(name, apart.map((w) => w.tool)));
  }
  const seen = /* @__PURE__ */ new Set();
  const covered = /* @__PURE__ */ new Set();
  for (const s of found) {
    const candidates = byName.get(s.name) || [];
    const plugin = pluginOf(s);
    const w = plugin && want.get(`${plugin}/${s.name}`) || (candidates.length === 1 ? candidates[0] : null);
    if (!w) {
      problems.push(`${s.name}: found by the skills CLI${s.path ? ` at ${s.path}` : ""}, but no provenance.json of the hub lists it${candidates.length > 1 ? ` there (it lists ${candidates.map((c) => c.path).join(", ")})` : ""}`);
      continue;
    }
    const key = `${w.tool}/${w.name}`;
    if (seen.has(key)) problems.push(`${label(w)}: listed twice`);
    seen.add(key);
    for (const d of s.duplicates || []) {
      const other = candidates.find((c) => c !== w && c.path === d);
      if (other) covered.add(`${other.tool}/${other.name}`);
      else problems.push(`${label(w)}: declared again in ${d}; the skills CLI installs only the first`);
    }
    if (s.path === void 0) warnings.push(`${label(w)}: the listing has no path (a well-known source?); not compared`);
    else if (s.path !== w.path) problems.push(`${label(w)}: found at ${s.path}, published at ${w.path}`);
    if (s.pluginName !== void 0 && s.pluginName !== w.tool) problems.push(`${label(w)}: plugin ${s.pluginName}, published under ${w.tool}`);
  }
  for (const [key, w] of want) if (!seen.has(key) && !covered.has(key)) problems.push(`${label(w)}: published at ${w.path}, but the skills CLI does not find it`);
  for (const tool of new Set([...want.values()].map((w) => w.tool))) {
    if (!market.has(tool)) problems.push(`${tool}: no entry in ${MARKETPLACE}`);
    else if (market.get(tool) !== `./${PLUGINS}/${tool}`) problems.push(`${tool}: ${MARKETPLACE} points at ${JSON.stringify(market.get(tool))}, not ./${PLUGINS}/${tool}`);
  }
  const version = Array.isArray(listing) ? null : listing.version || null;
  const summary = `${found.length} skill(s) found${version ? ` by skills ${version}` : ""}, ${want.size} published, ${market.size} marketplace entries`;
  return { ok: problems.length === 0, problems, warnings, notices, summary };
}
function main8() {
  const [hub, path2] = process.argv.slice(2);
  if (!hub || !path2) {
    console.error("usage: discovery <hub checkout> <listing.json>");
    process.exit(2);
  }
  let listing;
  try {
    listing = readJSON4(path2);
  } catch (err) {
    console.error(`FAIL ${path2}: ${err.message}`);
    process.exit(1);
  }
  const res = discovery({ hub, listing });
  for (const n of res.notices || []) console.log(`notice: ${n}`);
  for (const w of res.warnings) console.log(`warning: ${w}`);
  for (const p of res.problems) console.log(`FAIL ${p}`);
  console.log(`${res.ok ? "OK" : `FAIL ${res.problems.length} problem(s);`} ${res.summary}`);
  if (!res.ok) process.exit(1);
}
if (isMain(import.meta.url)) main8();

// scripts/command.mjs
var commands = { check: main2, publish: main, link: main3, describe: main5, vet: main4, "claude-validate": main6, inspect: main7, discovery: main8 };
var [command] = process.argv.splice(2, 1);
if (!Object.hasOwn(commands, command)) {
  console.error(`usage: octolab-skills ${Object.keys(commands).join(" | ")}`);
  process.exit(2);
}
await commands[command]();
