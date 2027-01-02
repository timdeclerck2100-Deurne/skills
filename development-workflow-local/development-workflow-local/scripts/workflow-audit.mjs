#!/usr/bin/env node
// Read-only workflow audit for one milestone. No dependencies.
// Usage (from the project root): node <skill-dir>/scripts/workflow-audit.mjs <milestone-id> [--json]
// Example: node ~/.config/opencode/skills/development-workflow-local/scripts/workflow-audit.mjs M5

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const milestone = args.find((a) => !a.startsWith("--"));
const asJson = args.includes("--json");
if (!milestone) {
  console.error("Usage: node workflow-audit.mjs <milestone-id> [--json]");
  process.exit(2);
}

const root = process.cwd();
const LIMITS = {
  historyEntryLines: 15,
  historyEntryChars: 2500,
  currentTaskLines: 60,
  splitsPerMilestone: 2,
  leavesPerMilestone: 14, // ~12 implementation leaves + simplify + verification
  tmpBytesAfterClose: 1024 * 1024,
};

const read = (p) => {
  try { return fs.readFileSync(path.join(root, p), "utf8"); } catch { return null; }
};
const exists = (p) => fs.existsSync(path.join(root, p));

function dirSize(dir) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(p);
      else { try { total += fs.statSync(p).size; } catch {} }
    }
  }
  return total;
}

function walkFiles(dir, exts, skip) {
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (skip.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(p);
      else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
    }
  }
  return out;
}

const count = (text, re) => (text.match(re) || []).length;
const kb = (n) => `${Math.round(n / 1024)} KB`;
const findings = []; // { category: "mechanical" | "judgement" | "info", check, detail }
const add = (category, check, detail) => findings.push({ category, check, detail });

// ---- History -------------------------------------------------------------
const historyPath = `history/${milestone}.md`;
const history = read(historyPath);
const metrics = { milestone };
if (history == null) {
  add("info", "history", `${historyPath} not found`);
} else {
  const parts = history.split(/^## /m).slice(1);
  const entries = parts.map((p) => {
    const lines = p.split("\n");
    const body = lines.slice(1).filter((l) => l.trim());
    return { title: lines[0].trim(), lines: body.length, chars: body.join("\n").length };
  });
  const long = entries.filter((e) => e.lines > LIMITS.historyEntryLines || e.chars > LIMITS.historyEntryChars);
  const checkpoints = entries.filter((e) => /not (implementation )?closure|checkpoint|handoff|pause|stop session|in.progress|blocked|pending/i.test(e.title));
  metrics.history = {
    bytes: Buffer.byteLength(history),
    entries: entries.length,
    maxEntryLines: Math.max(0, ...entries.map((e) => e.lines)),
    maxEntryChars: Math.max(0, ...entries.map((e) => e.chars)),
    longEntries: long.length,
    checkpointEntries: checkpoints.length,
  };
  if (long.length) add("mechanical", "history-length", `${long.length} of ${entries.length} entries exceed ${LIMITS.historyEntryLines} lines or ${LIMITS.historyEntryChars} characters (largest ${metrics.history.maxEntryChars} chars); history is ${kb(metrics.history.bytes)}`);
  if (checkpoints.length) add("mechanical", "history-checkpoints", `${checkpoints.length} checkpoint/progress entries belong in current_task.md → Progress: ${checkpoints.slice(0, 3).map((e) => e.title).join(" | ")}`);
  if (/\.tmp\//.test(history)) add("mechanical", "history-tmp-pointers", `${count(history, /\.tmp\//g)} pointers into .tmp/ (deleted at milestone close)`);
  const noise = count(history, /\bses_[A-Za-z0-9]+|\b[0-9a-f]{40,64}\b|\bPID ?\d{3,}|\bpidfd\b/g);
  if (noise) add("mechanical", "history-noise", `${noise} session IDs, hashes or process IDs`);

  // Signals for judgement
  const drift = count(history, /\b(fence[sd]?|fencing|lease[sd]?|reservations?|receipts?|reconcil\w*|holds?|exactly.once|custody|operator)\b/gi);
  metrics.riskDriftTerms = drift;
  if (drift >= 10) add("judgement", "risk-level-drift", `${drift} mentions of fences/leases/reservations/receipts/reconciliation/holds/custody: check for safeguards beyond the risk level`);
  const replica = count(history, /\b(harness|stub (api|server)|in-memory api|source.copy|isolated (app|runtime|copy|dev)|test-control)\b/gi);
  metrics.replicaTerms = replica;
  if (replica) add("judgement", "real-app-testing", `${replica} mentions of harnesses, stub API servers, source copies or isolated app runtimes: checks may not have run on the real app`);
  const localhost = count(history, /\b(localhost|127\.0\.0\.1)\b/g);
  metrics.localhostMentions = localhost;
  if (localhost) add("judgement", "lan-browser-checks", `${localhost} mentions of localhost/127.0.0.1: browser checks must use the LAN address when the network target is LAN`);
  const fullRuns = count(history, /\bfull[- ]suite\b|\bnpm (run )?test\b(?! --)/gi);
  metrics.fullSuiteMentions = fullRuns;
  if (fullRuns > 6) add("judgement", "retesting", `${fullRuns} mentions of full-suite runs: check for re-running unchanged passes`);
  const userOverrides = count(history, /\b(latest user|user (explicitly|limited|supersedes|accepted|authoriz))/gi);
  metrics.userDecisionMentions = userOverrides;
  if (userOverrides) add("info", "user-decisions", `${userOverrides} mentions of explicit user decisions: deviations they explain are not drift`);
}

// ---- Splits --------------------------------------------------------------
const milestoneFiles = exists("milestones") ? fs.readdirSync(path.join(root, "milestones")).filter((f) => f.startsWith(milestone) && f.endsWith(".md")) : [];
const msText = milestoneFiles.map((f) => read(`milestones/${f}`) || "").join("\n");
const historyText = history || "";
const splitHeadings = count(historyText, /^## .*(split|sizing|M→L|M->L)/gim);
const ids = new Set((msText + "\n" + historyText).match(new RegExp(`\\b${milestone.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.[0-9]+[a-z](\\.[0-9]+)?\\b`, "g")) || []);
metrics.splits = splitHeadings;
metrics.splitChildIds = ids.size;
if (splitHeadings > LIMITS.splitsPerMilestone) add("judgement", "leaf-splits", `${splitHeadings} split/sizing entries (limit ${LIMITS.splitsPerMilestone}): the milestone design may be heavier than the risk level needs`);

// ---- current_task.md -----------------------------------------------------
const ct = read("current_task.md");
if (ct != null) {
  const lines = ct.split("\n").length;
  metrics.currentTaskLines = lines;
  if (lines > LIMITS.currentTaskLines) add("mechanical", "current-task-length", `current_task.md has ${lines} lines (limit ${LIMITS.currentTaskLines})`);
  const constraints = (ct.split(/^## Active Constraints/m)[1] || "").split(/^## /m)[0];
  const processy = constraints.split("\n").filter((l) => /\b(reporter|preserve|retain|budget|evidence|custody|hash|cleanup|no delet|full suite|coverage|viewport|approval)\b/i.test(l));
  if (processy.length) add("mechanical", "process-rules-in-tracker", `${processy.length} Active Constraints look like process rules (belong in AGENTS.md or the skill): ${processy.slice(0, 2).map((l) => l.trim().slice(0, 90)).join(" | ")}`);
}

// ---- .tmp ----------------------------------------------------------------
if (exists(".tmp")) {
  const size = dirSize(path.join(root, ".tmp"));
  metrics.tmpBytes = size;
  const leftovers = fs.readdirSync(path.join(root, ".tmp")).filter((n) => n.startsWith(milestone) || n === "browser-checks");
  if (size > LIMITS.tmpBytesAfterClose) add("mechanical", "tmp-cleanup", `.tmp/ is ${kb(size)} after milestone close${leftovers.length ? `; leftovers: ${leftovers.slice(0, 5).join(", ")}` : ""}`);
}
if (!read(".gitignore")?.includes(".tmp")) add("mechanical", "gitignore-tmp", ".tmp/ is not in .gitignore");

// ---- AGENTS.md -----------------------------------------------------------
const agentsNames = fs.readdirSync(root).filter((n) => /^agents\.md$/i.test(n));
metrics.agentsFile = agentsNames.includes("AGENTS.md");
if (!agentsNames.length) {
  const declined = /no `?AGENTS\.md`? \(user/i.test(ct || "");
  if (!declined && exists("dev_plan.md")) add("info", "agents-md-missing", "the project has no AGENTS.md: the next session creates it (references/agents-md.md)");
} else if (!metrics.agentsFile) {
  add("info", "agents-md-name", `${agentsNames[0]} should be named AGENTS.md; ask the user to rename it`);
} else {
  // Napkin Promotion's section for projects that haven't started; removed at the start.
  if (/^## Specification phase\s*$/m.test(read("AGENTS.md") || "") && (exists("dev_plan.md") || exists("project_start.md")))
    add("mechanical", "agents-md-spec-phase", "AGENTS.md still has the Specification phase section although the project has started; the documenter removes that section (references/spec-updates.md)");
  // Placeholders the agents fill in. The opening paragraph only explains them.
  const open = (read("AGENTS.md") || "").split("\n")
    .filter((l) => !/^This project uses the /.test(l) && /<set when known:|filled in during Foundation|fill in during Foundation/i.test(l));
  metrics.agentsPlaceholders = open.length;
  const verified = exists("history") && fs.readdirSync(path.join(root, "history")).some((f) => f.endsWith(".md") && /^## .*\bM\d+\.V\b/m.test(read(`history/${f}`) || ""));
  if (open.length && verified) add("mechanical", "agents-md-placeholders", `${open.length} lines in AGENTS.md still have a placeholder after a milestone was verified; fill in the values that exist now (references/agents-md.md → Placeholders): ${open.slice(0, 3).map((l) => l.trim().slice(0, 80)).join(" | ")}`);
}

// ---- LAN guard -----------------------------------------------------------
// Without AGENTS.md the network target comes from dev_plan.md.
const agentsFile = read("AGENTS.md");
const targetSource = agentsFile ?? read("dev_plan.md") ?? "";
const targetSection = targetSource.match(/^## Network target[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/im)?.[1];
const lanTarget = targetSection != null
  ? !/^\W*(none|not used|not applicable|n\/a)\b/i.test(targetSection) && /\bLAN\b/i.test(targetSection)
  : agentsFile != null && /network target[\s\S]{0,400}\bLAN\b/i.test(agentsFile);
metrics.lanTarget = lanTarget;
if (lanTarget) {
  const files = walkFiles(root, [".ts", ".tsx", ".js", ".jsx", ".mjs"], new Set(["node_modules", ".tmp", ".next", "dist", "build", ".git", "coverage", "archive"]))
    .filter((f) => !/lan-safe\.[tj]sx?$/.test(f) && !/(^|\/)(test|tests|__tests__)\//.test(path.relative(root, f)) && !/eslint\.config|workflow-audit/.test(f));
  const hits = [];
  for (const f of files) {
    const t = fs.readFileSync(f, "utf8");
    if (/\.randomUUID\s*\(|navigator\.clipboard|crypto\.subtle|navigator\.serviceWorker|navigator\.mediaDevices|Strict-Transport-Security|upgrade-insecure-requests/.test(t)) hits.push(path.relative(root, f));
  }
  metrics.lanViolations = hits.length;
  if (hits.length) add("mechanical", "lan-secure-context", `${hits.length} files use secure-context APIs or HTTPS-only headers outside lan-safe: ${hits.slice(0, 5).join(", ")}`);
  const eslint = ["eslint.config.js", "eslint.config.mjs", "eslint.config.ts"].map(read).find(Boolean) || "";
  if (!/randomUUID/.test(eslint)) add("mechanical", "lan-lint-rule", "ESLint config has no LAN rule (references/lan.md → Enforcement)");
  if (!exists("test/integration/lan.test.ts") && !exists("test/integration/lan.test.js")) add("mechanical", "lan-integration-test", "test/integration/lan.test.* is missing");
}

// ---- Prompt templates ----------------------------------------------------
if (exists("prompts")) {
  const big = [];
  for (const f of fs.readdirSync(path.join(root, "prompts")).filter((n) => n.endsWith(".md"))) {
    const words = (read(`prompts/${f}`) || "").replace(/<!--[\s\S]*?-->/g, "").replace(/\{\{[^}]*\}\}/g, "").split(/\s+/).filter(Boolean).length;
    if (words > 300) big.push(`${f} (${words} words)`);
  }
  metrics.promptsOverBudget = big.length;
  if (big.length) add("judgement", "prompt-budget", `${big.length} prompt templates exceed ~300 words (llm-module references/llm.md rule 5): ${big.slice(0, 5).join(", ")}`);
}

// ---- Small leaves (local workflow: only S) ------------------------------
if (msText) {
  const sizes = [...msText.matchAll(/^\s*-\s*\*\*Size:\*\*\s*([SML])\b/gm)].map((m) => m[1]);
  const notSmall = sizes.filter((s) => s !== "S").length;
  metrics.leaves = sizes.length;
  metrics.leavesNotSmall = notSmall;
  if (notSmall) add("judgement", "leaf-size", `${notSmall} leaves are not size S; this workflow allows only S leaves (references/planning.md → Small leaves)`);
  if (sizes.length > LIMITS.leavesPerMilestone) add("judgement", "milestone-size", `${sizes.length} leaves in ${milestone} (about 12 implementation leaves + S + V is the limit): split the milestone`);
}

// ---- Shared LLM module (llm-module skill) -----------------------------------
const SKIP = new Set(["node_modules", ".tmp", ".next", "dist", "build", ".git", "coverage", "archive", ".opencode"]);
const norm = (t) => (t ?? "").replace(/\r\n/g, "\n").trimEnd();
const appFiles = walkFiles(root, [".ts", ".tsx", ".js", ".jsx", ".mjs"], SKIP).map((f) => path.relative(root, f).split(path.sep).join("/"));
const isTest = (f) => /(^|\/)(test|tests|__tests__)\//.test(f) || /\.(test|spec)\.[tj]sx?$/.test(f);
const outsideModule = appFiles.filter((f) => !f.startsWith("src/lib/llm/") && !isTest(f) && f !== "scripts/llm-prompt-check.ts");
const directCalls = outsideModule.filter((f) => {
  const t = read(f) || "";
  return /from\s+["'](ai|@ai-sdk\/[\w-]+|openai)["']|require\(["'](ai|@ai-sdk\/[\w-]+|openai)["']\)|\/chat\/completions/.test(t);
});
const hasModule = exists("src/lib/llm/index.ts");
const limitSettings = outsideModule.filter((f) => /\b(maxOutputTokens|max_tokens|reasoning_budget_tokens|thinking_budget_tokens|thinkingBudget)\b/.test(read(f) || ""));
if (hasModule && limitSettings.length) {
  add("judgement", "llm-limits-outside-module", `output limits or thinking budget set outside the shared module (llm-module references/llm.md rule 7: central only): ${limitSettings.slice(0, 5).join(", ")}`);
}
const hardcodedKeys = outsideModule.filter((f) => /apiKey\s*:\s*["'`][^"'`\s]{4,}["'`]|Bearer\s+[A-Za-z0-9._-]{8,}/.test(read(f) || ""));
if (hardcodedKeys.length) {
  add("judgement", "llm-hardcoded-key", `API key or Bearer token hard-coded in app code (llm-module references/llm.md: optional, from settings or LLM_API_KEY only): ${hardcodedKeys.slice(0, 5).join(", ")}`);
}
const modelSettings = outsideModule.filter((f) => /\b(temperature|topP|top_p|topK|top_k|minP|min_p|enable_thinking|chat_template_kwargs)\b/.test(read(f) || ""));
if (hasModule && modelSettings.length) {
  add("judgement", "llm-model-settings", `sampling settings or a thinking switch in app code (llm-module references/llm.md rule 7: llama.cpp's domain, never sent by the app): ${modelSettings.slice(0, 5).join(", ")}`);
}
metrics.llmModule = hasModule;
if (directCalls.length) {
  add("judgement", hasModule ? "llm-direct-calls" : "llm-module-missing",
    `${directCalls.length} files call a model or import the AI SDK outside the shared module: ${directCalls.slice(0, 5).join(", ")}` +
      (hasModule ? "" : " (src/lib/llm/ is missing: copy the llm-module skill's templates/app-ts/ first, as references/llm.md says)"));
}
if (hasModule) {
  // Module 2.9.0+: the module's MANIFEST.json travels with the copy (src/lib/llm/MANIFEST.json, llm-module skill
  // 2.9.0+) and lists every skill-owned file with the sha256 of its normalised text, relative to the project
  // root. Copies from before 2.9.0 have no manifest: they are compared with the frozen 2.8.0 hashes of both
  // workflows' copies (scripts/llm-module-legacy.json). Project tasks' prompts and examples are not compared.
  const sha = (t) => crypto.createHash("sha256").update(norm(t)).digest("hex");
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  let candidates = null;
  let note = "";
  const manifestText = read("src/lib/llm/MANIFEST.json");
  if (manifestText !== null && manifestText !== undefined) {
    try { candidates = [JSON.parse(manifestText).files]; } catch { candidates = null; }
    if (!candidates || !candidates[0] || typeof candidates[0] !== "object") {
      candidates = null;
      metrics.llmModuleChanged = 1;
      add("judgement", "llm-module-edited", "src/lib/llm/MANIFEST.json is unreadable → copy the module again from the llm-module skill");
    }
  } else {
    try {
      candidates = Object.values(JSON.parse(fs.readFileSync(path.join(scriptDir, "llm-module-legacy.json"), "utf8")).variants);
      note = " (module copied before 2.9.0 without MANIFEST.json: compared with module 2.8.0)";
    } catch {
      candidates = null;
      metrics.llmModuleChanged = 1;
      add("judgement", "llm-module-edited", "src/lib/llm/ has no MANIFEST.json (copied before module 2.9.0) and this audit's scripts/llm-module-legacy.json is missing or unreadable, so the copy can't be verified → reinstall the workflow skill, or copy the module again from the llm-module skill");
    }
  }
  if (candidates) {
    const inModule = walkFiles(path.join(root, "src/lib/llm"), [""], new Set()).map((f) => path.relative(root, f).split(path.sep).join("/"));
    let best = null;
    for (const listed of candidates) {
      const changed = Object.entries(listed).filter(([r, want]) => { const t = read(r); return t === null || t === undefined || sha(t) !== String(want).toLowerCase(); }).map(([r]) => r);
      const extra = inModule.filter((r) => r !== "src/lib/llm/MANIFEST.json" && !(r in listed));
      if (!best || changed.length + extra.length < best.changed.length + best.extra.length) best = { changed, extra };
    }
    metrics.llmModuleChanged = best.changed.length + best.extra.length;
    if (metrics.llmModuleChanged) {
      add("judgement", "llm-module-edited",
        `shared LLM module differs from the llm-module skill's copy${note}: ${[...best.changed.map((f) => `${f} (changed or missing)`), ...best.extra.map((f) => `${f} (extra)`)].slice(0, 6).join(", ")} → restore it, or move the change into the llm-module skill as a new version`);
    }
  }
}
const tasksFile = read("src/ai/tasks.ts");
if (tasksFile) {
  const code = tasksFile.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const names = [...new Set([...code.matchAll(/\bname:\s*["']([\w.-]+)["']/g)].map((m) => m[1]))];
  const noTemplate = names.filter((n) => !exists(`prompts/${n}.md`));
  const fewExamples = names.filter((n) => !n.startsWith("_selfcheck")).filter((n) => {
    const dir = path.join(root, "test/prompt-examples", n);
    return !fs.existsSync(dir) || fs.readdirSync(dir).filter((f) => f.endsWith(".json")).length < 3;
  });
  metrics.llmTasks = names.length;
  if (noTemplate.length) add("judgement", "llm-task-template", `AI tasks without prompts/<task>.md: ${noTemplate.join(", ")}`);
  if (fewExamples.length) add("mechanical", "llm-task-examples", `AI tasks with fewer than 3 examples in test/prompt-examples/<task>/: ${fewExamples.join(", ")}`);
}

// ---- Supplied LLM instructions ------------------------------------------
if (exists("prompts/supplied")) {
  const libs = fs.readdirSync(path.join(root, "prompts/supplied"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const problems = [];
  for (const lib of libs) {
    const base = `prompts/supplied/${lib}`;
    const source = read(`${base}/SOURCE.md`);
    if (!source) { problems.push(`${base}: no SOURCE.md`); continue; }
    const listed = new Map([...source.matchAll(/^\|\s*`?([^|`]+?)`?\s*\|\s*([a-f0-9]{64})\s*\|/gim)].map((m) => [m[1].trim(), m[2].toLowerCase()]));
    for (const f of fs.readdirSync(path.join(root, base)).filter((n) => n !== "SOURCE.md")) {
      const want = listed.get(f);
      if (!want) { problems.push(`${base}/${f}: not listed in SOURCE.md`); continue; }
      const got = crypto.createHash("sha256").update(fs.readFileSync(path.join(root, base, f))).digest("hex");
      if (got !== want) problems.push(`${base}/${f}: changed since it was supplied`);
    }
    for (const f of listed.keys()) if (!exists(`${base}/${f}`)) problems.push(`${base}/${f}: listed but missing`);
  }
  metrics.suppliedInstructionProblems = problems.length;
  if (problems.length) add("judgement", "llm-supplied-instructions", `supplied LLM instructions must stay verbatim copies listed with their sha256 in SOURCE.md (llm.md): ${problems.slice(0, 5).join("; ")}`);
}

// ---- ComfyUI app module (references/comfyui.md) ----------------------------
// The module's MANIFEST.json travels with the copy (src/lib/comfyui/ for TypeScript, comfyui_app/ for
// Python) and lists every skill-owned file with its sha256, relative to the folder that contains the
// manifest's top folder (the project root for TypeScript, the folder holding comfyui_app/ for Python).
{
  const manifests = walkFiles(root, [".json"], new Set([...SKIP, ".venv", "venv", "__pycache__"]))
    .map((f) => path.relative(root, f).split(path.sep).join("/"))
    .filter((f) => /(^|\/)src\/lib\/comfyui\/MANIFEST\.json$/.test(f) || /(^|\/)comfyui_app\/MANIFEST\.json$/.test(f));
  const comfyProblems = [];
  for (const m of manifests) {
    const base = m.endsWith("src/lib/comfyui/MANIFEST.json") ? m.slice(0, -"src/lib/comfyui/MANIFEST.json".length) : m.slice(0, -"comfyui_app/MANIFEST.json".length);
    let listed;
    try { listed = JSON.parse(read(m) || "").files; } catch { listed = null; }
    if (!listed || typeof listed !== "object") { comfyProblems.push(`${m}: unreadable manifest`); continue; }
    for (const [rel, want] of Object.entries(listed)) {
      const abs = path.join(root, base, rel);
      if (!fs.existsSync(abs)) { comfyProblems.push(`${base}${rel} (missing)`); continue; }
      const got = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
      if (got !== String(want).toLowerCase()) comfyProblems.push(`${base}${rel} (changed)`);
    }
  }
  metrics.comfyuiModules = manifests.length;
  metrics.comfyuiModuleChanged = comfyProblems.length;
  if (comfyProblems.length) {
    add("judgement", "comfyui-module-edited",
      `ComfyUI app module files differ from their MANIFEST.json: ${comfyProblems.slice(0, 6).join(", ")}${comfyProblems.length > 6 ? ` (+${comfyProblems.length - 6} more)` : ""} → restore them, or move the change into the comfyui skill as a new version (references/comfyui.md)`);
  }
}

// ---- Design sources (references/design.md) --------------------------------
{
  const contract = read("design_contract.md");
  const designFiles = ["design.md", "DESIGN.md", "design-reference", "design"].filter((p) => exists(p));
  if (!contract && designFiles.length) {
    add("judgement", "design-contract-missing", `design sources exist (${designFiles.join(", ")}) but there is no design_contract.md: the app may not follow them (references/design.md §1–§2)`);
  }
  if (contract) {
    const changed = [];
    const rows = [...contract.matchAll(/^\|[^|\n]*\|\s*`?([^|`\n]+?)`?\s*\|\s*([a-f0-9]{64})\s*\|/gim)];
    for (const [, p, want] of rows) {
      const rel = p.trim();
      const abs = path.join(root, rel);
      if (!fs.existsSync(abs)) { changed.push(`${rel}: missing`); continue; }
      if (!fs.statSync(abs).isFile()) continue;
      const got = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
      if (got !== want.toLowerCase()) changed.push(`${rel}: changed since the contract was written`);
    }
    metrics.design = { sourcesWithHash: rows.length, changedSources: changed.length };
    if (!rows.length) add("mechanical", "design-source-hashes", "design_contract.md → Sources lists no sha256 values; add them so changed design sources are detected");
    if (changed.length) add("judgement", "design-source-changed", `design sources changed since design_contract.md was written (needs a change request, references/change-requests.md): ${changed.slice(0, 5).join("; ")}`);
    const screenLeaves = [...msText.matchAll(/^###\s+(\S+)[^\n]*\n(?:(?!^###)[\s\S])*?^-\s+\*\*Screens:\*\*\s*(.+)$/gim)]
      .filter((m) => !/^<|^none\b/i.test(m[2].trim()))
      .map((m) => m[1]);
    const withDesignLine = new Set([...historyText.matchAll(/^##\s+(\S+)[^\n]*\n(?:(?!^## )[\s\S])*?^\*\*Design:\*\*/gim)].map((m) => m[1]));
    const noOutcome = screenLeaves.filter((id) => historyText.includes(id) && !withDesignLine.has(id));
    metrics.design.screenLeaves = screenLeaves.length;
    if (noOutcome.length) add("judgement", "design-comparison-missing", `${noOutcome.length} closed leaves with Screens have no Design comparison outcome in history: ${noOutcome.slice(0, 6).join(", ")}`);
    if (screenLeaves.length && !/page-for-page/i.test(msText)) add("judgement", "design-final-comparison-missing", "the milestone owns screens but its verification checklist has no page-for-page comparison (references/design.md §5)");
  }
}

// ---- Agent permissions ---------------------------------------------------
for (const dir of [".opencode/agents", ".opencode/agent"]) {
  if (!exists(dir)) continue;
  const required = ["edit", "bash", "question", "webfetch", "websearch", "skill", "chrome-devtools_*", "model"];
  const gaps = [];
  for (const f of fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith(".md"))) {
    const front = ((read(`${dir}/${f}`) || "").split(/^---$/m)[1]) || "";
    const missing = required.filter((k) => !new RegExp(`^\\s*"?${k.replace(/[*]/g, "\\*")}"?\\s*:`, "m").test(front));
    if (missing.length) gaps.push(`${f}: ${missing.join(", ")}`);
  }
  metrics.agentPermissionGaps = gaps.length;
  if (gaps.length) add("mechanical", "agent-permissions", `agent files without an explicit rule (OpenCode default applies): ${gaps.slice(0, 6).join("; ")}`);
}

// ---- Output --------------------------------------------------------------
if (asJson) {
  console.log(JSON.stringify({ metrics, findings }, null, 2));
} else {
  console.log(`Workflow audit — ${milestone}`);
  console.log(`Metrics: ${JSON.stringify(metrics)}`);
  for (const cat of ["mechanical", "judgement", "info"]) {
    const list = findings.filter((f) => f.category === cat);
    if (!list.length) continue;
    console.log(`\n${cat.toUpperCase()}`);
    for (const f of list) console.log(`- [${f.check}] ${f.detail}`);
  }
  if (!findings.length) console.log("\nNo findings.");
}
