#!/usr/bin/env node

// scripts/action.mjs
import { appendFileSync as appendFileSync2, readFileSync as readFileSync2, rmSync as rmSync2, statSync } from "node:fs";
import { execFileSync as execFileSync2 } from "node:child_process";
import { tmpdir as tmpdir2 } from "node:os";
import { delimiter, join as join2, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// scripts/attention.mjs
import { appendFileSync, readFileSync } from "node:fs";
var TITLE = "skills-action";
var ATTENTION = "SKILLS_ACTION_ATTENTION";
var escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var annotation = (kind, message, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escapeData(message)}`;
var text = (s) => String(s).replace(/[\r\n]+/g, " ").replace(/[\\`*[\]<>]/g, "\\$&");
var codeSpan = (s) => {
  const line = String(s).replace(/[\r\n]+/g, " ");
  const fence = "`".repeat(Math.max(0, ...(line.match(/`+/g) || []).map((r) => r.length)) + 1);
  const pad = line.startsWith("`") || line.endsWith("`") ? " " : "";
  return `${fence}${pad}${line}${pad}${fence}`;
};
var bullet = ({ title, message, command: command2 }) => {
  const at = command2 ? message.indexOf(command2) : -1;
  const body = !command2 ? text(message) : at < 0 ? `${text(message)} ${codeSpan(command2)}` : `${text(message.slice(0, at))}${codeSpan(command2)}${text(message.slice(at + command2.length))}`;
  return `- **${text(title)}**: ${body}`;
};
var attentionBlock = (warnings) => warnings.length ? `### Needs attention

${warnings.map(bullet).join("\n")}

` : "";
function warning(message, { title = TITLE, command: command2 } = {}, env = process.env) {
  const w = { title, message: String(message), ...command2 ? { command: command2 } : {} };
  if (env[ATTENTION]) appendFileSync(env[ATTENTION], `${JSON.stringify(w)}
`);
  return annotation("warning", w.message, title);
}
function kept(path) {
  let text2 = "";
  try {
    text2 = readFileSync(path, "utf8");
  } catch {
    return [];
  }
  return text2.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
function trusted(path, kind) {
  let st;
  try {
    st = lstatSync(path);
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
  const cache = join(base, `octolab-cue-${CUE_VERSION}-${p}`);
  const bin = join(cache, "cue");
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
  const sum = createHash("sha256").update(bytes).digest("hex");
  if (sum !== CUE_SHA256[p]) throw new CueError(`${name}: sha256 ${sum} is not the pinned ${CUE_SHA256[p]}`);
  const own = await step(`unpacking ${name}`, () => mkdtempSync(join(ours ? cache : base, "octolab-cue-")));
  let keep = false;
  try {
    await step(`unpacking ${name}`, () => {
      const archive = join(own, name);
      writeFileSync(archive, bytes);
      execFileSync("tar", ["-xzf", archive, "-C", own, "cue"], { stdio: ["ignore", "ignore", "pipe"] });
      rmSync(archive, { force: true });
    });
    if (!ours) {
      keep = true;
      return join(own, "cue");
    }
    await step(`caching ${name}`, () => renameSync(join(own, "cue"), bin));
  } finally {
    if (!keep) rmSync(own, { recursive: true, force: true });
  }
  return bin;
}
function cueDir(bin) {
  return bin === "cue" ? null : dirname(bin);
}

// scripts/action.mjs
var input = (name) => (process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "").trim();
var cli = fileURLToPath(new URL("../bin/octolab-skills.mjs", import.meta.url));
var verdict = (ok) => {
  if (process.env.GITHUB_OUTPUT) appendFileSync2(process.env.GITHUB_OUTPUT, `decision=${ok ? "pass" : "refuse"}
changed=false
`);
};
process.env[ATTENTION] = join2(process.env.RUNNER_TEMP || tmpdir2(), `skills-action-attention-${process.pid}.jsonl`);
rmSync2(process.env[ATTENTION], { force: true });
var cell = (s) => String(s ?? "").replace(/[|\r\n<>`]/g, " ");
function outputsFrom(offset) {
  const out = {};
  let text2 = "";
  try {
    text2 = readFileSync2(process.env.GITHUB_OUTPUT, "utf8").slice(offset);
  } catch {
    return out;
  }
  const lines = text2.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const heredoc = /^([^=<]+)<<(.+)$/.exec(lines[i]);
    if (heredoc) {
      const end = lines.indexOf(heredoc[2], i + 1);
      out[heredoc[1]] = lines.slice(i + 1, end < 0 ? lines.length : end).join("\n");
      i = end < 0 ? lines.length : end;
    } else if (lines[i].includes("=")) out[lines[i].slice(0, lines[i].indexOf("="))] = lines[i].slice(lines[i].indexOf("=") + 1);
  }
  return out;
}
var sizeOf = (path) => {
  try {
    return path ? statSync(path).size : 0;
  } catch {
    return 0;
  }
};
function writeSummary(table) {
  const block = attentionBlock(kept(process.env[ATTENTION]));
  rmSync2(process.env[ATTENTION], { force: true });
  if (process.env.GITHUB_STEP_SUMMARY && (block || table)) appendFileSync2(process.env.GITHUB_STEP_SUMMARY, `${block}${table}`);
}
function publication(out) {
  if (!out.decision) return "";
  let release = input("tag");
  try {
    release = JSON.parse(out.record).tag || release;
  } catch {
  }
  const dry = input("dry-run") === "true" ? " (dry run)" : "";
  const rows = ["| Plugin | Release | Decision | Catalog tag |", "|:--|:--|:--|:--|", `| ${cell(input("tool"))} | ${cell(release) || "\u2014"} | ${cell(out.decision)}${dry} | ${cell(out["catalog-tag"]) || "\u2014"} |`];
  return `### ${cell(input("catalog-repository") || "Skills")}

${rows.join("\n")}
`;
}
var relay = (text2) => {
  for (const line of String(text2 || "").split("\n").filter(Boolean)) {
    const w = /^warning: (.*)$/.exec(line);
    const n = /^notice: (.*)$/.exec(line);
    console.log(w ? warning(w[1]) : n ? annotation("notice", n[1]) : line);
  }
};
var run = (args, env, cwd, { checks = false, report = false } = {}) => {
  const offset = sizeOf(process.env.GITHUB_OUTPUT);
  const table = () => args[0] === "publish" ? publication(outputsFrom(offset)) : "";
  try {
    const out = execFileSync2(process.execPath, [cli, ...args], { stdio: ["inherit", report ? "pipe" : "inherit", "inherit"], encoding: "utf8", env: { ...process.env, ...env }, cwd });
    if (report) relay(out);
    if (checks) verdict(true);
    writeSummary(table());
  } catch (err) {
    if (report) relay(err.stdout);
    if (checks) verdict(false);
    writeSummary(table());
    process.exit(err.status || 1);
  }
};
var withCue = async () => {
  try {
    const dir = cueDir(await ensureCue({ env: process.env }));
    return dir ? { PATH: `${dir}${delimiter}${process.env.PATH}` } : {};
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
};
var command = input("command") || "publish";
if (["INPUT_EXTRA-SKILLS", "INPUT_EXTRASKILLS", "INPUT_EXTRA_SKILLS"].some((key) => Object.hasOwn(process.env, key))) {
  console.error("::error::extra-skills was removed; pass the complete ordered list in skills");
  process.exit(2);
}
var FOREIGN = {
  check: ["catalog-repository", "token", "dry-run", "links", "link-file", "mode", "listing"],
  publish: ["event-file", "repository-file"],
  link: ["event-file", "repository-file"],
  vet: ["event-file", "repository-file"],
  inspect: ["event-file", "repository-file"],
  discovery: ["event-file", "repository-file"]
};
if (Object.hasOwn(FOREIGN, command)) {
  const foreign = FOREIGN[command].filter((name) => {
    const value = input(name);
    if (!value) return false;
    if (name === "dry-run" && value === "false") return false;
    return true;
  });
  if (foreign.length) {
    console.error(`::error::${command} does not take the input(s): ${foreign.join(", ")}`);
    process.exit(2);
  }
}
var need = (...names) => {
  const missing = names.filter((name) => !input(name));
  if (!missing.length) return;
  console.error(`::error::${command} needs the input(s): ${missing.join(", ")}`);
  process.exit(2);
};
var channel = () => ({
  TOOL: input("tool"),
  SKILLS: input("skills"),
  PLATFORMS: input("platforms"),
  EMBEDDED: input("embedded"),
  BINARY: input("binary"),
  BINARY_AGENTS: input("binary-agents"),
  MCP: input("mcp"),
  GUIDE: input("guide"),
  CALLER_REPOSITORY: process.env.GITHUB_REPOSITORY,
  CALLER_REPOSITORY_ID: process.env.GITHUB_REPOSITORY_ID,
  SOURCE_TOKEN: input("github-token")
});
switch (command) {
  case "publish":
    need("tool", "catalog-repository", "token");
    run(["publish"], {
      ...channel(),
      SOURCE_TAG: input("tag"),
      LINKS: input("links"),
      CATALOG_REPOSITORY: input("catalog-repository"),
      CATALOG_TOKEN: input("token"),
      DRY_RUN: input("dry-run") === "true" ? "true" : ""
    });
    break;
  case "link":
    need("tool", "catalog-repository");
    run(["link"], {
      ...channel(),
      SOURCE_TAG: input("tag"),
      CATALOG_REPOSITORY: input("catalog-repository"),
      LINK_FILE: input("link-file") ? resolve(input("link-file")) : ""
    });
    break;
  case "check":
    need("tool");
    run(["check"], {
      TOOL: input("tool"),
      SKILLS: input("skills"),
      PLATFORMS: input("platforms"),
      EMBEDDED: input("embedded"),
      BINARY: input("binary"),
      BINARY_AGENTS: input("binary-agents"),
      MCP: input("mcp"),
      GUIDE: input("guide"),
      CALLER_REPOSITORY: process.env.GITHUB_REPOSITORY || "",
      CALLER_REPOSITORY_ID: process.env.GITHUB_REPOSITORY_ID || "",
      // The tag to come: the input, else the pushed tag on a tag push; off
      // a tag, none.
      SOURCE_TAG: input("tag") || (process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME || "" : ""),
      HUB_PATH: resolve(input("path") || "."),
      EVENT_FILE: input("event-file"),
      REPOSITORY_FILE: input("repository-file"),
      SKILLS_ACTION_STDIN: "0"
    });
    break;
  case "discovery":
    if (!input("listing")) {
      console.error("::error::discovery: the input listing names the saved listing of the skills CLI");
      process.exit(1);
    }
    run(["discovery", resolve(input("path") || "."), resolve(input("listing"))], {}, void 0, { checks: true, report: true });
    break;
  case "vet":
    run(["vet", resolve(input("path") || "."), "--mode", input("mode") || "transition"], await withCue(), void 0, { checks: true, report: true });
    break;
  case "inspect":
    need("tool");
    run(["inspect", input("tool")], {}, resolve(input("path") || "."), { checks: true });
    break;
  default:
    console.error(`::error::command must be check, publish, link, vet, inspect or discovery, not ${command}`);
    process.exit(2);
}
