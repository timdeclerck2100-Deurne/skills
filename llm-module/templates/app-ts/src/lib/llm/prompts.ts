// Shared local-LLM module. DO NOT EDIT in a project.
//
// One template per task: prompts/<task>.md (llm.md rule 6).
//   - Text above the line `<!-- user -->` is the system prompt; text below it is the user message.
//   - Placeholders: {{name}}. Every placeholder needs a value; a list becomes "- item" lines.
//   - Other HTML comments (<!-- note -->) are notes for people and are not sent.
//   - Supplied instructions: {{> supplied/<library>/<file>.md}} inserts a complete prompt guide from a
//     skill library (e.g. the ComfyUI skill's krea2-system-prompt-reference.md) verbatim: no placeholders
//     filled and no comments removed inside it. Only files under prompts/supplied/ can be included.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { LlmError } from './errors';

export type PromptValue = string | number | readonly string[];
export type PromptVars = Record<string, PromptValue>;

const USER_MARKER = /^[ \t]*<!--\s*user\s*-->[ \t]*$/m;
const INCLUDE = /\{\{>\s*([^}\s]+)\s*\}\}/g;
const SUPPLIED_DIR = 'supplied';

export async function renderPrompt(
  task: string,
  vars: PromptVars,
  promptsDir: string,
): Promise<{ system: string; user: string }> {
  const file = path.resolve(promptsDir, `${task}.md`);
  let template: string;
  try {
    template = await readFile(file, 'utf8');
  } catch {
    throw new LlmError('config', `Prompt template missing: ${file}`);
  }
  const [systemPart, userPart = ''] = template.split(USER_MARKER);
  return {
    system: await renderPart(task, systemPart, vars, promptsDir),
    user: await renderPart(task, userPart, vars, promptsDir),
  };
}

/**
 * Supplied instructions are taken out of the template before placeholders are filled and put back
 * afterwards, so a value (e.g. user input) can never pull in a file and nothing inside them is processed.
 */
async function renderPart(task: string, text: string, vars: PromptVars, promptsDir: string): Promise<string> {
  const refs: string[] = [];
  const withTokens = text.replaceAll('\u0000', '').replace(INCLUDE, (_, ref: string) => `\u0000${refs.push(ref) - 1}\u0000`);
  const filled = fill(task, withTokens, vars);
  if (!refs.length) return filled;
  const contents = await readSupplied(task, refs, promptsDir);
  // The only NULs left are the pairs around each reference number, so every odd part is a reference.
  return filled.split('\u0000').map((part, i) => (i % 2 ? contents[Number(part)] : part)).join('');
}

function fill(task: string, text: string, vars: PromptVars): string {
  const withoutNotes = text.replace(/<!--[\s\S]*?-->/g, '');
  return withoutNotes
    .replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, name: string) => {
      const value = vars[name];
      if (value === undefined || value === null) {
        throw new LlmError('config', `Prompt ${task}: no value for {{${name}}}`);
      }
      const text = Array.isArray(value) ? value.map((v) => `- ${v}`).join('\n') : String(value);
      return text.replaceAll('\u0000', '');
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readSupplied(task: string, refs: string[], promptsDir: string): Promise<string[]> {
  const root = path.resolve(promptsDir, SUPPLIED_DIR);
  const out: string[] = [];
  for (const ref of refs) {
    const file = path.resolve(promptsDir, ref);
    if (!file.startsWith(root + path.sep)) {
      throw new LlmError('config', `Prompt ${task}: {{> ${ref}}} must point to a file under prompts/${SUPPLIED_DIR}/`);
    }
    try {
      out.push((await readFile(file, 'utf8')).trim());
    } catch {
      throw new LlmError('config', `Prompt ${task}: supplied instructions missing: prompts/${ref}`);
    }
  }
  return out;
}

/** Word count of a template's own text: no placeholders, no notes, no supplied instructions (llm.md rule 5). */
export function templateWords(template: string): number {
  return template
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .split(/\s+/)
    .filter(Boolean).length;
}
