#!/usr/bin/env node
// Napkin Promotion helper CLI.
// Project state, outdated cascade (spec §12), name checks (§8.3), template
// heading checks (§10.2), document versions (§10.3) and export (§10.4).
// No dependencies. Node 18+.
//
// Projects live in $NAPKIN_HOME (default: ~/napkin-projects), or --home <dir>.
// Run without arguments for help.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

// ---------- args ----------
const BOOL_FLAGS = new Set(['yes', 'typed', 'force', 'json']);
const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    if (BOOL_FLAGS.has(k)) { flags[k] = true; continue; }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { flags[k] = next; i++; } else flags[k] = true;
  } else pos.push(a);
}

const HOME = path.resolve(
  flags.home || process.env.NAPKIN_HOME || path.join(os.homedir(), 'napkin-projects'),
);

function die(msg) { process.stderr.write(`Error: ${msg}\n`); process.exit(1); }
const nowIso = () => new Date().toISOString();
const stamp = () => nowIso().replace(/[:]/g, '').replace(/\..+$/, '');

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

export function slug(s) {
  const out = String(s)
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 48).replace(/-+$/, '');
  return out || 'project';
}

// ---------- settings ----------
const DEFAULT_BANNED = [
  'forge', 'sculptor', 'sculpt', 'smith', 'craft', 'crafter', 'mind', 'genius', 'wizard', 'pilot',
  'copilot', 'nexus', 'synapse', 'neural', 'quantum', 'cortex', 'sage', 'oracle', 'muse', 'spark',
  'flow', 'hub', 'verse', 'sphere', 'labs', 'matrix', 'vertex', 'nova', 'ai', 'gpt', 'bot', 'ify',
];
const DEFAULT_WORKFLOW_VERSION = '3.11';
const settingsPath = () => path.join(HOME, 'settings.json');
function loadSettings() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch { /* defaults */ }
  return {
    bannedWords: Array.isArray(s.bannedWords) ? s.bannedWords : [...DEFAULT_BANNED],
    workflowVersion: s.workflowVersion || DEFAULT_WORKFLOW_VERSION,
  };
}
const saveSettings = (s) => writeAtomic(settingsPath(), JSON.stringify(s, null, 2) + '\n');

// ---------- project state ----------
const STEPS = {
  idea: { label: 'Idea', rank: 'Napkin', statuses: ['empty', 'done'] },
  questions: { label: 'Questions', rank: 'Sketch', statuses: ['empty', 'draft', 'done', 'skipped'] },
  name: { label: 'Name', rank: 'Pitch', statuses: ['empty', 'done'] },
  pitch: { label: 'Marketing copy', rank: 'Pitch', statuses: ['empty', 'done'] },
  blueprint: { label: 'Type, Stack & Scope', rank: 'Blueprint', statuses: ['empty', 'draft', 'confirmed'] },
};
// §12: when <key> changes, these become outdated.
const CASCADE = {
  idea: { targets: ['questions', 'name', 'pitch', 'blueprint', 'documents'], reason: 'Idea changed after this was generated' },
  answers: { targets: ['name', 'pitch', 'blueprint', 'documents'], reason: 'Answers or questions changed after this was generated' },
  name: { targets: ['pitch', 'documents'], reason: 'Chosen name changed after this was generated' },
  pitch: { targets: ['documents'], reason: 'Marketing copy changed after this was generated' },
  blueprint: { targets: ['documents'], reason: 'App type, stack, network target or risk level changed after this was generated' },
  scope: { targets: ['documents'], reason: 'Scope changed after this was generated' },
};
const STEP_TO_CHANGE = { idea: 'idea', questions: 'answers', name: 'name', pitch: 'pitch', blueprint: 'blueprint' };
const DOC_STATUSES = ['not-generated', 'waiting', 'generating', 'done', 'failed'];

function projectDir(id) {
  if (!id) die('Missing project id. Run: list');
  const d = path.join(HOME, id);
  if (!fs.existsSync(path.join(d, 'napkin.json'))) die(`No project "${id}" in ${HOME}. Run: list`);
  return d;
}
const load = (id) => JSON.parse(fs.readFileSync(path.join(projectDir(id), 'napkin.json'), 'utf8'));
function save(st) {
  st.updatedAt = nowIso();
  writeAtomic(path.join(HOME, st.id, 'napkin.json'), JSON.stringify(st, null, 2) + '\n');
}
function newState(id) {
  const t = nowIso();
  const steps = {};
  for (const k of Object.keys(STEPS)) steps[k] = { status: 'empty', outdated: null };
  return { id, title: null, name: null, createdAt: t, updatedAt: t, steps, documents: [] };
}

function ideaSnippet(id) {
  try {
    const txt = fs.readFileSync(path.join(HOME, id, 'idea.md'), 'utf8').replace(/[#*_>`-]/g, ' ');
    const words = txt.split(/\s+/).filter(Boolean).slice(0, 7);
    return words.length ? words.join(' ') + '…' : null;
  } catch { return null; }
}
const displayName = (st) => st.title || st.name || ideaSnippet(st.id) || st.id;

function currentStep(st) {
  const s = st.steps;
  if (s.idea.status !== 'done') return 'Idea (Napkin)';
  if (!['done', 'skipped'].includes(s.questions.status)) return 'Questions (Sketch)';
  if (s.name.status !== 'done') return 'Name & Pitch (Pitch)';
  if (s.blueprint.status !== 'confirmed') return 'Type, Stack & Scope (Blueprint)';
  const m = st.documents.length;
  const n = st.documents.filter((d) => d.status === 'done').length;
  if (m === 0) return 'Documents (Promoted)';
  return `Documents · ${n} of ${m} generated (Promoted)`;
}
function outdatedItems(st) {
  const out = [];
  for (const [k, v] of Object.entries(st.steps)) if (v.outdated) out.push([STEPS[k].label, v.outdated.reason]);
  for (const d of st.documents) if (d.outdated) out.push([d.file, d.outdated.reason]);
  return out;
}

function cascade(st, key, docsSubset, customReason) {
  const c = CASCADE[key];
  if (!c) die(`Unknown change "${key}". Use one of: ${Object.keys(CASCADE).join(', ')}`);
  const reason = customReason || c.reason;
  const at = nowIso();
  const marked = [];
  for (const t of c.targets) {
    if (t === 'documents') {
      for (const d of st.documents) {
        if (d.status !== 'done') continue;
        if (docsSubset && !docsSubset.includes(d.file)) continue;
        d.outdated = { reason, at };
        marked.push(d.file);
      }
    } else if (st.steps[t].status !== 'empty') {
      st.steps[t].outdated = { reason, at };
      marked.push(STEPS[t].label);
    }
  }
  return marked;
}

// §12 last row: a new saved version of the MVP or an extension spec marks later extension specs outdated.
function specCascade(st, file) {
  const m = file.match(/^(\d+)-/);
  if (!m || !(/-mvp\.md$/.test(file) || /^\d+-extension-/.test(file))) return [];
  const n = Number(m[1]);
  const marked = [];
  for (const d of st.documents) {
    const k = d.file.match(/^(\d+)-extension-/);
    if (k && Number(k[1]) > n && d.status === 'done') {
      d.outdated = { reason: `${file} changed after this was generated`, at: nowIso() };
      marked.push(d.file);
    }
  }
  return marked;
}

function printMarked(marked) {
  if (marked.length) console.log(`Marked outdated: ${marked.join(', ')}`);
  else console.log('Nothing downstream to mark outdated.');
}

// ---------- name checks ----------
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
function previousNames(id) {
  const f = path.join(HOME, id, 'names.md');
  if (!fs.existsSync(f)) return new Set();
  const set = new Set();
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*[-*]\s+[^*\n]*?\*\*(.+?)\*\*/);
    if (m) set.add(norm(m[1]));
  }
  return set;
}

// ---------- template heading checks ----------
const D = '[—–-]';
const TEMPLATES = {
  start: [
    [`^# Start prompt ${D} .+ \\(planning session\\)$`, '# Start prompt — <Name> (planning session)'],
    ['^## Specifications$', '## Specifications'],
    ['^## Milestone order$', '## Milestone order'],
    ['^## Planning rules$', '## Planning rules'],
    ['^## Before planning$', '## Before planning'],
    ['^## When done$', '## When done'],
    [`^# Continue prompt ${D} every later session$`, '# Continue prompt — every later session'],
  ],
  mvp: [
    [`^# .+ ${D} MVP Specification$`, '# <Name> — MVP Specification'],
    ['^## Purpose$', '## Purpose'],
    ['^## Platform and technology$', '## Platform and technology'],
    ['^## Users$', '## Users'],
    ['^## Features$', '## Features'],
    ['^## Data$', '## Data'],
    ['^## Experience notes$', '## Experience notes'],
    ['^## Functional boundaries$', '## Functional boundaries'],
    ['^## Success criteria$', '## Success criteria'],
  ],
  extension: [
    [`^# .+ ${D} Extension \\d+: .+$`, '# <Name> — Extension <n>: <Title>'],
    ['^## Purpose$', '## Purpose'],
    ['^## Depends on$', '## Depends on'],
    ['^## Platform$', '## Platform'],
    ['^## Features$', '## Features'],
    ['^## Changes to existing behaviour$', '## Changes to existing behaviour'],
    ['^## Functional boundaries$', '## Functional boundaries'],
    ['^## Success criteria$', '## Success criteria'],
  ],
  agents: [
    [`^# AGENTS\\.md ${D} .+$`, '# AGENTS.md — <Name>'],
    ['^## Risk level$', '## Risk level'],
    ['^## Network target$', '## Network target'],
    ['^## LLM integration$', '## LLM integration'],
    ['^## Execution scope$', '## Execution scope'],
    ['^## Project sources$', '## Project sources'],
    ['^## Project skills$', '## Project skills'],
    ['^## Environment$', '## Environment'],
    ['^## Testing$', '## Testing'],
    ['^## Verification commands$', '## Verification commands'],
    ['^## Project rules$', '## Project rules'],
  ],
};
function templateFor(file) {
  const b = path.basename(file);
  if (b === 'AGENTS.md') return 'agents';
  if (b === 'start-prompt.md') return 'start';
  if (/-mvp\.md$/.test(b)) return 'mvp';
  if (/^\d+-extension-.+\.md$/.test(b)) return 'extension';
  return null;
}
function checkDoc(file, type) {
  const text = fs.readFileSync(file, 'utf8');
  const headings = [];
  let fence = false;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence && /^#{1,2} /.test(line)) headings.push(line.trim());
  }
  const missing = [];
  const unfilled = [];
  let p = 0;
  for (const [re, label] of TEMPLATES[type]) {
    const rx = new RegExp(re);
    let found = -1;
    for (let i = p; i < headings.length; i++) if (rx.test(headings[i])) { found = i; break; }
    if (found === -1) missing.push(label);
    else {
      if (/<[^>]+>/.test(headings[found])) unfilled.push(headings[found]);
      p = found + 1;
    }
  }
  return { missing, unfilled };
}

// ---------- versions ----------
const MAX_VERSIONS = 20;
const historyDir = (id, rel) => path.join(HOME, id, 'history', rel.replace(/[\\/]/g, '__'));
function listVersions(id, rel) {
  const h = historyDir(id, rel);
  if (!fs.existsSync(h)) return [];
  return fs.readdirSync(h).filter((f) => /^\d{3}-/.test(f)).sort();
}
function addVersion(st, rel, source) {
  const d = path.join(HOME, st.id);
  const src = path.join(d, rel);
  if (!fs.existsSync(src)) die(`No file ${rel} in project ${st.id}`);
  const h = historyDir(st.id, rel);
  fs.mkdirSync(h, { recursive: true });
  const existing = listVersions(st.id, rel);
  const next = existing.length ? Number(existing.at(-1).slice(0, 3)) + 1 : 1;
  const name = `${String(next).padStart(3, '0')}-${source}-${stamp()}.md`;
  fs.copyFileSync(src, path.join(h, name));
  const all = listVersions(st.id, rel);
  while (all.length > MAX_VERSIONS) fs.rmSync(path.join(h, all.shift()));
  const marked = rel.startsWith('docs/') ? specCascade(st, path.basename(rel)) : [];
  return { name, marked };
}

// ---------- zip ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const comp = zlib.deflateRawSync(e.data);
    const crc = crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8); lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(e.data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}


// ---------- extend and update mode ----------
function changedFiles(dir) {
  if (flags.changed === undefined) return [];
  const names = typeof flags.changed === 'string' ? flags.changed.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (!names.length) die('--changed needs one or more file names, e.g. --changed 01-app-mvp.md,AGENTS.md');
  for (const n of names) {
    if (path.basename(n) !== n) die(`--changed takes file names inside ${dir}, not paths: ${n}`);
    if (!fs.existsSync(path.join(dir, n))) die(`No file ${n} in ${dir}.`);
  }
  return names;
}
function folderEntries(dir, exclude = []) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !exclude.includes(e.name))
    .map((e) => e.name)
    .sort()
    .map((name) => ({ name, hash: crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex') }));
}
function fingerprint(entries) {
  const h = crypto.createHash('sha256');
  for (const e of entries) h.update(`${e.name}\0${e.hash}\n`);
  return h.digest('hex').slice(0, 16);
}
function firstH1(file) {
  let fence = false;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence && /^# /.test(line)) return line.slice(2).trim();
  }
  return null;
}
function scanSpecs(dir) {
  const files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  const mvp = files.filter((f) => /^\d+-.+-mvp\.md$/.test(f));
  const exts = files.filter((f) => /^\d+-extension-.+\.md$/.test(f))
    .sort((a, b) => Number(a.match(/^\d+/)[0]) - Number(b.match(/^\d+/)[0]));
  const extInfo = exts.map((f) => {
    const h1 = firstH1(path.join(dir, f)) || '';
    const m = h1.match(/Extension (\d+):\s*(.+)$/);
    return { file: f, fileNo: Number(f.match(/^\d+/)[0]), extNo: m ? Number(m[1]) : null, title: m ? m[2].trim() : null };
  });
  const mvpH1 = mvp[0] ? firstH1(path.join(dir, mvp[0])) : null;
  const appName = mvpH1 ? mvpH1.replace(/\s+[—–-]\s+MVP Specification\s*$/, '').trim() : null;
  const allNos = [...mvp, ...exts].map((f) => Number(f.match(/^\d+/)[0]));
  const nextFileNo = (allNos.length ? Math.max(...allNos) : 1) + 1;
  const extNos = extInfo.map((e) => e.extNo).filter((n) => n !== null);
  const nextExtNo = (extNos.length ? Math.max(...extNos) : extInfo.length) + 1;
  return { mvp, extInfo, appName, nextFileNo, nextExtNo };
}

// ---------- commands ----------
const HELP = `Napkin Promotion helper — projects in ${HOME}

Projects
  list                                   Projects home (most recently updated first)
  new "<first words of idea>"            Create a project; prints its id and folder
  status <id>                            Steps, ranks, outdated results, documents
  rename <id> "<title>"                  Set the display title
  duplicate <id>                         Copy everything into a new project
  delete <id> --yes                      Delete a project folder

State (every save of a step result goes through "set")
  set <id> <step> <status>               step: idea|questions|name|pitch|blueprint
                                         Clears that step's outdated mark and marks
                                         existing later results outdated (§12).
  set-name <id> "<Name>"                 Record the chosen name (also: set name done)
  changed <id> <change> [--docs a,b] [--reason "..."]
                                         change: idea|answers|name|pitch|blueprint|scope
  current <id> <step|doc-file>           Mark as current (keep an outdated result)

Documents
  plan-docs <id> <file>...               Set the package file list, in order
  doc <id> <file> <status> [--warn "a; b"]
                                         status: ${DOC_STATUSES.join('|')}
  check-doc <path> [--type mvp|extension|agents|start]
                                         Required # / ## headings, in order (§10.2)
  version <id> <relpath> <generated|edited|restored>
                                         Snapshot a file (docs/X.md, pitch.md) to history
  history <id> <relpath>                 List versions
  restore <id> <relpath> <n>             Make version n current (saved as a new version)
  export <id> [--to <dir>] [--force] [--out <zip>]
                                         Zip as <slug>-plan.zip, or copy files into <dir>

Extend and update mode (both commands only read)
  scan-specs <spec-dir> [--title "<Extension title>"] [--changed a.md,b.md]
                                         Existing MVP/extension specs, next numbers,
                                         target file name, folder fingerprint
                                         (--changed leaves those files out of it)
  verify-specs <spec-dir> <fingerprint> [--new <file>] [--changed a.md,b.md]
                                         Confirms that no other file changed. Pass the
                                         same --changed list as to scan-specs

Names and settings
  check-names <id> [--typed] "<Name>"... KEEP / DROP / WARN per name (§8.3)
  banned list | add <w>... | remove <w>... | reset
  workflow-version [<v>]                 development-workflow version used in AGENTS.md
  slug "<text>"                          Lowercase ASCII hyphen slug
`;

const [cmd, ...rest] = pos;

switch (cmd) {
  case undefined:
  case 'help':
    console.log(HELP);
    break;

  case 'slug':
    console.log(slug(rest.join(' ')));
    break;

  case 'new': {
    const words = rest.join(' ').split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
    fs.mkdirSync(HOME, { recursive: true });
    let id;
    do id = `${slug(words || 'idea')}-${Math.random().toString(36).slice(2, 6)}`;
    while (fs.existsSync(path.join(HOME, id)));
    fs.mkdirSync(path.join(HOME, id, 'docs'), { recursive: true });
    save(newState(id));
    console.log(`Created project ${id}\nFolder: ${path.join(HOME, id)}`);
    break;
  }

  case 'list': {
    if (!fs.existsSync(HOME)) { console.log(`No projects yet (${HOME}).`); break; }
    const rows = [];
    for (const id of fs.readdirSync(HOME)) {
      const f = path.join(HOME, id, 'napkin.json');
      if (!fs.existsSync(f)) continue;
      try { rows.push(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { rows.push({ id, broken: true }); }
    }
    if (!rows.length) { console.log(`No projects yet (${HOME}).`); break; }
    rows.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    if (flags.json) { console.log(JSON.stringify(rows.map((r) => ({ id: r.id, name: r.broken ? null : displayName(r), step: r.broken ? null : currentStep(r), outdated: r.broken ? null : outdatedItems(r).length > 0, updatedAt: r.updatedAt })), null, 2)); break; }
    console.log('| # | Project | Current step | Outdated | Last updated | id |');
    console.log('|---|---|---|---|---|---|');
    rows.forEach((r, i) => {
      if (r.broken) { console.log(`| ${i + 1} | (unreadable napkin.json) | | | | ${r.id} |`); return; }
      const upd = new Date(r.updatedAt).toLocaleString();
      console.log(`| ${i + 1} | ${displayName(r)} | ${currentStep(r)} | ${outdatedItems(r).length ? 'Outdated' : ''} | ${upd} | ${r.id} |`);
    });
    break;
  }

  case 'status': {
    const st = load(rest[0]);
    console.log(`Project: ${displayName(st)}   (id ${st.id})`);
    console.log(`Folder:  ${path.join(HOME, st.id)}`);
    console.log(`Chosen name: ${st.name || '—'}`);
    console.log(`Current step: ${currentStep(st)}\n`);
    for (const [k, info] of Object.entries(STEPS)) {
      const s = st.steps[k];
      const od = s.outdated ? `  [Outdated: ${s.outdated.reason}]` : '';
      console.log(`  ${info.rank.padEnd(9)} ${info.label.padEnd(20)} ${s.status}${od}`);
    }
    if (st.documents.length) {
      console.log('\nDocuments:');
      for (const d of st.documents) {
        const extra = [
          d.outdated ? `Outdated: ${d.outdated.reason}` : null,
          d.warnings?.length ? `Format warning: ${d.warnings.join('; ')}` : null,
        ].filter(Boolean).join(' | ');
        console.log(`  ${d.file.padEnd(40)} ${d.status}${extra ? `  [${extra}]` : ''}`);
      }
    }
    break;
  }

  case 'rename': {
    const st = load(rest[0]);
    const title = rest.slice(1).join(' ').trim();
    if (!title) die('Give a title.');
    st.title = title;
    save(st);
    console.log(`Renamed to "${title}".`);
    break;
  }

  case 'duplicate': {
    const st = load(rest[0]);
    let id;
    do id = `${st.id.replace(/-[a-z0-9]{4}$/, '')}-${Math.random().toString(36).slice(2, 6)}`;
    while (fs.existsSync(path.join(HOME, id)));
    fs.cpSync(path.join(HOME, st.id), path.join(HOME, id), { recursive: true });
    const copy = { ...st, id, title: `${displayName(st)} (copy)`, createdAt: nowIso() };
    save(copy);
    console.log(`Duplicated as ${id}\nFolder: ${path.join(HOME, id)}`);
    break;
  }

  case 'delete': {
    projectDir(rest[0]);
    if (!flags.yes) die('Deleting needs --yes (confirm with the user first).');
    fs.rmSync(path.join(HOME, rest[0]), { recursive: true, force: true });
    console.log(`Deleted ${rest[0]}.`);
    break;
  }

  case 'set': {
    const [id, step, status] = rest;
    const st = load(id);
    if (!STEPS[step]) die(`Unknown step "${step}". Use: ${Object.keys(STEPS).join(', ')}`);
    if (!STEPS[step].statuses.includes(status)) die(`Status for ${step}: ${STEPS[step].statuses.join(', ')}`);
    st.steps[step].status = status;
    st.steps[step].outdated = null;
    st.steps[step].updatedAt = nowIso();
    const marked = status === 'empty' ? [] : cascade(st, STEP_TO_CHANGE[step]);
    save(st);
    console.log(`${STEPS[step].label}: ${status}`);
    printMarked(marked);
    break;
  }

  case 'set-name': {
    const st = load(rest[0]);
    const name = rest.slice(1).join(' ').trim();
    if (!name) die('Give the chosen name.');
    const changedName = st.name && st.name !== name;
    st.name = name;
    st.steps.name.status = 'done';
    st.steps.name.outdated = null;
    st.steps.name.updatedAt = nowIso();
    const marked = changedName ? cascade(st, 'name') : [];
    save(st);
    console.log(`Chosen name: ${name}`);
    printMarked(marked);
    break;
  }

  case 'changed': {
    const [id, key] = rest;
    const st = load(id);
    const docs = typeof flags.docs === 'string' ? flags.docs.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const marked = cascade(st, key, docs, typeof flags.reason === 'string' ? flags.reason : null);
    save(st);
    printMarked(marked);
    break;
  }

  case 'current': {
    const [id, item] = rest;
    const st = load(id);
    if (st.steps[item]) st.steps[item].outdated = null;
    else {
      const d = st.documents.find((x) => x.file === item);
      if (!d) die(`No step or document "${item}".`);
      d.outdated = null;
    }
    save(st);
    console.log(`${item} marked as current.`);
    break;
  }

  case 'plan-docs': {
    const [id, ...files] = rest;
    const st = load(id);
    if (!files.length) die('Give the document file names in package order.');
    const old = new Map(st.documents.map((d) => [d.file, d]));
    st.documents = files.map((f) => old.get(f) || { file: f, status: 'not-generated', warnings: [], outdated: null });
    const dropped = [...old.keys()].filter((f) => !files.includes(f));
    save(st);
    console.log(`Package: ${files.join(', ')}`);
    if (dropped.length) console.log(`No longer in the package (files left in docs/ and history/): ${dropped.join(', ')}`);
    break;
  }

  case 'doc': {
    const [id, file, status] = rest;
    const st = load(id);
    const d = st.documents.find((x) => x.file === file);
    if (!d) die(`"${file}" is not in the package. Run plan-docs first.`);
    if (!DOC_STATUSES.includes(status)) die(`Status: ${DOC_STATUSES.join(', ')}`);
    d.status = status;
    d.updatedAt = nowIso();
    if (status === 'done') {
      d.outdated = null;
      d.warnings = typeof flags.warn === 'string' ? flags.warn.split(';').map((s) => s.trim()).filter(Boolean) : [];
    }
    save(st);
    console.log(`${file}: ${status}${d.warnings?.length && status === 'done' ? ` (warnings: ${d.warnings.join('; ')})` : ''}`);
    break;
  }

  case 'check-doc': {
    const file = rest[0];
    if (!file || !fs.existsSync(file)) die('Give the path of an existing document.');
    const type = typeof flags.type === 'string' ? flags.type : templateFor(file);
    if (!TEMPLATES[type]) die('Cannot tell the template from the file name; pass --type mvp|extension|agents|start');
    const { missing, unfilled } = checkDoc(file, type);
    if (!missing.length && !unfilled.length) { console.log(`OK — ${path.basename(file)} has all required ${type} headings in order.`); break; }
    if (missing.length) console.log(`MISSING (or out of order):\n${missing.map((m) => `  - ${m}`).join('\n')}`);
    if (unfilled.length) console.log(`UNFILLED placeholders in headings:\n${unfilled.map((m) => `  - ${m}`).join('\n')}`);
    process.exitCode = 2;
    break;
  }

  case 'version': {
    const [id, rel, source = 'edited'] = rest;
    if (!['generated', 'edited', 'restored'].includes(source)) die('Source: generated|edited|restored');
    const st = load(id);
    const { name, marked } = addVersion(st, rel, source);
    save(st);
    console.log(`Saved version ${name}`);
    if (marked.length) console.log(`Marked outdated: ${marked.join(', ')}`);
    break;
  }

  case 'history': {
    const [id, rel] = rest;
    load(id);
    const v = listVersions(id, rel);
    if (!v.length) { console.log('No versions yet.'); break; }
    for (const f of v) {
      const m = f.match(/^(\d{3})-(\w+)-(.+)\.md$/);
      console.log(`  ${Number(m[1])}  ${m[2].padEnd(10)} ${m[3]}${f === v.at(-1) ? '  (current)' : ''}`);
    }
    break;
  }

  case 'restore': {
    const [id, rel, n] = rest;
    const st = load(id);
    const v = listVersions(id, rel).find((f) => Number(f.slice(0, 3)) === Number(n));
    if (!v) die(`No version ${n} of ${rel}. Run: history ${id} ${rel}`);
    fs.copyFileSync(path.join(historyDir(id, rel), v), path.join(HOME, id, rel));
    const { name, marked } = addVersion(st, rel, 'restored');
    save(st);
    console.log(`Restored version ${n} as ${name}`);
    if (marked.length) console.log(`Marked outdated: ${marked.join(', ')}`);
    if (rel === 'pitch.md') console.log(`Next: run "set ${id} pitch done" so documents built on the old copy are marked outdated.`);
    break;
  }

  case 'export': {
    const st = load(rest[0]);
    const d = path.join(HOME, st.id);
    const files = st.documents.filter((x) => fs.existsSync(path.join(d, 'docs', x.file)));
    if (!files.length) die('No generated documents to export.');
    const notes = [];
    for (const x of st.documents) {
      if (!fs.existsSync(path.join(d, 'docs', x.file))) notes.push(`${x.file}: not generated`);
      else {
        if (x.outdated) notes.push(`${x.file}: outdated (${x.outdated.reason})`);
        if (x.warnings?.length) notes.push(`${x.file}: format warning (${x.warnings.join('; ')})`);
        if (x.status === 'failed') notes.push(`${x.file}: last generation failed; exporting the saved version`);
      }
    }
    if (notes.length) console.log(`Heads-up before export:\n${notes.map((n) => `  - ${n}`).join('\n')}`);
    if (typeof flags.to === 'string') {
      const to = path.resolve(flags.to);
      fs.mkdirSync(to, { recursive: true });
      for (const x of files) {
        const target = path.join(to, x.file);
        if (fs.existsSync(target) && !flags.force) { console.log(`  skipped ${x.file} (exists; use --force)`); continue; }
        fs.copyFileSync(path.join(d, 'docs', x.file), target);
        console.log(`  copied ${x.file}`);
      }
      console.log(`Exported to ${to}`);
    } else {
      const base = slug(st.name || displayName(st));
      const out = path.resolve(typeof flags.out === 'string' ? flags.out : path.join(d, `${base}-plan.zip`));
      const zip = makeZip(files.map((x) => ({ name: x.file, data: fs.readFileSync(path.join(d, 'docs', x.file)) })));
      writeAtomic(out, zip);
      console.log(`Wrote ${out} (${files.length} files)`);
    }
    break;
  }

  case 'check-names': {
    const [id, ...names] = rest;
    load(id);
    if (!names.length) die('Give one or more names.');
    const { bannedWords } = loadSettings();
    const prev = previousNames(id);
    const seen = new Set();
    let kept = 0;
    for (const raw of names) {
      const name = raw.trim();
      const n = norm(name);
      const problems = [];
      if (name.length >= 25) problems.push('25 or more characters');
      if (name.split(/\s+/).filter(Boolean).length > 3) problems.push('more than 3 words');
      const hits = bannedWords.filter((w) => norm(w) && n.includes(norm(w)));
      if (hits.length) problems.push(`banned word: ${hits.join(', ')}`);
      if (prev.has(n)) problems.push('repeats an earlier name in this project');
      if (seen.has(n)) problems.push('duplicate in this list');
      seen.add(n);
      if (!problems.length) { kept++; console.log(`KEEP  ${name}`); }
      else console.log(`${flags.typed ? 'WARN' : 'DROP'}  ${name} — ${problems.join('; ')}`);
    }
    if (!flags.typed) console.log(`${kept} of ${names.length} kept.`);
    break;
  }

  case 'banned': {
    const [sub, ...words] = rest;
    const s = loadSettings();
    if (!sub || sub === 'list') { console.log(s.bannedWords.join(', ')); break; }
    if (sub === 'add') s.bannedWords = [...new Set([...s.bannedWords, ...words.map((w) => w.toLowerCase())])];
    else if (sub === 'remove') { const r = new Set(words.map((w) => w.toLowerCase())); s.bannedWords = s.bannedWords.filter((w) => !r.has(w)); }
    else if (sub === 'reset') s.bannedWords = [...DEFAULT_BANNED];
    else die('Use: banned list | add <w>... | remove <w>... | reset');
    saveSettings(s);
    console.log(s.bannedWords.join(', '));
    break;
  }

  case 'workflow-version': {
    const s = loadSettings();
    if (rest[0]) { s.workflowVersion = rest[0].replace(/^v/, ''); saveSettings(s); }
    console.log(s.workflowVersion);
    break;
  }

  case 'scan-specs': {
    const dir = path.resolve(rest[0] || '.');
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) die(`No folder ${dir}`);
    const { mvp, extInfo, appName, nextFileNo, nextExtNo } = scanSpecs(dir);
    if (!mvp.length) die(`No MVP spec (NN-<slug>-mvp.md) in ${dir}. Extend and update mode need an existing MVP spec.`);
    const changed = changedFiles(dir);
    if (mvp.length > 1) console.log(`Warning: more than one MVP spec: ${mvp.join(', ')}. Ask the user which one applies.`);
    console.log(`Folder:      ${dir}`);
    console.log(`App name:    ${appName || '(could not read from the MVP heading — ask the user)'}`);
    console.log(`MVP spec:    ${mvp[0]}`);
    console.log('Extensions:');
    if (!extInfo.length) console.log('  (none)');
    for (const e of extInfo) console.log(`  ${e.file}  →  Extension ${e.extNo ?? '?'}: ${e.title ?? '(heading not in template form)'}`);
    const seq = extInfo.map((e) => e.extNo);
    if (seq.some((n, i) => n !== i + 1)) console.log('Warning: extension numbers are not 1, 2, 3 … in file order. Confirm the new number with the user.');
    const nn = String(nextFileNo).padStart(2, '0');
    console.log(`Next:        file number ${nn}, Extension ${nextExtNo}`);
    if (typeof flags.title === 'string') {
      const target = `${nn}-extension-${slug(flags.title)}.md`;
      const exists = fs.existsSync(path.join(dir, target));
      console.log(`Target file: ${target}${exists ? '  — ALREADY EXISTS: choose another title; never overwrite' : '  (free)'}`);
      console.log(`Heading:     # ${appName || '<Name>'} — Extension ${nextExtNo}: ${flags.title}`);
      if (exists) process.exitCode = 2;
    }
    console.log(`Fingerprint: ${fingerprint(folderEntries(dir, changed))}   (pass to verify-specs when done${changed.length ? `; leaves out ${changed.join(', ')}` : ''})`);
    break;
  }

  case 'verify-specs': {
    const dir = path.resolve(rest[0] || '.');
    const fp = rest[1];
    const created = typeof flags.new === 'string' ? path.basename(flags.new) : null;
    const changed = changedFiles(dir);
    if (!fp || (!created && !changed.length)) die('Usage: verify-specs <spec-dir> <fingerprint> [--new <file>] [--changed a.md,b.md]');
    if (created && !fs.existsSync(path.join(dir, created))) die(`New file ${created} not found in ${dir}.`);
    const now = fingerprint(folderEntries(dir, [...changed, ...(created ? [created] : [])]));
    const what = [created && `only ${created} was added`, changed.length && `changes allowed in ${changed.join(', ')}`].filter(Boolean).join('; ');
    if (now === fp) console.log(`OK — ${what}; every other file in ${dir} is unchanged.`);
    else {
      console.log(`CHANGED — files in ${dir} other than ${[created, ...changed].filter(Boolean).join(', ')} differ from the scan (edited, added or removed). Tell the user and suggest checking git status / git diff.`);
      process.exitCode = 2;
    }
    break;
  }

  default:
    die(`Unknown command "${cmd}".\n\n${HELP}`);
}
