// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// Deterministic prompt checks (design 8.4). They back the prompt tasks' rules and
// validateSubmittedPrompt (manual or reviewed prompts). Python mirrors them in checks.py; both are
// tested against the same shared fixtures. Self-contained on purpose: no dependency on '@/lib/llm'.
//
// Issue messages are short and content-free (field paths, counts, role names only), because the LLM
// module logs issues. They never contain field text or avoid terms.

import { ComfyError } from './errors';

export type PromptKind = 'image' | 'edit' | 'video' | 'instrumental' | 'song';
export type EditRole = 'image 1' | 'image 2' | 'image 3';
export interface PromptFields {
  prompt?: string;
  style?: string;
  arrangement?: string;
  lyrics?: string;
}

export type CheckCode =
  | 'empty'
  | 'too-long'
  | 'placeholder'
  | 'roles-missing'
  | 'roles-extra'
  | 'video-input-ref'
  | 'instrumental-style'
  | 'arrangement-line'
  | 'song-tags'
  | 'song-lines'
  | 'song-vocal'
  | 'count'
  | 'markdown'
  | 'filler'
  | 'out-of-task'
  | 'avoid-term';

export interface CheckIssue {
  path: string;
  severity: 'fail' | 'warn';
  code: CheckCode;
  message: string;
}

export interface CheckTargets {
  prompt?: number;
  style?: number;
  sections?: number;
  lyricLines?: number;
}

export interface CheckContext {
  /** Edit: the supplied roles, in order (required for kind 'edit'). */
  roles?: EditRole[];
  /** Default 'none'. */
  background?: 'none' | 'greenscreen';
  /** Never sent to a model; warning check only. */
  avoidTerms?: string[];
  /** Word / item targets; defaults in DEFAULT_TARGETS. */
  targets?: CheckTargets;
  /** true: count deviations are warnings only (never fail). */
  manual?: boolean;
}

export const DEFAULT_TARGETS: Record<PromptKind, CheckTargets> = {
  image: { prompt: 100 },
  edit: { prompt: 120 },
  video: { prompt: 120 },
  instrumental: { style: 50, sections: 5 },
  song: { style: 50 },
};

const MAX_TEXT = 10_000;
const KINDS: readonly PromptKind[] = ['image', 'edit', 'video', 'instrumental', 'song'];
const FIELD_NAMES = ['prompt', 'style', 'arrangement', 'lyrics'] as const;
type FieldName = (typeof FIELD_NAMES)[number];
const REQUIRED: Record<PromptKind, readonly FieldName[]> = {
  image: ['prompt'],
  edit: ['prompt'],
  video: ['prompt'],
  instrumental: ['style', 'arrangement'],
  song: ['style', 'lyrics'],
};
const ROLES: readonly EditRole[] = ['image 1', 'image 2', 'image 3'];
const CODE_ORDER: readonly CheckCode[] = [
  'empty', 'too-long', 'placeholder', 'roles-missing', 'roles-extra', 'video-input-ref',
  'instrumental-style', 'arrangement-line', 'song-tags', 'song-lines', 'song-vocal',
  'count', 'markdown', 'filler', 'out-of-task', 'avoid-term',
];

const TAG_LINE = /^\s*\[[^[\]\n]+\]\s*$/;
const PLACEHOLDER = /<[^<>]*>/;
const VOCAL = /\b(vocals?|voice|singer|sung|choir|rap(per)?|male|female|tenor|soprano|alto|baritone|falsetto|duet)\b/i;
const FILLER = /\b(masterpiece|best quality|8k|4k)\b/i;
const IMAGE_N = /\bimage\s*#?\s*(\d+)\b/gi;
const VIDEO_REF = /\b(image\s*#?\s*\d+|the image|source image|reference image|supplied image|input image|the picture)\b/i;
const GREEN = /\b(green\s?screen|chroma[- ]key|transparent background)\b/i;
const MD_HEADING = /^\s{0,3}#{1,6}(\s|$)/m;
const MD_BOLD = /\*\*|__/;
const MD_LIST = /^\s*([-*•+]|\d+[.)])\s+\S/m;
const MD_LABEL = /^\s*(image prompt|prompt|subject|scene|camera|lighting|style)\s*:/im;

// ---- bands (wider than the LLM module's ±30/±60: owner decision, design 15.2 item 2) ----
// Accepted without a warning: target −30% to +100% (100 words → 70-200). Fail: below −60% or above +200%.

function acceptedRange(target: number, minSlack: number) {
  const softLow = Math.max(target * 0.3, minSlack);
  const softHigh = Math.max(target * 1.0, minSlack);
  const hardLow = Math.max(target * 0.6, minSlack * 2);
  const hardHigh = Math.max(target * 2.0, minSlack * 2);
  return {
    ok: [Math.max(1, Math.floor(target - softLow)), Math.ceil(target + softHigh)] as const,
    warn: [Math.max(1, Math.floor(target - hardLow)), Math.ceil(target + hardHigh)] as const,
  };
}

function countWords(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

function lines(s: string): string[] {
  return s.split(/\r?\n/);
}

function bandIssue(path: FieldName, what: string, actual: number, target: number, minSlack: number, manual: boolean): CheckIssue | null {
  if (actual === 0) return null; // reported by the 'empty' rule
  const r = acceptedRange(target, minSlack);
  if (actual >= r.ok[0] && actual <= r.ok[1]) return null;
  const inWarn = actual >= r.warn[0] && actual <= r.warn[1];
  return {
    path,
    severity: inWarn || manual ? 'warn' : 'fail',
    code: 'count',
    message: `${what}: ${actual} (target ${target}, accepted ${r.ok[0]}-${r.ok[1]})`,
  };
}

// ---- validation of the programmer's input ----

function bad(detail: string): ComfyError {
  return new ComfyError('config', { detail });
}

function validateInput(kind: PromptKind, fields: PromptFields, ctx: CheckContext): void {
  if (!KINDS.includes(kind)) throw bad('Unknown prompt kind.');
  if (!fields || typeof fields !== 'object') throw bad('Prompt fields must be an object.');
  for (const name of FIELD_NAMES) {
    const v = (fields as Record<string, unknown>)[name];
    if (v !== undefined && typeof v !== 'string') throw bad(`Field ${name} must be a string.`);
  }
  if (!ctx || typeof ctx !== 'object') throw bad('The check context must be an object.');
  if (ctx.background !== undefined && ctx.background !== 'none' && ctx.background !== 'greenscreen') throw bad('Invalid background.');
  if (ctx.avoidTerms !== undefined && (!Array.isArray(ctx.avoidTerms) || ctx.avoidTerms.some((t) => typeof t !== 'string'))) {
    throw bad('avoidTerms must be an array of strings.');
  }
  for (const [k, v] of Object.entries(ctx.targets ?? {})) {
    if (!['prompt', 'style', 'sections', 'lyricLines'].includes(k)) throw bad(`Unknown target ${k}.`);
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw bad(`Target ${k} must be a positive number.`);
  }
  if (kind === 'edit') {
    const roles = ctx.roles;
    if (!Array.isArray(roles) || roles.length === 0 || roles.some((r) => !ROLES.includes(r))) {
      throw bad("Kind 'edit' needs ctx.roles with image 1, image 2 or image 3.");
    }
  }
}

// ---- checks ----

export function checkPromptFields(kind: PromptKind, fields: PromptFields, ctx: CheckContext = {}): CheckIssue[] {
  validateInput(kind, fields, ctx);
  const manual = ctx.manual === true;
  const targets = { ...DEFAULT_TARGETS[kind], ...(ctx.targets ?? {}) };
  const background = ctx.background ?? 'none';
  const issues: CheckIssue[] = [];
  const add = (path: FieldName, severity: 'fail' | 'warn', code: CheckCode, message: string) => issues.push({ path, severity, code, message });
  const diffusion = kind === 'image' || kind === 'edit' || kind === 'video';

  // Present fields: required ones always; the others only when given (for warning checks).
  const names = FIELD_NAMES.filter((n) => REQUIRED[kind].includes(n));
  for (const name of names) {
    const text = fields[name] ?? '';
    if (!text.trim()) {
      add(name, 'fail', 'empty', 'empty');
      continue;
    }
    if (text.length > MAX_TEXT) add(name, 'fail', 'too-long', `${text.length} characters (maximum ${MAX_TEXT})`);
    if (PLACEHOLDER.test(text)) add(name, 'fail', 'placeholder', 'unresolved <...> placeholder');

    if (name === 'prompt') {
      if (kind === 'edit') {
        const supplied = [...new Set(ctx.roles ?? [])];
        const missing = supplied.filter((r) => !new RegExp(`\\b${r}\\b`, 'i').test(text));
        if (missing.length) add(name, 'fail', 'roles-missing', `missing role names: ${missing.join(', ')}`);
        const nums = new Set(supplied.map((r) => Number(r.slice(6))));
        const extra = new Set<number>();
        for (const m of text.matchAll(IMAGE_N)) if (!nums.has(Number(m[1]))) extra.add(Number(m[1]));
        if (extra.size) add(name, 'fail', 'roles-extra', `roles not supplied: ${[...extra].map((n) => `image ${n}`).join(', ')}`);
      }
      if (kind === 'video' && VIDEO_REF.test(text)) add(name, 'fail', 'video-input-ref', 'refers to the input image');
      if (targets.prompt !== undefined) {
        const b = bandIssue('prompt', 'words', countWords(text), targets.prompt, 2, manual);
        if (b) issues.push(b);
      }
      if (MD_HEADING.test(text) || MD_BOLD.test(text) || MD_LIST.test(text) || MD_LABEL.test(text) || /\n\s*\n/.test(text.trim())) {
        add(name, 'warn', 'markdown', 'Markdown, list, label or several paragraphs');
      }
      if (kind === 'image' && /\bimage\s*#?\s*\d+\b/i.test(text)) add(name, 'warn', 'out-of-task', 'image N in a task without references');
      if (background === 'none' && GREEN.test(text)) add(name, 'warn', 'out-of-task', 'background-removal wording while background is none');
    }

    if (kind === 'instrumental' && name === 'style') {
      if (!/instrumental/i.test(text) || !/no vocals/i.test(text)) add(name, 'fail', 'instrumental-style', 'style needs "instrumental" and "no vocals"');
      if (targets.style !== undefined) {
        const b = bandIssue('style', 'words', countWords(text), targets.style, 2, manual);
        if (b) issues.push(b);
      }
    }
    if (kind === 'instrumental' && name === 'arrangement') {
      const all = lines(text);
      const bad: number[] = [];
      let n = 0;
      all.forEach((l, i) => {
        if (!l.trim()) return;
        n++;
        if (!TAG_LINE.test(l)) bad.push(i + 1);
      });
      if (bad.length) add(name, 'fail', 'arrangement-line', `lines that are not one bracketed tag: ${bad.join(', ')}`);
      if (targets.sections !== undefined) {
        const b = bandIssue('arrangement', 'items', n, targets.sections, 1, manual);
        if (b) issues.push(b);
      }
    }
    if (kind === 'song' && name === 'style') {
      if (!VOCAL.test(text)) add(name, 'fail', 'song-vocal', 'style names no vocal character');
      if (targets.style !== undefined) {
        const b = bandIssue('style', 'words', countWords(text), targets.style, 2, manual);
        if (b) issues.push(b);
      }
    }
    if (kind === 'song' && name === 'lyrics') {
      const nonEmpty = lines(text).filter((l) => l.trim());
      const tags = nonEmpty.filter((l) => TAG_LINE.test(l)).length;
      const sung = nonEmpty.length - tags;
      if (tags === 0) add(name, 'fail', 'song-tags', 'no section tag line');
      if (sung === 0) add(name, 'fail', 'song-lines', 'no sung lines');
      if (targets.lyricLines !== undefined) {
        const b = bandIssue('lyrics', 'items', sung, targets.lyricLines, 1, manual);
        if (b) issues.push(b);
      }
    }

    if (FILLER.test(text)) add(name, 'warn', 'filler', 'filler wording');
    (ctx.avoidTerms ?? []).forEach((term, i) => {
      if (term.trim() && termHits(text, term)) add(name, 'warn', 'avoid-term', `avoidTerms[${i}] appears in ${name}`);
    });
  }

  const rank = (i: CheckIssue) => names.indexOf(i.path as FieldName) * 100 + (i.severity === 'fail' ? 0 : 50) + CODE_ORDER.indexOf(i.code);
  return issues
    .map((issue, idx) => ({ issue, idx }))
    .sort((a, b) => rank(a.issue) - rank(b.issue) || a.idx - b.idx)
    .map((x) => x.issue);
}

function termHits(text: string, term: string): boolean {
  const t = term.trim();
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = /^[\p{L}\p{N}]/u.test(t) ? '(?<![\\p{L}\\p{N}])' : '';
  const end = /[\p{L}\p{N}]$/u.test(t) ? '(?![\\p{L}\\p{N}])' : '';
  return new RegExp(`${start}${esc}${end}`, 'iu').test(text);
}

/** For edited or hand-written prompts: counts deviate as warnings only (manual defaults to true). */
export function validateSubmittedPrompt(
  kind: PromptKind,
  fields: PromptFields,
  ctx: CheckContext = {},
): { ok: boolean; errors: CheckIssue[]; warnings: CheckIssue[] } {
  const issues = checkPromptFields(kind, fields, { ...ctx, manual: ctx.manual ?? true });
  const errors = issues.filter((i) => i.severity === 'fail');
  return { ok: errors.length === 0, errors, warnings: issues.filter((i) => i.severity === 'warn') };
}
