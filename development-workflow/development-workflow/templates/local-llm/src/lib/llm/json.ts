// Shared local-LLM module. DO NOT EDIT in a project.
//
// Structured output the Open WebUI way: the module describes the JSON in the prompt, the model
// may wrap it in text or code fences, and the module takes everything from the first `{` to the
// last `}` and parses that. The zod schema then checks the structure.
//
// Tolerant structure (v2.7): before the schema check, three slips that local models make all the time
// are fixed, guided only by the schema, and reported as warnings (never as failures):
//   - a missing field that accepts null       → null
//   - a blank string in a field that accepts null → null
//   - an unknown key in a strict object         → removed
// Nothing else is changed or guessed: wrong types, missing required values and enum mismatches still fail.

import { z } from 'zod/v4';
import { normalizeDeep } from './normalize';
import type { ContentIssue } from './validation';

export type JsonResult<T> =
  | { ok: true; data: T; decoded: unknown; fixes: ContentIssue[] }
  | { ok: false; problem: string; decoded?: unknown };

/** Open WebUI: content[content.find("{") : content.rfind("}") + 1] → json.loads */
export function extractJson(text: string): { ok: true; value: unknown } | { ok: false; problem: string } {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) return { ok: false, problem: 'Your answer contained no JSON object.' };
  try {
    return { ok: true, value: JSON.parse(text.slice(start, end + 1)) };
  } catch (e) {
    // Only the position: Node's parse error quotes part of the answer, which must not reach logs.
    const at = /position (\d+)/.exec(e instanceof Error ? e.message : '')?.[1];
    return { ok: false, problem: `Your JSON could not be parsed${at ? ` (near character ${Number(at) + start})` : ''}.` };
  }
}

/**
 * Extract → normalise (trim, stray fences/quotes) → tolerate (schema-guided fixes) → validate.
 * The schema checks the final value, so what is returned is exactly what was validated.
 * `decoded` is the parsed JSON, for the key check. `fixes` are content-free warnings (paths only).
 */
export function parseStructured<T>(text: string, schema: z.ZodType<T>): JsonResult<T> {
  const extracted = extractJson(text);
  if (!extracted.ok) return extracted;
  const decoded = extracted.value;
  const tolerated = tolerate(normalizeDeep(decoded), schema, '');
  const parsed = schema.safeParse(tolerated.value);
  if (parsed.success) return { ok: true, data: parsed.data, decoded, fixes: tolerated.fixes };
  // Field paths and issue kinds only, never values from the answer.
  const issues = parsed.error.issues
    .slice(0, 8)
    .map((i) => `${i.path.length ? i.path.join('.') : '(root)'}: ${i.code.replace(/_/g, ' ')}${'expected' in i && typeof i.expected === 'string' ? ` (expected ${i.expected})` : ''}`)
    .join('; ');
  return { ok: false, problem: `Your JSON does not match the required structure: ${issues}.`, decoded };
}

/** Appended to the system prompt of structured tasks. Not part of the template's word budget. */
export function jsonInstruction(schema: z.ZodType<unknown>): string {
  const jsonSchema = { ...(z.toJSONSchema(schema) as Record<string, unknown>) };
  delete jsonSchema.$schema;
  return [
    'Answer with one JSON object that matches this JSON Schema. Use the field descriptions as guidance.',
    '```json',
    JSON.stringify(jsonSchema),
    '```',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Schema-guided tolerance. Reads zod v4's schema definitions (`_zod.def`); unknown schema kinds
// are left alone, so the worst case is the strict behaviour of v2.6.

type Def = { type: string; [k: string]: unknown };
type Tolerated = { value: unknown; fixes: ContentIssue[] };

const WRAPPERS = new Set(['nullable', 'optional', 'default', 'prefault', 'nonoptional', 'readonly', 'catch']);

function defOf(schema: unknown): Def | undefined {
  return (schema as { _zod?: { def?: Def } } | null)?._zod?.def;
}

/** The schema under nullable/optional/default/… wrappers, pipes and lazy schemas. */
function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  for (let i = 0; i < 32; i++) {
    const d = defOf(s);
    if (!d) return s;
    if (WRAPPERS.has(d.type)) s = d.innerType as z.ZodType;
    else if (d.type === 'pipe') s = d.in as z.ZodType;
    else if (d.type === 'lazy') s = (d.getter as () => z.ZodType)();
    else return s;
  }
  return s;
}

const accepts = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;
const join = (path: string, key: string | number) => (path ? `${path}.${key}` : String(key));
const warn = (path: string, message: string): ContentIssue => ({ path, severity: 'warn', message });

/** Applies the three fixes; never changes a value the fixes don't cover. Exported for tests. */
export function tolerate(value: unknown, schema: z.ZodType, path = ''): Tolerated {
  const s = unwrap(schema);
  const d = defOf(s);
  if (!d || value === null || value === undefined) return { value, fixes: [] };

  if (d.type === 'object' && typeof value === 'object' && !Array.isArray(value)) {
    const shape = (d.shape ?? {}) as Record<string, z.ZodType>;
    const input = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const fixes: ContentIssue[] = [];
    for (const [key, field] of Object.entries(shape)) {
      const p = join(path, key);
      const present = Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined;
      if (!present) {
        if (!accepts(field, undefined) && accepts(field, null)) {
          out[key] = null;
          fixes.push(warn(p, 'missing field set to null'));
        }
        continue;
      }
      const v = input[key];
      if (typeof v === 'string' && !v.trim() && accepts(field, null)) {
        out[key] = null;
        fixes.push(warn(p, 'blank text set to null'));
        continue;
      }
      const inner = tolerate(v, field, p);
      out[key] = inner.value;
      fixes.push(...inner.fixes);
    }
    const strict = defOf(d.catchall)?.type === 'never';
    const unknown = Object.keys(input).filter((k) => !(k in shape));
    for (const k of unknown) if (!strict) out[k] = input[k]; // non-strict objects: the schema decides
    // Content-free: the parent path and a count, never the key names (they are model output).
    if (strict && unknown.length) fixes.push(warn(path, `${unknown.length} unknown field${unknown.length > 1 ? 's' : ''} removed`));
    return { value: out, fixes };
  }

  if (d.type === 'array' && Array.isArray(value)) {
    const fixes: ContentIssue[] = [];
    const out = value.map((v, i) => {
      const r = tolerate(v, d.element as z.ZodType, join(path, i));
      fixes.push(...r.fixes);
      return r.value;
    });
    return { value: out, fixes };
  }

  if (d.type === 'record' && typeof value === 'object' && !Array.isArray(value)) {
    const fixes: ContentIssue[] = [];
    const out = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => {
      const r = tolerate(v, d.valueType as z.ZodType, join(path, k));
      fixes.push(...r.fixes);
      return [k, r.value];
    }));
    return { value: out, fixes };
  }

  if (d.type === 'union') {
    let options = (d.options ?? []) as z.ZodType[];
    // A value that already fits an option stays with that option (tolerance can't move it to another
    // one by stripping fields); fixes are kept only when the result is still valid.
    const fitting = options.find((o) => accepts(o, value));
    if (fitting) {
      const r = tolerate(value, fitting, path);
      return accepts(s, r.value) ? r : { value, fixes: [] };
    }
    // Discriminated unions: only the options whose discriminator matches the answer's.
    const key = typeof d.discriminator === 'string' ? d.discriminator : undefined;
    if (key && typeof value === 'object' && !Array.isArray(value)) {
      const tag = (value as Record<string, unknown>)[key];
      options = options.filter((o) => {
        const f = (defOf(unwrap(o))?.shape as Record<string, z.ZodType> | undefined)?.[key];
        return !f || accepts(f, tag);
      });
    }
    // Otherwise the first option the tolerated value fits; none fits → unchanged (the schema reports it).
    for (const option of options) {
      const r = tolerate(value, option, path);
      if (accepts(option, r.value) && accepts(s, r.value)) return r;
    }
    return { value, fixes: [] };
  }

  return { value, fixes: [] };
}
