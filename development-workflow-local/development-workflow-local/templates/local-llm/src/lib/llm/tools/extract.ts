// Shared local-LLM module. DO NOT EDIT in a project.
//
// Extract fields (llm.md → Shared tools): fills an app-defined, flat record from free text; a field
// is filled only when the text states it, otherwise null. Missing required fields become questions
// with questionForField() and are asked on one card (code-built: no 6-question limit).

import { z } from 'zod/v4';
import { LlmError } from '../errors';
import { defineStructuredTask, runTask, type LlmResult, type LlmTask, type RunOptions } from '../tasks';
import { appRoleOf, assertInput, isRecord, orNone } from './shared';
import { buildQuestion, type Question } from './questions';

export const FIELD_LIMIT = 12;

type Fields = z.ZodObject<Record<string, z.ZodType>>;
type Def = { type: string; [k: string]: unknown };
const defOf = (s: unknown) => (s as { _zod?: { def?: Def } } | null)?._zod?.def;

/** The schema under nullable/optional/default wrappers. */
function inner(s: z.ZodType): z.ZodType {
  let cur = s;
  for (let i = 0; i < 8; i++) {
    const d = defOf(cur);
    if (d && ['nullable', 'optional', 'default', 'readonly'].includes(d.type)) cur = d.innerType as z.ZodType;
    else break;
  }
  return cur;
}

/** The enum values of a field, or null when it isn't an enum. */
function enumValues(field: z.ZodType): string[] | null {
  const d = defOf(inner(field));
  if (d?.type !== 'enum' || !isRecord(d.entries)) return null;
  return Object.values(d.entries).map(String);
}

function checkFields(fields: unknown, fn: string): Record<string, z.ZodType> {
  const d = defOf(fields);
  if (d?.type !== 'object' || !isRecord(d.shape)) throw new LlmError('config', `${fn}: fields must be a z.object(…).`);
  const shape = d.shape as Record<string, z.ZodType>;
  const names = Object.keys(shape);
  if (!names.length || names.length > FIELD_LIMIT) throw new LlmError('config', `${fn}: give 1 to ${FIELD_LIMIT} fields.`);
  for (const name of names) {
    const f = shape[name];
    if (!f.safeParse(null).success) throw new LlmError('config', `${fn}: field "${name}" must be .nullable() (null = not stated).`);
    if (!f.description && !inner(f).description) throw new LlmError('config', `${fn}: field "${name}" needs a .describe(…) text.`);
    const t = defOf(inner(f))?.type;
    if (t === 'object' || t === 'array' || t === 'record') throw new LlmError('config', `${fn}: field "${name}" must be a plain value (fields stay flat).`);
  }
  return shape;
}

const describeOf = (f: z.ZodType) => (f.description ?? inner(f).description ?? '').trim();

export interface ExtractInput<S extends Fields> {
  /** The text to read, e.g. the user's latest message */
  text: string;
  /** conversationText() of earlier turns, when facts may have been stated there */
  conversation?: string;
  /** Flat z.object: every field .nullable() with a .describe(); at most 12 fields */
  fields: S;
  /** Field names the app needs; null ones are listed in `missing` */
  required?: readonly (keyof z.infer<S> & string)[];
  appRole?: string;
}

function extractTask<S extends Fields>(fields: S): LlmTask<z.infer<S>> {
  return defineStructuredTask<z.infer<S>>({ name: '_tool-extract', schema: fields as unknown as z.ZodType<z.infer<S>> });
}

export async function extractFields<S extends Fields>(
  input: ExtractInput<S>,
  opts: RunOptions = {},
): Promise<LlmResult<{ values: z.infer<S>; missing: (keyof z.infer<S> & string)[] }>> {
  assertInput(isRecord(input) && typeof input.text === 'string', 'extractFields: text must be a string');
  const shape = checkFields(input.fields, 'extractFields');
  const required = [...(input.required ?? [])];
  for (const name of required) if (!(name in shape)) throw new LlmError('config', `extractFields: required field "${name}" is not in fields.`);
  const r = await runTask(
    extractTask(input.fields),
    {
      text: orNone(input.text),
      conversation: orNone(input.conversation),
      fields: Object.entries(shape).map(([name, f]) => {
        const values = enumValues(f);
        return `${name}: ${describeOf(f)}${values ? ` (one of: ${values.join(', ')})` : ''}`;
      }),
      appRole: appRoleOf(input.appRole),
    },
    opts,
  );
  const values = r.data as Record<string, unknown>;
  const missing = required.filter((name) => values[name] === null || values[name] === undefined);
  return { ...r, data: { values: r.data, missing } };
}

/**
 * A question for a missing field: enum fields get their values as options (own text is mapped to one
 * of them, so the answer's pick is the field value); other fields get an own-answer field only.
 */
export function questionForField<S extends Fields>(
  fields: S,
  name: keyof z.infer<S> & string,
  opts: { id?: string; prompt?: string; labels?: Record<string, string> } = {},
): Question {
  const shape = checkFields(fields, 'questionForField');
  const f = shape[name];
  assertInput(f, `questionForField: "${name}" is not a field`);
  const values = enumValues(f);
  return buildQuestion({
    id: opts.id ?? name,
    prompt: opts.prompt ?? describeOf(f),
    options: values ? values.map((v) => ({ value: v, label: opts.labels?.[v] ?? v })) : [],
    mapOwnAnswer: !!values,
  });
}

// Prompt check: example files hold { text, conversation?, fields: [{ name, description, values?, type?: 'number' }], required? }.
export const extractFieldsTask: LlmTask<{ value: string | null }> = {
  ...extractTask(z.object({ value: z.string().nullable() })),
  runExample: (example) => {
    const list = example.fields as { name: string; description: string; values?: string[]; type?: 'number' }[];
    const fields = z.object(
      Object.fromEntries(
        list.map((f) => [
          f.name,
          (f.values?.length ? z.enum(f.values as [string, ...string[]]) : f.type === 'number' ? z.number() : z.string()).nullable().describe(f.description),
        ]),
      ),
    );
    return extractFields({
      text: String(example.text ?? ''),
      conversation: typeof example.conversation === 'string' ? example.conversation : undefined,
      fields,
      required: (example.required as string[] | undefined) ?? [],
      appRole: typeof example.appRole === 'string' ? example.appRole : undefined,
    });
  },
};
