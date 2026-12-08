#!/usr/bin/env node
// Skill-internal: regenerates the copies inside templates/ from the skill root and rewrites MANIFEST.json.
//   node scripts/sync-templates.mjs          write copies + manifests
//   node scripts/sync-templates.mjs --check  exit 1 when a copy or manifest is out of date
// Run before every release. Projects never run it: they copy templates/app-ts or templates/app-py.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = path.join(ROOT, 'templates');
const check = process.argv.includes('--check');
// The app module has its own version (COMFY_MODULE_VERSION in both modules); the skill VERSION may move
// ahead of it for documentation-only releases (skill 6.1 ships module 6.0.0). The manifests and SOURCE.md
// follow the module version, so a docs-only skill release changes no module file.
const tsVersion = readFileSync(path.join(T, 'app-ts/src/lib/comfyui/index.ts'), 'utf8').match(/COMFY_MODULE_VERSION = '([^']+)'/)?.[1];
const pyVersion = readFileSync(path.join(T, 'app-py/comfyui_app/__init__.py'), 'utf8').match(/COMFY_MODULE_VERSION = "([^"]+)"/)?.[1];
if (!tsVersion || tsVersion !== pyVersion) {
  console.error(`COMFY_MODULE_VERSION differs between app-ts (${tsVersion}) and app-py (${pyVersion})`);
  process.exit(1);
}
const MODULE_VERSION = tsVersion;
const version = MODULE_VERSION.split('.').slice(0, 2).join('.'); // the skill version that introduced this module version
let stale = [];

const WORKFLOWS = [
  'flux.json',
  'krea2.json',
  'flux-image-edit.json',
  'flux-2-image-edit.json',
  'flux-3-image-edit.json',
  'LTX23_Image2video.json',
  'audio_yue2_text2music.json',
];
const GUIDES = readdirSync(ROOT).filter((f) => /^model-prompt-.*\.md$/.test(f)).sort();

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

function put(target, bytes) {
  const current = existsSync(target) ? readFileSync(target) : null;
  if (current && Buffer.compare(current, Buffer.from(bytes)) === 0) return;
  if (check) {
    stale.push(path.relative(ROOT, target));
    return;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (name === 'node_modules' || name === '__pycache__' || name.endsWith('.pyc')) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

// 1. workflow byte copies
for (const wf of WORKFLOWS) {
  const bytes = readFileSync(path.join(ROOT, wf));
  put(path.join(T, 'app-ts/src/lib/comfyui/workflows', wf), bytes);
  put(path.join(T, 'app-py/comfyui_app/workflows', wf), bytes);
}

// 2. model-facing guides for the TS prompt tasks (supplied instructions, llm.md) + SOURCE.md
const rows = GUIDES.map((g) => {
  const bytes = readFileSync(path.join(ROOT, g));
  put(path.join(T, 'app-ts/prompts/supplied/comfyui', g), bytes);
  return `| ${g} | ${sha(bytes)} |`;
});
put(
  path.join(T, 'app-ts/prompts/supplied/comfyui/SOURCE.md'),
  [
    '# Supplied instructions: comfyui',
    '',
    `Library: comfyui skill ${version}. Original paths: the skill root (\`comfyui/<file>\`).`,
    'Byte-for-byte copies of the skill\'s model-facing guides; never edit them. Update by copying the',
    'ComfyUI app module again from a newer comfyui skill version.',
    '',
    '| File | sha256 |',
    '|---|---|',
    ...rows,
    '',
  ].join('\n'),
);

// 3. shared check and builder fixtures (TS and Python assert the same results)
const FIX = path.join(T, 'shared-fixtures');
if (existsSync(FIX)) {
  for (const f of walk(FIX)) {
    const bytes = readFileSync(path.join(FIX, f));
    put(path.join(T, 'app-ts/test/fixtures/comfyui', f), bytes);
    put(path.join(T, 'app-py/tests/fixtures/comfyui', f), bytes);
  }
}

// 4. manifests: every file a project copies unchanged, path relative to the project root
function manifest(dir, manifestRel, module) {
  const files = {};
  for (const f of walk(dir)) {
    if (f === 'README.md' || f === manifestRel) continue;
    files[f] = sha(readFileSync(path.join(dir, f)));
  }
  const text = JSON.stringify({ module, version: MODULE_VERSION, note: 'Skill-owned files: never edit in a project (comfyui skill).', files }, null, 2) + '\n';
  put(path.join(dir, manifestRel), text);
}
if (!check || stale.length === 0) {
  manifest(path.join(T, 'app-ts'), 'src/lib/comfyui/MANIFEST.json', 'comfyui-app-ts');
  if (existsSync(path.join(T, 'app-py/comfyui_app'))) manifest(path.join(T, 'app-py'), 'comfyui_app/MANIFEST.json', 'comfyui-app-py');
}

if (check && stale.length) {
  console.error(`Out of date (run node scripts/sync-templates.mjs):\n  ${stale.join('\n  ')}`);
  process.exit(1);
}
console.log(check ? 'templates in sync' : 'templates synced');
