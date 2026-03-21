#!/usr/bin/env node

// schema/provenance.mjs
var NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
function isRelativePath(path) {
  return typeof path === "string" && path !== "" && !path.startsWith("/") && !path.split("/").includes("..");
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
  for (const [n, { path }] of list) {
    if (!isSkillName(n)) throw new Error(`${at}: ${JSON.stringify(n)} is not a skill name`);
    if (!isRelativePath(path)) throw new Error(`${at}: skill ${n} has a path outside the repository`);
    if (path !== `skills/${n}`) throw new Error(`${at}: skill ${n} must have path skills/${n}`);
  }
  if (record.tool !== tool) throw new Error(`${at}: tool must be ${tool}`);
  if (!list.length) throw new Error(`${at}: skills must not be empty`);
  const [primary, first] = list[0];
  if (first.path !== record.source?.path || first.digest !== record.digest?.value) {
    throw new Error(`${at}: skills.${primary} must match source.path and digest`);
  }
  return list;
}

// scripts/vet.mjs
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync as lstatSync3, readdirSync as readdirSync2, readFileSync as readFileSync2, realpathSync, statSync } from "node:fs";
import { join as join4, relative } from "node:path";

// schema/manifests.mjs
import { isUtf8 } from "node:buffer";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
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
  if (!isUtf8(bytes)) throw new Error("invalid UTF-8");
  const text = bytes.toString("utf8");
  const value = JSON.parse(text);
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("not a JSON object");
  const twice = unique ? duplicateKey(text) : null;
  if (twice !== null) throw new Error(`the key ${JSON.stringify(twice)} twice; JSON.parse and cue would read it apart`);
  return value;
}
function localManifest(root, base, rel) {
  const path = join(root, base, rel);
  const dir = lstatSync(join(root, base, rel.split("/")[0]), { throwIfNoEntry: false });
  if (!dir) return null;
  if (!dir.isDirectory() || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error("missing or not a regular file");
  return readFileSync(path);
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

// scripts/contract.mjs
import { mkdtempSync as mkdtempSync2, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir } from "node:os";
import { join as join3 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// node_modules/@octolab/hugs/record-core/contract.mjs
var CONTRACT = 1;

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync } from "node:child_process";
import { lstatSync as lstatSync2, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join as join2 } from "node:path";
import { fileURLToPath } from "node:url";
var CueError = class extends Error {
};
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
  return dirname(fileURLToPath(new URL("core.cue", url)));
}
function schemaFiles(directory) {
  return readdirSync(directory).filter((name) => name.endsWith(".cue")).sort().map((name) => join2(directory, name));
}
function vetFiles(cue, definition, schemas, files, options) {
  if (files.length === 0) return [];
  const positional = [...schemas, ...files].map((file) => file.startsWith("-") ? `./${file}` : file);
  return cueVet(cue, ["-c", "-d", definition, ...positional], options);
}

// scripts/contract.mjs
var TYPE = "skills";
var PACKAGE = schemaFiles(schemaDirectory(import.meta.url));
var INVENTORY = fileURLToPath2(new URL("../schema/inventory.cue", import.meta.url));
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
  const dir = mkdtempSync2(join3(tmpdir(), "skills-contract-"));
  try {
    const file = join3(dir, name);
    writeFileSync2(file, JSON.stringify(value, null, 2) + "\n");
    return vetFiles2(cue, definition, [file]).map((line) => line.replaceAll(dir, "."));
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

// schema/frontmatter.mjs
import { isUtf8 as isUtf82 } from "node:buffer";
function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") throw new Error("SKILL.md must start with a --- frontmatter line");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("SKILL.md frontmatter has no closing --- line");
  const body = lines.slice(1, end);
  const data = {};
  let i = 0;
  const indent = (line) => line.length - line.trimStart().length;
  const blank = (line) => line.trim() === "";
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
      for (const line of out) {
        if (line === "") {
          empty++;
          continue;
        }
        if (joined) joined += empty ? "\n".repeat(empty) : " ";
        else if (empty) joined += "\n".repeat(empty);
        joined += line;
        empty = 0;
      }
    }
    return style.endsWith("-") ? joined : joined + "\n";
  };
  const entries = (base, target, where) => {
    while (i < body.length) {
      const line = body[i];
      if (blank(line) || line.trimStart().startsWith("#")) {
        i++;
        continue;
      }
      if (indent(line) < base) return;
      if (indent(line) !== base) throw new Error(`${where}: inconsistent indentation: ${line.trim()}`);
      const m = line.slice(base).match(/^([A-Za-z0-9_.-]+):(?:[ ]+(.*))?$/);
      if (!m) throw new Error(`${where}: unsupported line: ${line.trim()}`);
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
  if (Buffer.isBuffer(source) && !isUtf82(source)) return "invalid UTF-8";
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
  const close = lines.findIndex((line, index) => index > 0 && line.text === "---");
  if (close < 0) throw new Error("SKILL.md frontmatter has no closing --- line");
  let found = null;
  for (let i = 1; i < close; i++) {
    const { text: line } = lines[i];
    if (isBlank(line) || line.trimStart().startsWith("#") || indentOf(line) > 0) continue;
    const m = line.match(/^([A-Za-z0-9_.-]+):(?:([ ]+)(.*))?$/);
    if (!m) throw new Error(`unsupported line: ${line.trim()}`);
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
  const names = /* @__PURE__ */ new Map();
  if (text === "") return { names };
  const lines = text.split("\n");
  const tail = lines.pop();
  if (tail !== "") lines.push(null);
  let last = null;
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const m = lines[i] === null ? null : LINE.exec(lines[i]);
    if (!m || !isName(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { error: `${FILE}:${n}: ${EXPECTED}` };
    const [, name, id, label] = m;
    if (names.has(name)) return { error: `${FILE}:${n}: ${name} appears twice` };
    if (last !== null && !before(last, name)) return { error: `${FILE}:${n}: ${name} is out of order; lines are sorted by name` };
    names.set(name, { id: Number(id), label });
    last = name;
  }
  return { names };
}
function recordProblem(names, name, id) {
  const owner = names.get(name);
  if (!owner) return `${name} has records but no line in ${FILE}`;
  if (owner.id !== id) return `repository ${id} does not hold ${name}; ${FILE} gives it to ${owner.label} (${owner.id})`;
  return null;
}

// scripts/vet.mjs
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
function cueVet2(definition, file, schema) {
  const bin = process.env.CUE_BIN || "cue";
  try {
    return vetFiles2(bin, definition, [file], schema).join("\n");
  } catch (err) {
    if (err instanceof CueRunError) throw new Error(`vet: cue: ${err.message}; vet needs cue v0.18 ${process.env.CUE_BIN ? "in CUE_BIN" : "on PATH"}`);
    throw err;
  }
}
var vetContract = (definition, file) => cueVet2(definition, file);
var vetInventory = (definition, file) => cueVet2(definition, file, [INVENTORY]);
var ROOT = ".";
function readJSON(path, problems, { unique = false } = {}) {
  try {
    return parseObject(readFileSync2(path), unique);
  } catch (err) {
    problems.push(`${relative(ROOT, path) || path}: ${err.message}`);
    return null;
  }
}
function thumbProblem(path) {
  if (!existsSync(path)) return "missing";
  if (!statSync(path).isFile()) return "not a file";
  const b = readFileSync2(path);
  if (b.length > 2097152) return `${b.length} bytes, more than 2097152`;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (b.length < 24 || !b.subarray(0, 8).equals(sig) || b.toString("latin1", 12, 16) !== "IHDR") return "not a PNG with IHDR first";
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  if (!(w === 2400 && h === 1260 || w === 1200 && h === 630)) return `${w}\xD7${h}, not 2400\xD71260 or 1200\xD7630`;
  return "";
}
function dirs(path) {
  if (!existsSync(path)) return [];
  return readdirSync2(path, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort();
}
function agentDescription(hub, tool, primary, problems) {
  const path = join4(hub, "plugins", tool, "skills", primary, "SKILL.md");
  try {
    const { data } = parseFrontmatter(readFileSync2(path, "utf8"));
    if (typeof data.description !== "string") throw new Error("no description");
    return data.description;
  } catch (err) {
    problems.push(`${join4("plugins", tool, "skills", primary, "SKILL.md")}: ${err.message}`);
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
  return readdirSync2(d, { withFileTypes: true, encoding: "buffer" }).map((dirent) => ({ name: utf8Name(dirent.name), dirent }));
}
var lossy = (bytes) => Buffer.from(bytes).toString("utf8");
function folderFiles(dir) {
  const files = /* @__PURE__ */ new Map();
  const walk = (d, prefix) => {
    for (const { name, dirent: e } of entriesOf(d)) {
      if (name === null) throw new Error(`${prefix ? `${prefix}/` : ""}${lossy(e.name)}: a file name that is no UTF-8`);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (e.isDirectory()) walk(join4(d, name), rel);
      else if (e.isFile()) {
        if (files.has(rel)) throw new Error(`${rel}: two files of one path`);
        files.set(rel, readFileSync2(join4(d, name)));
      }
    }
  };
  walk(dir, "");
  return files;
}
function filesDigest(files) {
  const h = createHash("sha256");
  for (const rel of [...files.keys()].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
    const bytes = files.get(rel);
    h.update(rel).update("\0").update(String(bytes.length)).update("\0").update(bytes);
  }
  return `sha256:${h.digest("hex")}`;
}
function checkBody(bytes, path, problems) {
  const problem = bodyProblem(bytes);
  if (problem) problems.push(`${path}: ${problem}`);
}
function checkDigests(hub, tool, prov, problems, native) {
  const list = prov.skills ? Object.entries(prov.skills).map(([n2, s]) => [n2, s?.digest]) : [[tool, prov.digest?.value]];
  const on = new Set(dirs(join4(hub, "plugins", tool, "skills")));
  let n = 0;
  for (const [name, want] of list) {
    const dir = join4(hub, "plugins", tool, "skills", name);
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
    return bundlesOf(JSON.parse(readFileSync2(join4(hub, "hugs.json"), "utf8")));
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
function readBundles(hub, problems) {
  const path = join4(hub, "hugs.json");
  if (!existsSync(path)) return /* @__PURE__ */ new Map();
  const config = readJSON(path, problems, { unique: true });
  if (!config || !Object.hasOwn(config, "bundles")) return /* @__PURE__ */ new Map();
  const err = vetContract("#Showcase", path);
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
  const walk = (d, prefix) => {
    for (const { name, dirent } of entriesOf(d)) {
      const rel = prefix ? `${prefix}/${name ?? lossy(dirent.name)}` : name ?? lossy(dirent.name);
      if (name === null) {
        odd.push(rel);
        why.set(rel, "a file name that is no UTF-8");
        continue;
      }
      const st = lstatSync3(join4(d, name));
      if (st.isDirectory()) walk(join4(d, name), rel);
      else if (st.isFile()) files.set(rel, readFileSync2(join4(d, name)));
      else odd.push(rel);
    }
  };
  walk(dir, "");
  return { files, odd, why: (rel) => why.get(rel) ?? "a symbolic link or not a regular file" };
}
var under = (files, prefix) => new Map([...files].filter(([rel]) => rel.startsWith(`${prefix}/`)).map(([rel, bytes]) => [rel.slice(prefix.length + 1), bytes]));
function sourceDigest(hub, plugin, skill) {
  let prov;
  try {
    prov = JSON.parse(readFileSync2(join4(hub, "plugins", plugin, "provenance.json"), "utf8"));
  } catch {
    return null;
  }
  if (prov?.tool !== plugin) return null;
  if (prov.skills === void 0 && (skill !== plugin || prov.source?.path !== `skills/${plugin}`)) return null;
  const digest = prov.skills !== void 0 ? prov.skills?.[skill]?.digest : prov.digest?.value;
  return typeof digest === "string" && existsSync(join4(hub, "plugins", plugin, "skills", skill)) ? digest : null;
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
  const dir = join4(hub, base);
  if (existsSync(join4(dir, "provenance.json"))) problems.push(`${base}/provenance.json: ${name} is a bundle of hugs.json, and a bundle has none; name the bundle otherwise, a tool holds the name`);
  for (const rel of [`catalog/${name}`, `history/${name}`]) {
    if (existsSync(join4(hub, rel))) problems.push(`${rel}: ${name} is a bundle of hugs.json; a bundle has no card and no history`);
  }
  const { files, odd, why } = treeOf(dir);
  for (const rel of odd) problems.push(`${base}/${rel}: ${why(rel)}; a bundle holds regular files only`);
  const keys = new Set(skills.keys());
  let recorded = null;
  let requireNative = mode === "strict";
  const bRel = `${base}/bundle.json`;
  if (!files.has("bundle.json")) problems.push(`${bRel}: missing; hugs bundle --mode write builds the bundle ${name} of hugs.json`);
  else {
    const b = readJSON(join4(hub, bRel), problems, { unique: true });
    const err = b && vetInventory("#Bundle", join4(hub, bRel));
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
    const err = vetInventory("#BundlePlugin", join4(hub, pjRel));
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
    const source = treeOf(join4(hub, "plugins", plugin, "skills", skill));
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
    return JSON.parse(readFileSync2(join4(hub, ".claude-plugin", "marketplace.json"), "utf8"))?.owner ?? null;
  } catch {
    return null;
  }
}
function checkTags(hub, versions, refs, problems, warnings, mode, bundles = /* @__PURE__ */ new Map()) {
  const missing = mode === "strict" ? problems : warnings;
  const top = spawnSync("git", ["-C", hub, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  const own = top.status === 0 && realpathSync(top.stdout.trim()) === realpathSync(hub);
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
var isLine = (s) => typeof s === "string" && s !== "" && !/^\s|\s$|\s{2}|[\p{Cc}\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u.test(s);
function notesOf(rec) {
  const c = (rec.neighbors || []).find((n) => n?.type === "changelog" && typeof n.notes === "string");
  if (!c) return null;
  return { url: c.notes, slogan: isLine(c.slogan) && [...c.slogan].length <= 48 ? c.slogan : null };
}
function checkHistory(hub, records, plugins, problems, refs) {
  let count = 0;
  const root = join4(hub, "history");
  for (const tool of dirs(root)) {
    if (!plugins.includes(tool)) problems.push(`history/${tool}: no plugins/${tool}/; a revoked tool takes its history with it`);
    const rec = records.get(tool);
    for (const name of readdirSync2(join4(root, tool)).sort()) {
      const rel = `history/${tool}/${name}`;
      const path = join4(root, tool, name);
      const file = readJSON(path, problems);
      if (!file) continue;
      count++;
      if (Object.hasOwn(file, "install") || Object.hasOwn(file, "publisher")) {
        problems.push(`${previous(rel, tool, "install or publisher")} at its tag ${name.replace(/\.json$/, "")}: run the Hubs workflow (cd.hub.yml) of the tool by hand with that tag`);
        continue;
      }
      const err = vetContract("#SkillsVersion", path);
      if (err) {
        problems.push(`${rel}: does not match #SkillsVersion:
${err.replace(/^/gm, "    ")}`);
        continue;
      }
      if (name !== `${file.tag}.json`) problems.push(`${rel}: holds ${file.tag}; the file of a version is <tag>.json`);
      if (file.ref !== null && file.ref !== `${tool}--${file.tag}`) problems.push(`${rel}: ref must be ${tool}--${file.tag} or null`);
      if (file.ref !== null) refs.push([rel, file.ref]);
    }
  }
  for (const [tool, rec] of records) {
    const rel = `history/${tool}/${rec.tag}.json`;
    const path = join4(hub, rel);
    if (!existsSync(path)) {
      problems.push(`catalog/${tool}/index.json: version ${rec.tag} without its file ${rel}; publish ${tool} again`);
      continue;
    }
    let file;
    try {
      file = JSON.parse(readFileSync2(path, "utf8"));
    } catch {
      continue;
    }
    const want = {
      ...Object.fromEntries(HISTORY_FIELDS.map((k) => [k, rec[k]])),
      links: { release: rec.links.release },
      notes: notesOf(rec),
      skills: rec.skills.map((s) => s.name)
    };
    const differ = HISTORY_FIELDS.filter((k) => JSON.stringify(file[k] ?? null) !== JSON.stringify(want[k] ?? null));
    if (differ.length) problems.push(`${rel}: ${differ.join(", ")} differ from catalog/${tool}/index.json`);
  }
  return count;
}
function checkOwnership(hub, problems, bundles = /* @__PURE__ */ new Map()) {
  const path = join4(hub, FILE);
  if (!existsSync(path) || !lstatSync3(path).isFile()) {
    problems.push(MISSING);
    return 0;
  }
  const { names, error } = parse(readFileSync2(path, "utf8"));
  if (error) {
    problems.push(error);
    return 0;
  }
  const held = /* @__PURE__ */ new Set([...dirs(join4(hub, "catalog")), ...dirs(join4(hub, "history")), ...dirs(join4(hub, "plugins"))]);
  const idOf = (path2) => {
    try {
      const v = JSON.parse(readFileSync2(path2, "utf8"));
      return Number.isSafeInteger(v?.repository_id) ? v.repository_id : null;
    } catch {
      return null;
    }
  };
  for (const name of [...held].sort()) {
    if (bundles.has(name)) continue;
    if (!names.has(name)) {
      problems.push(recordProblem(names, name, null));
      continue;
    }
    const files = [`catalog/${name}/index.json`];
    if (existsSync(join4(hub, "history", name))) {
      for (const f of readdirSync2(join4(hub, "history", name)).sort()) if (f.endsWith(".json")) files.push(`history/${name}/${f}`);
    }
    for (const rel of files) {
      if (!existsSync(join4(hub, rel))) continue;
      const id = idOf(join4(hub, rel));
      if (id === null) continue;
      const wrong = recordProblem(names, name, id);
      if (wrong) problems.push(`${rel}: ${wrong}`);
    }
  }
  for (const name of bundles.keys()) {
    if (!names.has(name)) problems.push(`plugins/${name}: the bundle ${name} has no line in ${FILE}; a maintainer adds one for the showcase, so that no tool takes the name`);
  }
  return names.size;
}
function vet({ hub, mode = "transition" }) {
  ROOT = hub;
  const problems = [];
  const warnings = [];
  if (!existsSync(hub) || !statSync(hub).isDirectory()) {
    return { ok: false, problems: [`${hub}: no such directory`], warnings, summary: `no showcase at ${hub}, mode ${mode}` };
  }
  const counts = { published: 0, derived: 0 };
  const records = /* @__PURE__ */ new Map();
  const versions = /* @__PURE__ */ new Map();
  let digests = 0;
  for (const tool of dirs(join4(hub, "catalog"))) {
    const rel = join4("catalog", tool, "index.json");
    const path = join4(hub, rel);
    if (!existsSync(path)) continue;
    const rec = readJSON(path, problems);
    if (!rec) continue;
    if (Object.hasOwn(rec, "link") || Object.hasOwn(rec, "publisher")) {
      problems.push(previous(rel, tool, "link or publisher"));
      continue;
    }
    if (rec.schema !== CONTRACT || rec.type !== TYPE) {
      problems.push(`${rel}: schema ${JSON.stringify(rec.schema ?? null)}, type ${JSON.stringify(rec.type ?? null)}; a card here is of contract ${CONTRACT}, type ${TYPE}`);
      continue;
    }
    const err = vetContract("#SkillsRecord", path);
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
      const bad = thumbProblem(join4(hub, "catalog", tool, "thumb.png"));
      if (bad) problems.push(`catalog/${tool}/thumb.png: ${bad}; the card names it`);
    }
    counts[rec.profile]++;
    records.set(tool, rec);
  }
  const plugins = dirs(join4(hub, "plugins"));
  const bundles = readBundles(hub, problems);
  for (const name of bundles.keys()) {
    if (!plugins.includes(name)) problems.push(`plugins/${name}: missing; hugs.json declares the bundle ${name}: commit what hugs bundle --mode write builds with the declaration`);
  }
  const descriptions = /* @__PURE__ */ new Map();
  const skillNames = /* @__PURE__ */ new Map();
  for (const tool of plugins) {
    const base = join4("plugins", tool);
    if (bundles.has(tool)) {
      checkBundle(hub, tool, bundles.get(tool), bundles, marketOwner(hub), problems, warnings, mode);
      continue;
    }
    const provPath = join4(hub, base, "provenance.json");
    const prov = existsSync(provPath) ? readJSON(provPath, problems) : null;
    if (!prov) {
      if (existsSync(provPath)) continue;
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
    const pjRel = join4(base, CLAUDE);
    const pjPath = join4(hub, pjRel);
    if (!rec) {
      if (native || mode === "strict") problems.push(`${base}: no card catalog/${tool}/index.json; describe in the showcase writes a derived one`);
      else if (!existsSync(join4(hub, "catalog", tool, "index.json"))) warnings.push(`${base}: no card yet; describe in the showcase writes a derived one`);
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
  const mRel = join4(".claude-plugin", "marketplace.json");
  const mPath = join4(hub, mRel);
  let entries = 0;
  if (!existsSync(mPath)) problems.push(`${mRel}: missing`);
  else {
    const m = readJSON(mPath, problems, { unique: bundles.size > 0 });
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
  for (const [tool, names] of skillNames) for (const name of names) byName.set(name, [...byName.get(name) || [], tool]);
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
function main() {
  try {
    process.exit(report(vet(parseArgs(process.argv.slice(2)))));
  } catch (err) {
    process.stderr.write(`${err.message}
`);
    process.exit(2);
  }
}
export {
  CONTRACT,
  CueRunError,
  INVENTORY,
  PACKAGE,
  TYPE,
  bundlesOf,
  declaredBundles,
  duplicateKey,
  main,
  report,
  sameSkill,
  showcaseProblem,
  utf8Name,
  vet,
  vetFiles2 as vetFiles,
  vetValue
};
