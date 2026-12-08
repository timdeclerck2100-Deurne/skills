#!/usr/bin/env node
// Skill-internal: rewrites templates/app-ts/src/lib/llm/MANIFEST.json from the skill-owned files.
//   node scripts/build-manifest.mjs          write the manifest
//   node scripts/build-manifest.mjs --check  exit 1 when the manifest is stale or the versions disagree
// Run before every release. Projects never run it: they copy templates/app-ts.
//
// Hashes are sha256 of the file text with CRLF turned into LF and trailing whitespace trimmed, the
// same normalisation the development-workflow audit uses, so a checkout with CRLF line ends still matches.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'templates', 'app-ts');
const MANIFEST = path.join(APP, 'src/lib/llm/MANIFEST.json');
const check = process.argv.includes('--check');
const problems = [];

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(path.relative(APP, full).split(path.sep).join('/'));
  }
  return out;
}

// The skill-owned set. Starting files (src/ai/tasks.ts, prompts/_selfcheck-*, their examples) are the
// project's and are not listed.
const owned = [
  ...walk(path.join(APP, 'src/lib/llm')).filter((f) => f.endsWith('.ts')),
  'scripts/llm-prompt-check.ts',
  ...walk(path.join(APP, 'test')).filter((f) => /^test\/llm-[\w-]+\.test\.ts$/.test(f)),
  ...walk(path.join(APP, 'prompts')).filter((f) => /^prompts\/_tool-[^/]+\.md$/.test(f)),
  ...walk(path.join(APP, 'test/prompt-examples')).filter((f) => /^test\/prompt-examples\/_tool-[^/]+\/[^/]+\.json$/.test(f)),
].sort();

const norm = (t) => t.replace(/\r\n/g, '\n').trimEnd();
const hash = (f) => createHash('sha256').update(norm(readFileSync(path.join(APP, f), 'utf8'))).digest('hex');

// Versions: VERSION, SKILL.md metadata.version and LLM_MODULE_VERSION must agree.
const version = readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const skillVersion = readFileSync(path.join(ROOT, 'SKILL.md'), 'utf8').match(/^\s+version:\s*"([^"]+)"/m)?.[1];
const moduleVersion = readFileSync(path.join(APP, 'src/lib/llm/config.ts'), 'utf8').match(/LLM_MODULE_VERSION\s*=\s*'([^']+)'/)?.[1];
if (skillVersion !== version) problems.push(`SKILL.md metadata.version is ${skillVersion}, VERSION is ${version}`);
if (moduleVersion !== version) problems.push(`LLM_MODULE_VERSION is ${moduleVersion}, VERSION is ${version}`);

const manifest = {
  module: 'llm-module-app-ts',
  version,
  note: 'Skill-owned files: never edit in a project (llm-module skill). Paths are relative to the project root; sha256 of the text with CRLF as LF and trailing whitespace trimmed.',
  files: Object.fromEntries(owned.map((f) => [f, hash(f)])),
};
const text = JSON.stringify(manifest, null, 2) + '\n';

if (check) {
  const current = existsSync(MANIFEST) ? readFileSync(MANIFEST, 'utf8') : '';
  if (current !== text) problems.push('templates/app-ts/src/lib/llm/MANIFEST.json is stale: run node scripts/build-manifest.mjs');
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    process.exit(1);
  }
  console.log(`✓ manifest up to date (${owned.length} files, version ${version})`);
} else {
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    process.exit(1);
  }
  writeFileSync(MANIFEST, text);
  console.log(`wrote ${path.relative(ROOT, MANIFEST)} (${owned.length} files, version ${version})`);
}
