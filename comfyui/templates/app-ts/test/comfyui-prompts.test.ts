// ComfyUI app module tests (comfyui skill). Copied unchanged; never edited in a project.
// Prompt tasks and functions with a stubbed LLM HTTP boundary (createLlmStub). No live model.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { configureLlm, LlmError, renderPrompt, resetLlmConfig, templateWords } from '@/lib/llm';
import { createLlmStub, stubConfig } from '@/lib/llm/testing';
import {
  COMFY_PROMPT_TASKS,
  COMFY_PROMPT_TASK_LIST,
  comfyPromptVars,
  SUBJECT_ALONE,
  videoLength,
  musicLength,
  writeEditPrompt,
  writeImagePrompt,
  writeMusicPrompt,
  writeVideoPrompt,
  type EditPromptInput,
  type ImagePromptInput,
  type MusicPromptInput,
  type VideoPromptInput,
} from '@/lib/comfyui';

const use = (stub: { fetch: typeof fetch }) => configureLlm(() => ({ ...stubConfig, fetch: stub.fetch }));
afterEach(resetLlmConfig);

const text = (n: number, word = 'lantern') => Array.from({ length: n }, () => word).join(' ');
const reply = (o: Record<string, string>) => JSON.stringify(o);
const bodyText = (stub: ReturnType<typeof createLlmStub>) => JSON.stringify(stub.requests.map((r) => r.body));
const lastUser = (stub: ReturnType<typeof createLlmStub>, i = 0) => {
  const m = (stub.requests[i].body.messages as { role: string; content: unknown }[]).filter((x) => x.role === 'user')[0];
  return String(m.content);
};
const systemOf = (stub: ReturnType<typeof createLlmStub>, i = 0) =>
  (stub.requests[i].body.messages as { role: string; content: string }[]).filter((x) => x.role === 'system').map((x) => x.content).join('\n');

const image: ImagePromptInput = {
  purpose: 'a full-body portrait of a visual-novel character',
  subjects: [{ label: 'Mira', age: '27', facts: 'sharp black bob, navy apron' }],
  setting: 'A ramen bar at night',
  scene: 'She wipes the counter.',
  direction: 'Calm but sad.',
  framing: 'tall portrait',
  avoidTerms: ['ZORBLAX'],
};
const refs = (n: number): EditPromptInput['references'] =>
  Array.from({ length: n }, (_, i) => ({ role: `image ${i + 1}` as 'image 1', contributes: `part ${i + 1}`, known: i === 1 ? null : `source ${i + 1}` }));
const edit: EditPromptInput = { purpose: 'a group scene', references: refs(2), subjects: [], direction: 'Put them together.', avoidTerms: ['ZORBLAX'] };
const video: VideoPromptInput = {
  purpose: 'a short clip',
  firstFrame: { known: 'Mira behind the counter', subjectLabels: ['Mira'] },
  subjects: [{ label: 'Mira', facts: 'navy apron' }],
  direction: 'She smiles.',
  durationSeconds: 5,
  avoidTerms: ['ZORBLAX'],
};
const music: MusicPromptInput = { purpose: 'a scene underscore', direction: 'Soft and warm.', durationSeconds: 90, vocals: false, avoidTerms: ['ZORBLAX'] };

const goodEdit = `Keep the character from image 1 and place them in the room from image 2. ${text(110)}`;
const goodVideo = `The woman smiles and turns toward the window. ${text(110)}`;
const goodInstrumental = {
  style: `Instrumental, no vocals, ${text(46, 'warm')}`,
  arrangement: '[Intro - sparse piano]\n\n[Theme - warm strings enter]\n\n[Build - fuller rhythm]\n\n[Outro - quiet resolution]',
};
const lyricLines = (n: number) => Array.from({ length: n }, (_, i) => `Morning light line ${i}`).join('\n');
const goodSong = {
  style: `English, pop, intimate female lead vocal, ${text(40, 'warm')}`,
  lyrics: `[Verse]\n${lyricLines(7)}\n\n[Chorus]\n${lyricLines(8)}`,
};

describe('writeImagePrompt', () => {
  it('maps a valid first answer to fields with status ok', async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    const r = await writeImagePrompt(image);
    expect(r.fields).toEqual({ prompt: text(100) });
    expect(r.status).toBe('ok');
    expect(r.repaired).toBe(false);
    expect(stub.requests).toHaveLength(1);
    const user = lastUser(stub);
    expect(user).toContain('Mira (age 27): sharp black bob, navy apron');
    expect(systemOf(stub)).toContain('Flux 2 Klein');
    expect(systemOf(stub)).toContain('a full-body portrait of a visual-novel character');
  });

  it("uses the Krea 2 task with model: 'krea2'", async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    await writeImagePrompt({ ...image, model: 'krea2' });
    expect(systemOf(stub)).toContain('Krea 2');
    expect(systemOf(stub)).not.toContain('Flux');
  });

  it('formats absent optional values as (none)', async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    await writeImagePrompt({ purpose: 'a background' });
    const user = lastUser(stub);
    expect(user).toContain('Subjects:\n(none)');
    expect(user).toContain('Framing:\n(none)');
    expect(user).not.toContain('{{');
  });

  it('repairs a prompt far outside the word band, once', async () => {
    const stub = createLlmStub([reply({ prompt: text(5) }), reply({ prompt: text(100) })]);
    use(stub);
    const r = await writeImagePrompt(image);
    expect(r.repaired).toBe(true);
    expect(stub.requests).toHaveLength(2);
  });

  it('fails with invalid after a second invalid answer', async () => {
    const stub = createLlmStub(reply({ prompt: text(5) }));
    use(stub);
    await expect(writeImagePrompt(image)).rejects.toMatchObject({ code: 'invalid' });
    await expect(writeImagePrompt(image)).rejects.toBeInstanceOf(LlmError);
  });

  it('returns status warn for a warning (avoid term) and keeps the issue content-free', async () => {
    const stub = createLlmStub(reply({ prompt: `${text(98)} ZORBLAX` }));
    use(stub);
    const r = await writeImagePrompt(image);
    expect(r.status).toBe('warn');
    expect(r.issues.map((i) => i.path)).toEqual(['prompt']);
    expect(JSON.stringify(r.issues)).not.toContain('ZORBLAX');
  });

  it('warns about green-screen wording unless the background is greenscreen (check only)', async () => {
    const wording = `${text(95)} on a green screen background`;
    use(createLlmStub(reply({ prompt: wording })));
    expect((await writeImagePrompt(image)).status).toBe('warn');
    use(createLlmStub(reply({ prompt: wording })));
    expect((await writeImagePrompt({ ...image, background: 'greenscreen' })).status).toBe('ok');
  });

  it('never sends avoidTerms or background to the model', async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    await writeImagePrompt({ ...image, background: 'greenscreen' });
    expect(bodyText(stub)).not.toContain('ZORBLAX');
    expect(bodyText(stub).toLowerCase()).not.toMatch(/green ?screen/);
  });

  it('greenscreen: image and edit prompts get no setting, no scene and the subject-alone framing, never the backdrop', () => {
    const withSetting = { ...image, setting: 'A cramped ramen kitchen with brass stockpots.', framing: 'tall portrait, whole body in frame' };
    const plain = comfyPromptVars('_comfy-image-flux', withSetting);
    expect(plain.setting).toBe('A cramped ramen kitchen with brass stockpots.');
    const iso = comfyPromptVars('_comfy-image-flux', { ...withSetting, background: 'greenscreen' });
    expect(iso.setting).toBe('(none)');
    expect(plain.scene).not.toBe('(none)');
    expect(iso.scene).toBe('(none)');
    expect(iso.framing).toBe(`tall portrait, whole body in frame; ${SUBJECT_ALONE}`);
    expect(comfyPromptVars('_comfy-image-krea2', { ...image, framing: undefined, background: 'greenscreen' }).framing).toBe(SUBJECT_ALONE);
    const edit = JSON.parse(readFileSync('test/prompt-examples/_comfy-edit-flux/one-image-time-of-day.json', 'utf8')) as Record<string, unknown>;
    const isoEdit = comfyPromptVars('_comfy-edit-flux', { ...edit, background: 'greenscreen' });
    expect(isoEdit.setting).toBe('(none)');
    expect(isoEdit.scene).toBe('(none)');
    expect(String(isoEdit.framing)).toContain(SUBJECT_ALONE);
    expect(JSON.stringify(iso).toLowerCase()).not.toMatch(/green|chroma|transparen/);
  });

  it('video length carries the action budget of the LTX guide', () => {
    expect(videoLength(3)).toBe('3 seconds: room for one action');
    expect(videoLength(8)).toContain('one or two connected beats');
    expect(videoLength(12)).toContain('three or four beats');
    expect(videoLength(15)).toContain('four or five connected beats');
  });

  it('musicLength states the size the checks count', () => {
    expect(musicLength(90, true)).toBe('about 90 seconds: about 15 sung lines');
    expect(musicLength(120, false)).toBe('about 120 seconds: 5 sections');
    expect(musicLength(20, true)).toBe('about 20 seconds: about 4 sung lines');
  });

  it('throws a TypeError before any request for wrong shapes', async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    const bad: unknown[] = [
      null,
      { ...image, purpose: '' },
      { ...image, purpose: 3 },
      { ...image, subjects: 'Mira' },
      { ...image, subjects: [{ label: 'Mira' }] },
      { ...image, subjects: [{ label: 'Mira', facts: 'x', age: {} }] },
      { ...image, setting: 3 },
      { ...image, avoidTerms: 'x' },
      { ...image, avoidTerms: [1] },
      { ...image, model: 'sdxl' },
      { ...image, background: 'green' },
    ];
    for (const b of bad) await expect(writeImagePrompt(b as ImagePromptInput)).rejects.toBeInstanceOf(TypeError);
    expect(stub.requests).toHaveLength(0);
  });
});

describe('writeEditPrompt', () => {
  it('maps a valid answer and lists the references in order', async () => {
    const stub = createLlmStub(reply({ prompt: goodEdit }));
    use(stub);
    const r = await writeEditPrompt(edit);
    expect(r.fields.prompt).toBe(goodEdit);
    const user = lastUser(stub);
    expect(user).toContain('- image 1: part 1; shows: source 1');
    expect(user).toContain('- image 2: part 2; shows: details not known');
    expect(bodyText(stub)).not.toContain('ZORBLAX');
  });

  it('repairs a prompt that misses a role', async () => {
    const stub = createLlmStub([reply({ prompt: `Keep the character from image 1. ${text(110)}` }), reply({ prompt: goodEdit })]);
    use(stub);
    const r = await writeEditPrompt(edit);
    expect(r.repaired).toBe(true);
    expect(JSON.stringify(stub.requests[1].body)).toContain('image 2');
  });

  it('fails when a role that was not supplied keeps appearing', async () => {
    use(createLlmStub(reply({ prompt: `${goodEdit} and the hat from image 3` })));
    await expect(writeEditPrompt(edit)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('warns about an avoid term', async () => {
    use(createLlmStub(reply({ prompt: `${goodEdit} ZORBLAX` })));
    expect((await writeEditPrompt(edit)).status).toBe('warn');
  });

  it('throws a TypeError for bad references before any request', async () => {
    const stub = createLlmStub(reply({ prompt: goodEdit }));
    use(stub);
    const r = refs(3);
    const bad: unknown[] = [
      { ...edit, references: [] },
      { ...edit, references: undefined },
      { ...edit, references: [...r, { role: 'image 4', contributes: 'x', known: null }] },
      { ...edit, references: [r[1], r[0]] },
      { ...edit, references: [{ ...r[0], role: 'image 2' }] },
      { ...edit, references: [{ ...r[0], known: undefined }] },
      { ...edit, references: [{ ...r[0], contributes: '' }] },
      { ...edit, references: [{ ...r[0], subjectLabel: 4 }] },
    ];
    for (const b of bad) await expect(writeEditPrompt(b as EditPromptInput)).rejects.toBeInstanceOf(TypeError);
    expect(stub.requests).toHaveLength(0);
  });
});

describe('writeVideoPrompt', () => {
  it('maps a valid answer and sends the length and first frame', async () => {
    const stub = createLlmStub(reply({ prompt: goodVideo }));
    use(stub);
    const r = await writeVideoPrompt(video);
    expect(r.fields.prompt).toBe(goodVideo);
    const user = lastUser(stub);
    expect(user).toContain('Length:\n5 seconds');
    expect(user).toContain('Mira behind the counter\nIn the frame: Mira');
    expect(bodyText(stub)).not.toContain('ZORBLAX');
  });

  it('describes an unknown first frame plainly', async () => {
    const stub = createLlmStub(reply({ prompt: goodVideo }));
    use(stub);
    await writeVideoPrompt({ ...video, firstFrame: { known: null, subjectLabels: [] } });
    expect(lastUser(stub)).toContain('First frame:\ndetails not known');
  });

  it('repairs a prompt that refers to the image', async () => {
    const stub = createLlmStub([reply({ prompt: `In the image, the woman smiles. ${text(110)}` }), reply({ prompt: goodVideo })]);
    use(stub);
    expect((await writeVideoPrompt(video)).repaired).toBe(true);
  });

  it('fails after a second invalid answer', async () => {
    use(createLlmStub(reply({ prompt: `Image 1 comes alive. ${text(110)}` })));
    await expect(writeVideoPrompt(video)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('warns about filler wording', async () => {
    use(createLlmStub(reply({ prompt: `${goodVideo} masterpiece` })));
    expect((await writeVideoPrompt(video)).status).toBe('warn');
  });

  it('throws a TypeError for a bad duration or first frame before any request', async () => {
    const stub = createLlmStub(reply({ prompt: goodVideo }));
    use(stub);
    const bad: unknown[] = [
      { ...video, durationSeconds: 0 },
      { ...video, durationSeconds: 16 },
      { ...video, durationSeconds: '5' },
      { ...video, durationSeconds: undefined },
      { ...video, firstFrame: undefined },
      { ...video, firstFrame: { known: undefined, subjectLabels: [] } },
      { ...video, firstFrame: { known: null } },
    ];
    for (const b of bad) await expect(writeVideoPrompt(b as VideoPromptInput)).rejects.toBeInstanceOf(TypeError);
    expect(stub.requests).toHaveLength(0);
  });
});

describe('writeMusicPrompt', () => {
  it('instrumental: maps a valid answer', async () => {
    const stub = createLlmStub(reply(goodInstrumental));
    use(stub);
    const r = await writeMusicPrompt(music);
    expect(r.fields).toEqual(goodInstrumental);
    expect(r.status).toBe('ok');
    expect(lastUser(stub)).toContain('Length:\nabout 90 seconds');
    expect(systemOf(stub)).toContain('instrumental');
    expect(bodyText(stub)).not.toContain('ZORBLAX');
  });

  it('instrumental: defaults to 120 seconds', async () => {
    const stub = createLlmStub(reply({ ...goodInstrumental, arrangement: `${goodInstrumental.arrangement}\n\n[Coda - fade]` }));
    use(stub);
    await writeMusicPrompt({ ...music, durationSeconds: undefined });
    expect(lastUser(stub)).toContain('about 120 seconds');
  });

  it('instrumental: repairs sung words in the arrangement', async () => {
    const sung = { ...goodInstrumental, arrangement: '[Intro]\nla la la, sing along\n[Outro]' };
    const stub = createLlmStub([reply(sung), reply(goodInstrumental)]);
    use(stub);
    expect((await writeMusicPrompt(music)).repaired).toBe(true);
  });

  it('instrumental: fails twice with invalid', async () => {
    use(createLlmStub(reply({ ...goodInstrumental, style: 'A calm piece' })));
    await expect(writeMusicPrompt(music)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('instrumental: a section count in the warning band is a warning', async () => {
    use(createLlmStub(reply({ ...goodInstrumental, arrangement: '[Intro]\n\n[Theme]\n\n[Build]\n\n[Peak]\n\n[Fade]\n\n[Outro]\n\n[End]\n\n[Coda]\n\n[Tag]\n\n[Reprise]' })));
    expect((await writeMusicPrompt(music)).status).toBe('warn');
  });

  it('song: maps a valid answer', async () => {
    const stub = createLlmStub(reply(goodSong));
    use(stub);
    const r = await writeMusicPrompt({ ...music, vocals: true });
    expect(r.fields).toEqual(goodSong);
    expect(r.status).toBe('ok');
    expect(systemOf(stub)).toContain('YuE2 song');
  });

  it('song: repairs lyrics without section tags', async () => {
    const stub = createLlmStub([reply({ ...goodSong, lyrics: lyricLines(15) }), reply(goodSong)]);
    use(stub);
    expect((await writeMusicPrompt({ ...music, vocals: true })).repaired).toBe(true);
  });

  it('song: fails twice when the style names no vocal character', async () => {
    use(createLlmStub(reply({ ...goodSong, style: 'English, pop, piano and drums' })));
    await expect(writeMusicPrompt({ ...music, vocals: true })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('song: too few lyric lines for the length is a warning, an avoid term too', async () => {
    use(createLlmStub(reply({ ...goodSong, lyrics: `[Verse]\n${lyricLines(8)}` })));
    expect((await writeMusicPrompt({ ...music, vocals: true, durationSeconds: 90 })).status).toBe('warn');
    use(createLlmStub(reply({ ...goodSong, lyrics: `${goodSong.lyrics}\nZORBLAX` })));
    expect((await writeMusicPrompt({ ...music, vocals: true })).status).toBe('warn');
  });

  it('throws a TypeError for wrong shapes before any request', async () => {
    const stub = createLlmStub(reply(goodInstrumental));
    use(stub);
    const bad: unknown[] = [
      { ...music, vocals: undefined },
      { ...music, vocals: 'yes' },
      { ...music, durationSeconds: 0 },
      { ...music, durationSeconds: -5 },
      { ...music, durationSeconds: '90' },
      { ...music, purpose: ' ' },
    ];
    for (const b of bad) await expect(writeMusicPrompt(b as MusicPromptInput)).rejects.toBeInstanceOf(TypeError);
    expect(stub.requests).toHaveLength(0);
  });
});

describe('COMFY_PROMPT_TASKS', () => {
  const names = ['_comfy-image-flux', '_comfy-image-krea2', '_comfy-edit-flux', '_comfy-video-ltx23', '_comfy-music-instrumental', '_comfy-music-song'];

  it('lists six distinct structured tasks that match the template files and have examples', () => {
    expect(Object.keys(COMFY_PROMPT_TASKS)).toHaveLength(6);
    expect(COMFY_PROMPT_TASK_LIST.map((t) => t.name).sort()).toEqual([...names].sort());
    expect(new Set(COMFY_PROMPT_TASK_LIST.map((t) => t.name)).size).toBe(6);
    for (const t of COMFY_PROMPT_TASK_LIST) {
      expect(t.kind).toBe('structured');
      expect(typeof t.runExample).toBe('function');
      expect(readdirSync('prompts')).toContain(`${t.name}.md`);
      const n = readdirSync(path.join('test/prompt-examples', t.name)).filter((f) => f.endsWith('.json')).length;
      expect(n, t.name).toBeGreaterThanOrEqual(3);
      expect(n, t.name).toBeLessThanOrEqual(5);
    }
  });

  it('keeps every template inside the rule-5 budget and free of out-of-task concepts', async () => {
    for (const name of names) {
      const template = readFileSync(path.join('prompts', `${name}.md`), 'utf8');
      expect(templateWords(template), name).toBeLessThanOrEqual(300);
      expect(template, name).toContain('{{> supplied/comfyui/');
      expect(template, name).not.toMatch(/green ?screen|clearframe|transparen|negative prompt|workflow/i);
    }
  });

  for (const task of COMFY_PROMPT_TASK_LIST) {
    const dir = path.join('test/prompt-examples', task.name);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      it(`${task.name}/${file} validates and renders without leftovers`, async () => {
        const example = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
        expect(Array.isArray(example.avoidTerms) && example.avoidTerms.length > 0).toBe(true);
        const vars = comfyPromptVars(task, example);
        const { system, user } = await renderPrompt(task.name, vars, 'prompts');
        expect(system + user).not.toContain('{{');
        expect(user).not.toBe('');
        for (const term of example.avoidTerms as string[]) {
          // avoidTerms are never rendered as such: the user part has no avoid list
          expect(user).not.toMatch(/avoid/i);
          expect(term.length).toBeGreaterThan(0);
        }
        if (task.name === '_comfy-edit-flux') expect(user).toContain('image 1');
        else expect(system + user).not.toMatch(/image 1/);
      });
    }
  }

  it('runExample runs the complete function (checks included)', async () => {
    const stub = createLlmStub(reply({ prompt: text(100) }));
    use(stub);
    const ex = JSON.parse(readFileSync('test/prompt-examples/_comfy-image-krea2/p2-background-no-subjects.json', 'utf8')) as Record<string, unknown>;
    const r = await COMFY_PROMPT_TASKS.imageKrea2.runExample!(ex);
    expect(r.data).toEqual({ prompt: text(100) });
    expect(systemOf(stub)).toContain('Krea 2');
    await expect(COMFY_PROMPT_TASKS.video.runExample!({ purpose: 'x' })).rejects.toBeInstanceOf(TypeError);
  });
});
