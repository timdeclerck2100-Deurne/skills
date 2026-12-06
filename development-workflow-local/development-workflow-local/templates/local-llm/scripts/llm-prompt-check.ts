// Prompt checks against the live model (llm.md rules 9–10). Copied from the skill; do not edit.
//
//   npx tsx scripts/llm-prompt-check.ts <task> [<task> …] --out .tmp/M3.V
//   npx tsx scripts/llm-prompt-check.ts --all --out .tmp/M7
//
// Runs every example in test/prompt-examples/<task>/*.json once through the app's own module
// (src/lib/llm, src/ai/tasks.ts), appends one ledger line per task to <out>/results.md and saves
// the first usable output per task to <out>/samples/<task>.md for the content review.
// A quality signal, not a flaky test: never re-run until it passes.

import { mkdir, readdir, readFile, appendFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TASKS } from '../src/ai/tasks';
import { checkLlmHealth, getLlmConfig, LlmError, runTask, type PromptVars } from '../src/lib/llm';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? args[outIndex + 1] : '.tmp/prompt-check';
const wanted = args.filter((a, i) => !a.startsWith('--') && (outIndex < 0 || i !== outIndex + 1));
const tasks = args.includes('--all') ? TASKS : TASKS.filter((t) => wanted.includes(t.name));

async function main() {
  if (!tasks.length) {
    console.error(`No tasks selected. Known: ${TASKS.map((t) => t.name).join(', ')}`);
    process.exit(2);
  }
  if (outIndex >= 0 && (!out || out.startsWith('--'))) {
    console.error('--out needs a folder, e.g. --out .tmp/M3.V');
    process.exit(2);
  }
  const unknown = wanted.filter((w) => !TASKS.some((t) => t.name === w));
  if (unknown.length) {
    console.error(`Unknown tasks: ${unknown.join(', ')}. Known: ${TASKS.map((t) => t.name).join(', ')}`);
    process.exit(2); // an explicitly requested task must never be skipped silently
  }

  await mkdir(path.join(out, 'samples'), { recursive: true });
  const ledger = path.join(out, 'results.md');
  const date = new Date().toISOString().slice(0, 10);

  const health = await checkLlmHealth();
  if (!health.ok) {
    const line = `- prompt checks: NOT RUN — model server unavailable (${health.error}) — ${date}`;
    await appendFile(ledger, line + '\n');
    console.log(line);
    process.exit(3);
  }

  const { repair } = await getLlmConfig(); // same central repair policy as the app
  let defects = 0;
  for (const task of tasks) {
    const dir = path.join('test', 'prompt-examples', task.name);
    const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort();
    if (!files.length) {
      defects++;
      const line = `- ${task.name}: NO EXAMPLES in ${dir} — ${date}`;
      await appendFile(ledger, line + '\n');
      console.log(line);
      continue;
    }

    const c = { first: 0, firstWarn: 0, repaired: 0, failed: 0, slowest: 0 };
    let sampleSaved = false;
    for (const f of files) {
      const vars = JSON.parse(await readFile(path.join(dir, f), 'utf8')) as PromptVars;
      const t0 = Date.now();
      try {
        // Shared tools run the complete tool (input checks and code-side work), not only the prompt.
        const r = task.runExample ? await task.runExample(vars) : await runTask(task, vars);
        if (r.repaired) c.repaired++;
        else if (r.status === 'warn') c.firstWarn++;
        else c.first++;
        if (!sampleSaved) {
          sampleSaved = true;
          await writeFile(path.join(out, 'samples', `${task.name}.md`), sample(task.name, f, vars, r.data, r.issues));
        }
      } catch (e) {
        // invalid / cut off / empty are prompt results; anything else is a server problem: stop
        if (!(e instanceof LlmError) || !['invalid', 'truncated', 'empty'].includes(e.code)) throw e;
        c.failed++;
        console.error(`  ${task.name}/${f}: ${e.code}${e.issues.length ? ` — ${e.issues.map((i) => i.message).join('; ')}` : ''}`);
      }
      c.slowest = Math.max(c.slowest, (Date.now() - t0) / 1000);
    }

    if (c.failed >= 2) defects++;
    const line =
      `- ${task.name}: ${files.length} examples — first try ${c.first + c.firstWarn}` +
      `${c.firstWarn ? ` (${c.firstWarn} with warnings)` : ''}, after repair ${c.repaired}, failed ${c.failed}; ` +
      `slowest ${c.slowest.toFixed(1)}s; repair: ${repair}; content: <review samples/${task.name}.md> — ${date}`;
    await appendFile(ledger, line + '\n');
    console.log(line);
  }
  process.exit(defects ? 1 : 0);
}

function sample(name: string, file: string, vars: PromptVars, data: unknown, issues: { message: string }[]): string {
  const output = typeof data === 'string' ? data : '```json\n' + JSON.stringify(data, null, 2) + '\n```';
  return [
    `# Sample: ${name} (${file})`,
    '',
    '## Input',
    '```json',
    JSON.stringify(vars, null, 2),
    '```',
    '',
    '## Output',
    output,
    '',
    `## Warnings: ${issues.length ? issues.map((i) => i.message).join('; ') : 'none'}`,
    '',
    '## Content review (llm.md rule 10): grounded / consistent / clean / complete / not repetitive / fit for use',
    '',
  ].join('\n');
}

main().catch((e) => {
  // Content-free: LlmError messages are fixed texts; anything else only by its class name.
  console.error(e instanceof LlmError ? `${e.code}: ${e.message}` : `prompt check failed (${e instanceof Error ? e.name : 'error'})`);
  process.exit(4);
});
