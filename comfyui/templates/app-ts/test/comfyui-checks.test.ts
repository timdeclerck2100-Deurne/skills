// ComfyUI app module tests (comfyui skill). Copied unchanged; never edited in a project.
// Deterministic prompt checks against the shared fixtures (test/fixtures/comfyui/checks.json).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ComfyError,
  DEFAULT_TARGETS,
  checkPromptFields,
  validateSubmittedPrompt,
  type CheckContext,
  type PromptFields,
  type PromptKind,
} from '@/lib/comfyui';

interface Case {
  name: string;
  kind: PromptKind;
  fields: PromptFields;
  ctx?: CheckContext;
  submitted?: boolean;
  expect: { path: string; severity: string; code: string }[];
}

const fixtures = JSON.parse(readFileSync(path.resolve('test/fixtures/comfyui/checks.json'), 'utf8')) as { cases: Case[] };
const brief = (l: { path: string; severity: string; code: string }[]) => l.map(({ path: p, severity, code }) => ({ path: p, severity, code }));

describe('shared check fixtures', () => {
  it('cover every code', () => {
    const codes = new Set(fixtures.cases.flatMap((c) => c.expect.map((e) => e.code)));
    for (const code of ['empty', 'too-long', 'placeholder', 'roles-missing', 'roles-extra', 'video-input-ref', 'instrumental-style', 'arrangement-line', 'song-tags', 'song-lines', 'song-vocal', 'count', 'markdown', 'filler', 'out-of-task', 'avoid-term']) {
      expect(codes.has(code), code).toBe(true);
    }
  });

  for (const c of fixtures.cases) {
    it(c.name, () => {
      const actual = c.submitted
        ? (() => {
            const r = validateSubmittedPrompt(c.kind, c.fields, c.ctx);
            expect(r.ok).toBe(r.errors.length === 0);
            return [...r.errors, ...r.warnings];
          })()
        : checkPromptFields(c.kind, c.fields, c.ctx);
      expect(brief(actual)).toEqual(c.expect);
    });
  }
});

describe('config errors', () => {
  const isConfig = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return e instanceof ComfyError && e.code === 'config';
    }
    return false;
  };
  it('rejects an invalid kind, wrong field types and a bad context', () => {
    expect(isConfig(() => checkPromptFields('poster' as PromptKind, { prompt: 'x' }))).toBe(true);
    expect(isConfig(() => checkPromptFields('image', { prompt: 5 as unknown as string }))).toBe(true);
    expect(isConfig(() => checkPromptFields('song', { style: 'female vocals', lyrics: ['[Verse]'] as unknown as string }))).toBe(true);
    expect(isConfig(() => checkPromptFields('image', { prompt: 'x' }, { avoidTerms: [1] as unknown as string[] }))).toBe(true);
    expect(isConfig(() => checkPromptFields('image', { prompt: 'x' }, { targets: { prompt: 0 } }))).toBe(true);
    expect(isConfig(() => validateSubmittedPrompt('video', null as unknown as PromptFields))).toBe(true);
  });
  it('needs roles for kind edit', () => {
    expect(isConfig(() => checkPromptFields('edit', { prompt: 'Change image 1.' }))).toBe(true);
    expect(isConfig(() => checkPromptFields('edit', { prompt: 'Change image 1.' }, { roles: [] }))).toBe(true);
    expect(isConfig(() => checkPromptFields('edit', { prompt: 'Change image 1.' }, { roles: ['image 4' as 'image 1'] }))).toBe(true);
  });
  it('has default targets for every kind', () => {
    expect(DEFAULT_TARGETS.image.prompt).toBe(100);
    expect(DEFAULT_TARGETS.edit.prompt).toBe(120);
    expect(DEFAULT_TARGETS.video.prompt).toBe(120);
    expect(DEFAULT_TARGETS.instrumental).toEqual({ style: 50, sections: 5 });
    expect(DEFAULT_TARGETS.song.style).toBe(50);
    expect(DEFAULT_TARGETS.song.lyricLines).toBeUndefined();
  });
});

describe('check behaviour', () => {
  it('never modifies or trims the fields or the context', () => {
    const fields = { prompt: '  Image prompt: a (red lantern)++ in <mist>  \n\n' };
    const ctx: CheckContext = { avoidTerms: ['lantern'], roles: ['image 1'] };
    const f = structuredClone(fields);
    const x = structuredClone(ctx);
    checkPromptFields('image', fields, ctx);
    validateSubmittedPrompt('image', fields, ctx);
    expect(fields).toEqual(f);
    expect(ctx).toEqual(x);
  });

  it('messages never contain avoid terms or field text', () => {
    const secret = 'Zorblax Quimby';
    const fields = { prompt: `# Masterpiece ${secret} <${secret}> image 4` };
    const issues = checkPromptFields('image', fields, { avoidTerms: [secret, 'Quimby'], targets: { prompt: 50 } });
    expect(issues.some((i) => i.code === 'avoid-term')).toBe(true);
    for (const i of issues) {
      expect(i.message).not.toContain('Zorblax');
      expect(i.message).not.toContain('Quimby');
      expect(i.message).not.toContain('Masterpiece');
    }
    expect(issues.find((i) => i.code === 'avoid-term')?.message).toBe('avoidTerms[0] appears in prompt');
  });

  it('issues are deterministic', () => {
    const f = { prompt: '# Masterpiece <x> image 3' };
    expect(checkPromptFields('image', f, { targets: { prompt: 40 } })).toEqual(checkPromptFields('image', f, { targets: { prompt: 40 } }));
  });
});

describe('manual prompts (validateSubmittedPrompt)', () => {
  const short = { prompt: 'A red lantern over a paper door at dusk.' };
  it('is ok with warnings only for a count deviation', () => {
    const r = validateSubmittedPrompt('image', short);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toEqual(['count']);
  });
  it('is not ok with a hard error, and lists errors apart from warnings', () => {
    const r = validateSubmittedPrompt('video', { prompt: 'The image comes alive, best quality.' });
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.code)).toEqual(['video-input-ref']);
    expect(r.warnings.map((w) => w.code)).toEqual(['count', 'filler']);
  });
  it('lets the caller turn manual off', () => {
    expect(validateSubmittedPrompt('image', short, { manual: false }).ok).toBe(false);
  });
});
