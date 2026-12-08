# ComfyUI app module, TypeScript (comfyui skill 6.0)

The one way apps built with `development-workflow` talk to ComfyUI and let their own local model write ComfyUI prompts. It ships the proven parts once, tested: ComfyUI transport, workflow builders, a capability check, a stateless job runner, deterministic prompt checks, optional greenscreen + ClearFrame, and prompt-writing tasks that run on the shared LLM module. Projects copy it when the first leaf needs ComfyUI and never rebuild it.

Everything is exported from `@/lib/comfyui`; test helpers come from `@/lib/comfyui/testing`. Server-side only, Node.js 22+.

**Never edited in a project.** A needed change goes back to the comfyui skill (new version, fresh copy). `src/lib/comfyui/MANIFEST.json` lists the sha256 of every skill-owned file; the development-workflow audit checks the project copy against it, and `test/comfyui-module.test.ts` does too. The module is stateless: it never touches your database, routes or UI. Your app persists state through the runner's hooks.

## What gets copied (first leaf that needs ComfyUI, unchanged)

`S` is this folder, `comfyui/templates/app-ts` in the skill. Do not copy this README over the project's own `README.md`.

| From `S` | To the project | Owner |
|---|---|---|
| `src/lib/comfyui/` (code, `workflows/*.json`, `MANIFEST.json`) | `src/lib/comfyui/` | Skill. Never edited |
| `prompts/_comfy-*.md` (six templates) | `prompts/` | Skill. Never edited; keep all, used or not |
| `prompts/supplied/comfyui/` (six `model-prompt-*.md` guides, `SOURCE.md`) | `prompts/supplied/comfyui/` | Skill. Byte copies of the model-facing guides |
| `test/prompt-examples/_comfy-*/` (3–4 examples per task) | `test/prompt-examples/` | Skill. Never edited; keep all |
| `test/comfyui-module.test.ts`, `test/comfyui-checks.test.ts`, `test/comfyui-prompts.test.ts` | `test/` | Skill. Never edited |
| `test/fixtures/comfyui/` (`builders.json`, `checks.json`) | `test/fixtures/comfyui/` | Skill. Shared with the Python module |

```sh
S=<path to the skill>/comfyui/templates/app-ts
mkdir -p src/lib prompts/supplied test/prompt-examples test/fixtures
cp -r "$S/src/lib/comfyui" src/lib/
cp "$S"/prompts/_comfy-*.md prompts/
cp -r "$S/prompts/supplied/comfyui" prompts/supplied/
cp -r "$S"/test/prompt-examples/_comfy-* test/prompt-examples/
cp "$S"/test/comfyui-*.test.ts test/
cp -r "$S/test/fixtures/comfyui" test/fixtures/
```

## Prerequisites and setup

- **Node.js 22 or newer** (global `fetch` and `WebSocket`). The `@/` import alias points to `src/`.
- **The shared LLM module from the llm-module skill, version 2.8.0 or newer, already copied** (`@/lib/llm`, `prompts/`, `scripts/llm-prompt-check.ts`). The prompt tasks need supplied includes (`{{> supplied/…}}`, since 2.4.0) and `LlmTask.runExample` (2.8.0). The module's `index.ts` exports the prompt tasks, so the module as a whole needs the LLM module; an app that only uses the client and checks still has to have it installed.
- **`sharp`** (`npm i sharp`) only for greenscreen + ClearFrame. It is loaded lazily, so apps that never set `background: 'greenscreen'` don't need it. Without it that path fails with a `config` error.
- **Server-side only.** Never import the module from client components. The ComfyUI endpoint comes from the app's settings, read on the server.
- **Next.js:** route handlers that call the module set `export const runtime = 'nodejs';` (not Edge).
- **Workflow files.** The builders read the seven workflow JSON files from `COMFY_WORKFLOWS_DIR` if set, else from the module's own folder, else from `src/lib/comfyui/workflows` under the working directory. In a bundled server build make sure `src/lib/comfyui/workflows/*.json` ends up in the output (for example with `outputFileTracingIncludes` in `next.config`), or set `COMFY_WORKFLOWS_DIR` to a folder that holds them.
- The prompt tasks use the LLM module's configuration (`LLM_BASE_URL`, `LLM_MODEL`, `configureLlm`). Add the ComfyUI endpoint to `protectedStrings` there if it is secret.

### Add the tasks you use to `TASKS`

The six `_comfy-*` tasks are skill-owned like the LLM module's `_tool-*` tasks. The app adds the ones it uses to `TASKS` in `src/ai/tasks.ts`, so `scripts/llm-prompt-check.ts` covers them unchanged:

```ts
// src/ai/tasks.ts
import { COMFY_PROMPT_TASK_LIST, COMFY_PROMPT_TASKS } from '@/lib/comfyui';

// all six:
export const TASKS: LlmTask<any>[] = [selfcheckProse, selfcheckStructured, ...COMFY_PROMPT_TASK_LIST];
// or only the ones the app uses:
// export const TASKS = [selfcheckProse, selfcheckStructured, COMFY_PROMPT_TASKS.imageFlux, COMFY_PROMPT_TASKS.video];
```

`COMFY_PROMPT_TASKS` has the keys `imageFlux`, `imageKrea2`, `edit`, `video`, `musicInstrumental`, `musicSong`. Keep all six templates and their examples in the project even when a task is unused.

## API

### Config and errors

```ts
import { ComfyError, type ComfyConfig } from '@/lib/comfyui';

const cfg: ComfyConfig = {
  endpoint: settings.comfyEndpoint, // http(s)://host[:port][/path]; no credentials, query or fragment
  requestTimeoutMs: 30_000,         // per HTTP request (default 30 000). Waiting for a job uses waitLimitMs instead
  // fetch: customFetch,            // optional: tests, proxies
};
```

Every failure is a `ComfyError` with a fixed, content-free message (never a server response body, prompt or file name), a `code`, and the flags `transient` and `retryable`. It also carries `promptId` once a job exists (keep it to resume or cancel), `status` for HTTP errors and plain `problems` lines for `capability` and `config` errors. A cancel through `abortSignal` is an `AbortError`, not a `ComfyError`.

| Code | Meaning | transient | retryable |
|---|---|---|---|
| `unavailable` | Connection refused or reset, request timeout, broken response body | yes | yes |
| `http` | 408, 429 or 5xx | yes | yes |
| `http` | Any other status | no | no |
| `rejected` | `/prompt` answered 400, returned no `prompt_id`, or reported `node_errors` | no | no |
| `execution` | The job's history says `status_str: error`. Transient only when the server's message matches a connection, timeout or 5xx pattern | varies | same as transient |
| `missing-job` | A known prompt ID is in neither queue nor history (two polls in a row) | no | yes (manual) |
| `no-output` | The job completed without the task's expected output | no | no |
| `invalid-output` | Downloaded bytes are not a valid image, mp4 or mp3 (also: no greenscreen found) | no | no |
| `wait-limit` | Still unfinished after the waiting limit; the job may still be running | yes | yes |
| `capability` | A node class or model file the workflow needs is missing on the server | no | no |
| `config` | Bad input: ratio, duration, image count, unknown model, unresolved placeholder, `<…>` in prompt text | no | no |

`retryable` means the user may press Retry. Only `transient` errors are retried automatically, and only inside the runner's rules below.

### Client functions

Thin wrappers over the ComfyUI Server API. Each takes `cfg` first and an optional `{ abortSignal }` last.

| Function | Does |
|---|---|
| `uploadImage(cfg, bytes, name, { subfolder?, abortSignal? })` | `POST /upload/image`; returns the name for a LoadImage node (`subfolder/name`) |
| `queuePrompt(cfg, graph, clientId)` | `POST /prompt`; returns the prompt ID |
| `getHistory(cfg, promptId)` | `GET /history/{id}`; the entry, or `null` when unknown |
| `getQueue(cfg)` | `{ running: string[]; pending: string[] }` |
| `downloadOutput(cfg, file)` | `GET /view`; the bytes of an `OutputFile` (`{ filename, subfolder, type }`) |
| `interrupt(cfg, promptId?)` / `deleteQueued(cfg, promptIds)` | Stop a running job / drop pending jobs |
| `getObjectInfo(cfg)` | `GET /object_info` |
| `watchProgress(cfg, clientId, promptId, { onRunning, onProgress })` | Optional WebSocket progress; never throws, `.close()` when done |

Apps normally call only `runJob`, `cancelJob` and `checkCapabilities`.

### Builders (one per atomic task)

A builder returns `{ graph, outputSelector, expectedKind }` (plus `workflow`) and performs no I/O. Uploads happen in the runner; builders take the **uploaded names**. No universal builder and no arbitrary image counts: the task decides the workflow, the same contract as `task-routing.json`. Every builder verifies the class of each node it patches, so a changed workflow fails with `config` instead of being patched wrongly.

| Task (`COMFY_TASKS`) | Builder | Input |
|---|---|---|
| `TEXT_TO_IMAGE` | `buildTextToImage` | `{ model: 'flux' \| 'krea2', prompt, aspectRatio, seed?, useLora?, prefix?, now? }` |
| `EDIT_ONE_IMAGE` | `buildEditOneImage` | `{ prompt, aspectRatio, seed?, useLora?, prefix?, now?, images: [string] }` |
| `COMBINE_TWO_IMAGES` | `buildCombineTwoImages` | same, `images: [string, string]` |
| `COMBINE_THREE_IMAGES` | `buildCombineThreeImages` | same, `images: [string, string, string]` |
| `LTX23_IMAGE_TO_VIDEO` | `buildImageToVideo` | `{ prompt, negativePrompt?, durationSeconds, model?, seed?, useLora?, image, prefix?, now? }` |
| `MUSIC_GENERATION` | `buildMusic` | `{ style, lyrics, abcPlanning?, planningMode?, maxDurationSeconds?, seed? }` |

Defaults and rules:

- `aspectRatio`: one of `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `9:16`, `16:9` (`ASPECT_RATIOS`, `sizeFor`). Anything else is `config`.
- `seed`: random when omitted. `useLora`: `true` by default; `false` rewires the downstream consumers of the optional LoRA node to its upstream model (`setOptionalLora`; for LTX only node 184, node 132 stays on). Music has no LoRA option.
- `prefix`: replaces the whole `filename_prefix` (letters, digits, `_`, `-`, `/`); the default is `<root>/<YYYY-MM-DD>/<HHMM>`, with `now` fixing the date for tests.
- LTX: `model` is `LTX_MODELS[0]` (`10Eros_v1-Q4_K_M.gguf`, the default, `DEFAULT_LTX_MODEL`) or `ltx-2.3-22b-dev-Q4_K_M.gguf`; other filenames are `config`. `durationSeconds` must be greater than 0 and at most `LTX_MAX_SECONDS` (15); frames = `framesFor(d)` = round(d × 24) half up, at least 1; the size is fixed at 1280×720. `negativePrompt` defaults to `DEFAULT_LTX_NEGATIVE`; an app may pass its own **fixed** text, never model-written.
- Music: `abcPlanning` default `true`, `planningMode` `'full'` (default) or `'melody'` (applied only when planning is on), `maxDurationSeconds` default 120.
- Prompt text containing `<…>` is a `config` error (an unresolved placeholder is fatal).

### Capability check

```ts
import { checkCapabilities } from '@/lib/comfyui';

// settings page and before the first job: [] means OK, otherwise plain problem lines
const problems = await checkCapabilities(cfg, 'LTX23_IMAGE_TO_VIDEO', { model: 'ltx-2.3-22b-dev-Q4_K_M.gguf', useLora: true });
const imageProblems = await checkCapabilities(cfg, 'TEXT_TO_IMAGE', { model: 'krea2' });
```

It reads `/object_info` and lists missing node classes and model files (UNET, CLIP, VAE, LoRA, GGUF), derived from the workflow JSON itself. `model` is `'flux'` or `'krea2'` for text-to-image and the GGUF filename for LTX; `useLora: false` does not require the LoRA file. A `capability` failure is never retried automatically.

### `runJob`

```ts
import { newClientId, runJob, type ComfyJob, type JobResult } from '@/lib/comfyui';

async function generateImage(taskId: string, prompt: string): Promise<JobResult> {
  const job: ComfyJob = {
    task: 'TEXT_TO_IMAGE',
    build: { model: 'flux', prompt, aspectRatio: '2:3', useLora: true },
    clientId: newClientId(),           // or one per user/app; WebSocket progress is matched on it
    // knownPromptId: saved.promptId,  // resume: never queues again
    // background: 'greenscreen',      // image tasks only; default 'none'. Policy: set in code from AGENTS.md
  };
  return runJob(
    cfg,
    job,
    {
      onUploaded: (names) => tasks.update(taskId, { uploads: names }),
      onPromptId: (id) => tasks.update(taskId, { promptId: id }), // persist BEFORE waiting
      onStatus: (s) => tasks.update(taskId, { status: s }),       // 'queued' | 'running'
      onProgress: ({ value, max }) => tasks.update(taskId, { progress: value / max }),
      onAttempt: (n, error) => log.info('comfy attempt', { n, code: error?.code }),
    },
    { retry: { attempts: 3 }, waitLimitMs: 900_000, pollMs: 2_000, abortSignal: signal },
  );
}
```

**`ComfyJob`:** `{ task, build, uploads?, knownPromptId?, clientId, background? }`.
- `build` is the builder input **without** image names. `images` or `image` inside `build` is a `config` error, so an app can't bypass the upload order.
- `uploads: { bytes: Uint8Array; name: string }[]` are the source images in role order (`image 1`, `image 2`, `image 3`). The count must match the task exactly (0, 1, 2 or 3).
- `knownPromptId`: a prompt ID the app saved earlier. History and queue are read first and the job is never queued again; uploads are not repeated.
- `background`: `'none'` (default) or `'greenscreen'` (image tasks only; on video or music it is `config`).

**`RunHooks`** (all optional, all awaited):
- `onUploaded(names)`: the uploaded names;
- `onPromptId(id)`: **persist the ID here; the runner waits for the hook before it starts waiting**. A hook that throws stops the run, so a prompt ID is never left unsaved;
- `onStatus('queued' | 'running')`;
- `onProgress({ value, max })`: WebSocket only; a progress hook can never fail a job;
- `onAttempt(n, error?)`: `n = 1` at the start, then before each automatic retry with the error that caused it.

**`RunOptions`** (exported as `ComfyRunOptions`, because the LLM module has its own `RunOptions`):

| Option | Default | Notes |
|---|---|---|
| `retry.attempts` | 3 | The app sets it from its risk level in `AGENTS.md`. `1` means no automatic retry |
| `retry.backoffMs(n)` | `n × 1000` | |
| `waitLimitMs` | 900 000 | A video job below `MIN_VIDEO_WAIT_LIMIT_MS` (600 000) is a `config` error, never silently raised |
| `pollMs` | 2 000 | Queue and history polling is authoritative; WebSocket progress is optional |
| `abortSignal` | | Stops waiting; does not touch the job on the server (see `cancelJob`) |

**`JobResult`:** `{ promptId, files: { bytes, filename, mime, kind }[], attempts, background? }`. `attempts` = 1 + automatic retries used in this run. With `background: 'greenscreen'`, `background` holds `{ original, transparent }` per image (`transparent` is `<stem>-transparent.png`) and `files` keeps the originals. No detectable green screen is `invalid-output` with `problems: ['No green screen detected']`.

**Flow:** validate, upload in order, build, queue, `onPromptId`; watch (history and queue polls, optional WebSocket progress); collect the task's expected output; validate it (image: PNG, JPEG or WebP signature with non-zero size; video: MP4 `ftyp`; music: MP3 frame or ID3); optional ClearFrame.

**Retry rules:**
- Only `transient` errors are retried, up to `attempts`, with backoff, one HTTP operation at a time: upload and queue before a prompt ID exists; history, queue and download reads after.
- A download failure retries **the download only**; a completed job is never re-rendered.
- `rejected`, `config`, `capability`, `no-output` and `invalid-output` fail at once.
- `execution` and `wait-limit` are classified (transient or not) for your Retry or resume decision but are never retried inside `runJob`: a retry would re-render, or just wait longer. Resume a `wait-limit` job with `knownPromptId`.
- A lost `/prompt` response may leave a duplicate job on the server. That is accepted under the single-user risk level, not prevented.

### `cancelJob`

```ts
import { cancelJob } from '@/lib/comfyui';

const outcome = await cancelJob(cfg, task.promptId); // 'deleted' (was pending) | 'interrupted' (was running) | 'not-found'
```

The app decides when to call it (a Cancel button, shutdown). `abortSignal` alone only stops *waiting*.

### Background policy (in code)

Greenscreen is **off by default** and is policy: the app switches it on in code according to `AGENTS.md`, never in prompt text. Prompt tasks never mention it.

```ts
import { newClientId, runJob, writeImagePrompt } from '@/lib/comfyui';

const BACKGROUND = 'greenscreen' as const; // from the app's AGENTS.md policy for game assets

// 1. the prompt is written for the subject alone (no setting, no scene, framing line SUBJECT_ALONE); greenscreen is never named to the model
const written = await writeImagePrompt({ purpose: 'a sprite of a ramen bowl', background: BACKGROUND });
// 2. the runner appends the skill's fixed clause BEFORE queueing and runs ClearFrame on the download
const result = await runJob(cfg, { task: 'TEXT_TO_IMAGE', build: { model: 'flux', prompt: written.fields.prompt, aspectRatio: '1:1' }, clientId: newClientId(), background: BACKGROUND });
const transparentPng = result.background?.[0].transparent.bytes;
```

`applyBackgroundTreatment(prompt, mode)`, `removeGreenScreen(bytes)` and `GREENSCREEN_CLAUSE` are exported for direct use; `removeGreenScreen` is the ClearFrame engine that used to live in `clearframe.example.ts` (same output).

### Checks and `validateSubmittedPrompt`

`checks.ts` has no LLM dependency. The same functions back the prompt tasks' rules, `validateSubmittedPrompt`, and the Python module (both are tested against the same fixtures, `test/fixtures/comfyui/checks.json`).

```ts
import { checkPromptFields, validateSubmittedPrompt, type CheckContext, type PromptKind } from '@/lib/comfyui';

const ctx: CheckContext = { roles: ['image 1', 'image 2'], avoidTerms: ['Dae'], background: 'none' };
const verdict = validateSubmittedPrompt('edit', { prompt: userText }, ctx);
if (!verdict.ok) return Response.json({ errors: verdict.errors }, { status: 422 }); // nothing submitted
showWarnings(verdict.warnings);                                                    // usable, but shown
```

- `kind`: `'image' | 'edit' | 'video' | 'instrumental' | 'song'`. Fields: `{ prompt }` for image, edit and video; `{ style, arrangement }` for instrumental; `{ style, lyrics }` for songs.
- `CheckContext`: `roles` (edit; required: the supplied roles, in order), `background`, `avoidTerms`, `targets` (`prompt`, `style`, `sections`, `lyricLines`; defaults in `DEFAULT_TARGETS`) and `manual`. `validateSubmittedPrompt` defaults `manual` to `true`: count deviations are warnings only. `checkPromptFields(kind, fields, ctx)` returns the raw issue list.
- A `CheckIssue` is `{ path, severity: 'fail' | 'warn', code, message }`. Messages are content-free (field path, counts, role names; never field text or avoid terms) because the LLM module logs issues.

**Hard checks** (`fail`; block, with a readable error per field):

| Kind | Check |
|---|---|
| All | Required fields non-empty, at most 10 000 characters, no unresolved `<…>` |
| `edit` | The prompt names exactly the supplied roles as literal `image 1`, `image 2`, `image 3`, and no other role |
| `video` | No reference to the input ("image 1", "the image", "source image", "reference image", "supplied image", "the picture") |
| `instrumental` | `style` contains "instrumental" and "no vocals"; every non-empty `arrangement` line is one bracketed tag, no words outside brackets |
| `song` | `lyrics` has at least one section tag and sung lines; `style` names a vocal character |

**Warnings** (`warn`; the result is still usable): word or item counts between the accepted range (target −30% to +100%, e.g. 70–200 words for a 100-word target) and the fail limits (below −60% or above +200%); for a manual prompt counts are warnings only; Markdown, bullets, labels or several paragraphs in a diffusion prompt; filler such as "masterpiece" or "8K"; out-of-task wording (`image N` in text-to-image, greenscreen or "transparent background" wording while `background` is `'none'`); an `avoidTerms` hit.

**Content review only** (done by prompt-check samples and the user; not claimed as code guarantees): one visible subject where asked, ages kept as authored, no planning or story metadata, nothing invented about unknown references.

### Prompt-writing functions

```ts
import { writeImagePrompt, writeEditPrompt, writeVideoPrompt, writeMusicPrompt } from '@/lib/comfyui';
```

| Function | Task name | Guide included | Fields returned | Targets |
|---|---|---|---|---|
| `writeImagePrompt(input)` | `_comfy-image-flux` | `model-prompt-flux-image.md` | `{ prompt }` | about 100 words |
| `writeImagePrompt({ ...input, model: 'krea2' })` | `_comfy-image-krea2` | `model-prompt-krea2-image.md` | `{ prompt }` | about 100 words |
| `writeEditPrompt(input)` | `_comfy-edit-flux` | `model-prompt-flux-edit.md` | `{ prompt }` | about 120 words |
| `writeVideoPrompt(input)` | `_comfy-video-ltx23` | `model-prompt-ltx23-video.md` | `{ prompt }` | about 120 words (guide ceiling about 200) |
| `writeMusicPrompt({ ...input, vocals: false })` | `_comfy-music-instrumental` | `model-prompt-yue2-instrumental.md` | `{ style, arrangement }` | style about 50 words; 3 / 4 / 5 sections for at most 45 s / 90 s / longer |
| `writeMusicPrompt({ ...input, vocals: true })` | `_comfy-music-song` | `model-prompt-yue2-song.md` | `{ style, lyrics }` | style about 50 words; lyric lines `max(4, round(seconds / 6))` |

Each is `await fn(input, runOptions?)` where `runOptions` are the LLM module's `RunOptions` (for example `{ abortSignal }`). It runs the task with the checks above as rules and returns:

```text
{ fields, status: 'ok' | 'warn', issues, repaired, usage, ms }
```

- A hard-check failure gets the LLM module's single repair; still invalid throws `LlmError('invalid')`. Warnings give `status: 'warn'` and a usable result.
- `fields` are review-ready: show them to the author or submit them.
- Wrong input shapes from app code (missing `purpose`, bad roles, duration out of range) throw a `TypeError` before any model call.
- `avoidTerms` only feeds the warning checks and never reaches the model; a test asserts this.
- `background` is never named to the model. With `'greenscreen'`, image and edit prompts get `setting` and `scene` "(none)" and the framing line `SUBJECT_ALONE` ("the subject alone; describe no surroundings") after the app's own framing, because the runner adds the backdrop clause and a described environment would override it (design 15.2 items 1 and 3). `direction` still reaches the model, so for greenscreen jobs write it about the subject only ("smiles nervously", not "stands in the doorway"). The checks then also accept greenscreen wording.
- The `Length` inputs are computed in code and exported for reviews: `videoLength(seconds)` gives the clip length with its action budget from the LTX guide ("3 seconds: room for one action"); `musicLength(seconds, vocals)` gives the length with the size the checks count ("about 90 seconds: about 15 sung lines" or "…: 4 sections").

## Input contract: labelled facts chosen by the app

The llm-module skill's `references/llm.md` rule 3 applies: send only the facts this call needs, with short labels. No IDs, file paths, service addresses or project policy. All fields are plain text. The app writes `purpose` and selects the facts **per request** from its saved data.

| Field | Used by | Meaning |
|---|---|---|
| `purpose` | All (required) | One app-written line naming the job: "a full-body portrait of a visual-novel character", "a menu loop for a cooking game". It replaces any system-prompt text about the app |
| `subjects[]` | Image, edit, video | `{ label, facts, age? }`: only the people or things that **appear**. `facts` is the app's chosen description (appearance, identity, personality). `age` is passed exactly as authored |
| `setting` | All | World, place, time and tone in a few lines |
| `scene` | All | What is happening now (e.g. accepted narration) |
| `direction` | All | The user's own request, unchanged |
| `references[]` | Edit (1–3) | Ordered `{ role: 'image 1' \| 'image 2' \| 'image 3', contributes, subjectLabel?, known: string \| null }`. `known` describes what that source shows (its accepted prompt or description); `null` means an upload whose details are unknown |
| `firstFrame` | Video | `{ known: string \| null, subjectLabels: string[] }` |
| `durationSeconds` | Video (required, 0 < d ≤ 15), music (default 120) | |
| `framing` | Image, edit | Plain words, e.g. "tall portrait, whole body in frame" |
| `avoidTerms[]` | All | Names and words that must **not** appear: other characters, planning terms. Never sent to the model; only the warning check uses it |
| `background` | Image, edit | `'none'` (default) or `'greenscreen'`. Never named to the model; `'greenscreen'` drops `setting` and `scene` and adds the `SUBJECT_ALONE` framing line |
| `model` | Image | `'flux'` (default) or `'krea2'` |
| `vocals` | Music | `true`: song with sung lyrics; `false`: instrumental |

Unused optional inputs render as "(none)". The templates are fixed: the guide, one job sentence ("The prompt is for {{purpose}}."), then the labelled inputs. Policy (background, negatives, sizes) never goes in.

## Input mapping examples (one per task)

The point of each example: decide what the model **needs to see** and leave the rest in your database. `story`, `character`, `db`, `mediaTask` and friends stand for your own saved data.

### Image (Flux or Krea2): a visual-novel portrait

One subject. The scene and the other characters are omitted; their names go into `avoidTerms` so the warning check can flag a leak. Facts that are not visible (secrets, plot, story counts) stay in the database.

```ts
import { writeImagePrompt } from '@/lib/comfyui';

const mira = story.character('Mira');
const result = await writeImagePrompt({
  purpose: 'a full-body portrait of a visual-novel character',
  subjects: [{ label: mira.name, age: mira.age, facts: mira.visualFacts }], // appearance only, as authored
  setting: story.settingLine,                  // "A small late-night ramen bar in a rainy harbour town, warm lanterns"
  direction: request.userText,                 // "Show her at the counter, calm but a little sad."
  framing: 'tall portrait, whole body in frame',
  avoidTerms: story.characters.filter((c) => c.name !== mira.name).map((c) => c.name), // other names
  // scene omitted on purpose: this portrait is not tied to a scene
  // model: 'krea2',                           // Krea2 instead of Flux when the user chose it
});
// result.fields.prompt, result.status, result.issues
```

A background with no subjects is the same call with `subjects: []` and the place in `setting` and `direction`.

### Edit with references (1–3 images), including an unknown upload

References keep their order and bind `image 1`, `image 2`, `image 3` to roles. `known` is text about what that source shows; `null` marks an upload the app knows nothing about, so the model won't invent details. `subjects` carry what the result should look like **now** (for example today's outfit), which may differ from the sources.

```ts
import { writeEditPrompt } from '@/lib/comfyui';

const result = await writeEditPrompt({
  purpose: 'a group scene for a visual novel',
  references: [
    { role: 'image 1', contributes: "Mira's face, hair and build", subjectLabel: 'Mira', known: mira.acceptedPrompt },
    { role: 'image 2', contributes: "Joon's face, hair and glasses", subjectLabel: 'Joon', known: joon.acceptedPrompt },
    { role: 'image 3', contributes: 'the place the scene happens in', known: null }, // user upload, details unknown
  ],
  subjects: [
    { label: 'Mira', age: '27', facts: 'Now wears a grey raincoat and a red scarf, no apron' },
    { label: 'Joon', age: '19', facts: 'Now wears a yellow rain poncho over his jacket' },
  ],
  direction: 'Put both of them side by side in the place from the third picture, walking towards the camera.',
  framing: 'wide landscape, both in full view',
  avoidTerms: ['Dae', 'chapter'],
});
// then: runJob({ task: 'COMBINE_THREE_IMAGES', build: { prompt: result.fields.prompt, aspectRatio: '3:2' }, uploads: [img1, img2, img3], clientId })
```

The hard check requires the prompt to name exactly the supplied roles. Use `references: [one]` with `EDIT_ONE_IMAGE`, two for `COMBINE_TWO_IMAGES`.

### Video (LTX-2.3): the first frame is the input image

`firstFrame.known` describes the still the video starts from; `null` when it is unknown. `subjectLabels` names who is in the frame. The model describes motion, not the still.

```ts
import { writeVideoPrompt } from '@/lib/comfyui';

const result = await writeVideoPrompt({
  purpose: 'a short clip for a visual novel',
  firstFrame: { known: acceptedImage.prompt, subjectLabels: ['Mira'] }, // or known: null for an uploaded frame
  subjects: [{ label: 'Mira', facts: 'navy work apron, sharp black bob' }],
  scene: 'Mira wipes the counter after the last customer leaves.',
  direction: 'A quiet moment; she looks up at the door.',
  durationSeconds: 5,                       // 0 < d <= 15; the app uses the same value for the job
  avoidTerms: ['Joon'],
});
// then: runJob({ task: 'LTX23_IMAGE_TO_VIDEO', build: { prompt: result.fields.prompt, durationSeconds: 5, model: settings.ltxModel }, uploads: [frame], clientId },
//               hooks, { waitLimitMs: 600_000 })
```

The video check rejects prompts that refer to the input ("image 1", "the image"). The fixed LTX negative prompt is added by the builder, not by the model.

### Music, instrumental

Only the `purpose`, a few lines of mood, and a duration. The result is `{ style, arrangement }`: style words, and one bracketed section tag per line.

```ts
import { writeMusicPrompt } from '@/lib/comfyui';

const result = await writeMusicPrompt({
  purpose: 'a menu loop for a cooking game',
  setting: 'A cosy night market',
  direction: 'Warm and unhurried, easy to loop.',
  durationSeconds: 120,
  vocals: false,
});
// then: buildMusic input for the job
//   { style: result.fields.style, lyrics: result.fields.arrangement, maxDurationSeconds: 120 }
```

The arrangement goes into the workflow's `lyrics` field (section tags only).

### Music, a song with vocals

```ts
import { writeMusicPrompt } from '@/lib/comfyui';

const result = await writeMusicPrompt({
  purpose: 'a lullaby sung by the main character',
  setting: 'A rainy harbour town at night',
  scene: 'Mira hums while closing the shop.',
  direction: 'Gentle, intimate, in English.',
  durationSeconds: 60,
  vocals: true,
});
// { style, lyrics }: style names a vocal character; lyrics have section tags and sung lines
```

### Song with exact lyrics supplied by the user

When the user supplies the exact lyrics, the app passes them as fields and **skips `writeMusicPrompt`**. The checks still run, before submission:

```ts
import { newClientId, runJob, validateSubmittedPrompt } from '@/lib/comfyui';

const fields = { style: request.style, lyrics: request.exactLyrics }; // both written by the user, unchanged
const verdict = validateSubmittedPrompt('song', fields, { avoidTerms: [] });
if (!verdict.ok) return Response.json({ errors: verdict.errors }, { status: 422 });
await runJob(cfg, { task: 'MUSIC_GENERATION', build: { style: fields.style, lyrics: fields.lyrics, maxDurationSeconds: 120 }, clientId: newClientId() });
```

## Author review and manual prompts

- **Whether review is mandatory is the app's spec decision.** The module never decides it.
- With review, show the returned `fields` (and `issues` when `status` is `'warn'`) and let the author edit them.
- Without the LLM, the user may write the fields by hand (the "manual prompt" path that LLM failure also falls back to when the user chooses it).
- **Every edited or hand-written prompt goes through `validateSubmittedPrompt` before `runJob`.** Show `errors` as blockers, `warnings` as notes. Count deviations are warnings only for manual prompts.

## Failure handling

- **Prompt writing:** an `LlmError` (`invalid`, `truncated`, `empty`, `timeout`, `unavailable`, …) means the step is shown as **failed with Retry**. There is no automatic fallback to a generic prompt. The user may instead write the fields by hand and submit them through `validateSubmittedPrompt`.
- **ComfyUI:** map `ComfyError.code` to the UI:
  - `unavailable`, `http` (transient), `wait-limit`: show a transient problem; Retry (or **Resume** with the saved `promptId` for `wait-limit`).
  - `execution`: show failed; Retry only re-queues a new job (the old one failed on the server).
  - `missing-job`: the server lost the job; offer a new run.
  - `rejected`, `no-output`, `invalid-output`, `capability`, `config`: fixed problems; show the plain `problems` lines for `capability`/`config` and send the user to settings or the request.
- Messages are fixed and content-free, so they are safe to log and show. Keep `promptId` (from the hook, or `error.promptId`) in the task record.
- **Retry and Regenerate semantics stay in the app.** Retry re-runs the same step with the same inputs; Regenerate asks for a new seed or prompt. The module only provides the building blocks.

## Tests

From the project root (the copied tests read `src/lib/comfyui/MANIFEST.json`, `src/lib/comfyui/workflows/` and `test/fixtures/comfyui/` relative to it):

```sh
npx vitest run test/comfyui-module.test.ts test/comfyui-checks.test.ts test/comfyui-prompts.test.ts
```

- `comfyui-module.test.ts`: the copy against `MANIFEST.json`, builders on the shared fixtures, client error classification, capabilities and the runner against the stub server (persisting the prompt ID before waiting, resume without re-queueing, missing job, download retry without re-render, retry limits, WebSocket fallback, abort, greenscreen).
- `comfyui-checks.test.ts`: every hard check and warning on the shared fixtures, and the manual-prompt path.
- `comfyui-prompts.test.ts`: the six prompt functions with `createLlmStub` (valid, repair and invalid paths).
- **Your own tests** use the stub server, never a live ComfyUI:

```ts
import { expect } from 'vitest';
import { runJob } from '@/lib/comfyui';
import { startComfyStubServer } from '@/lib/comfyui/testing';

const stub = await startComfyStubServer({ objectInfo: {} });
const result = await runJob({ endpoint: stub.url }, job, hooks, { pollMs: 5 });
expect(stub.count('prompt')).toBe(1);
await stub.close();
```

  `startComfyStubServer({ onPrompt?, files?, objectInfo?, ws? })` serves HTTP and WebSocket; `onPrompt` can reject a graph or plan a run (`polls`, `outcome: 'success' | 'error' | 'error-transient' | 'vanish'`); `stub.failNext(route, count, failure)` injects HTTP errors, resets or broken JSON. Also exported from `testing`: `makePng`, `STUB_MP4`, `STUB_MP3`. For prompt functions, stub the model with `createLlmStub` and `configureLlm(() => ({ ...stubConfig, fetch: stub.fetch }))` from `@/lib/llm/testing`.

### Prompt check (live model) and rendered-prompt review

The six tasks are in `TASKS`, so the LLM module's prompt check covers them. Each example in `test/prompt-examples/_comfy-*/` is run through the complete `write*Prompt` function (checks included):

```sh
npx tsx scripts/llm-prompt-check.ts _comfy-image-flux _comfy-edit-flux --out .tmp/<leaf>
```

It writes the ledger and `samples/<task>.md` for the content review (the llm-module skill's `references/llm.md` rule 10). A model server that is down is "not run", not a pass.

Rule 11 asks you to read the prompt as the model gets it. Render it with the same placeholder values the function sends:

```ts
import { renderPrompt } from '@/lib/llm';
import { comfyPromptVars } from '@/lib/comfyui';

const input = JSON.parse(await readFile('test/prompt-examples/_comfy-image-flux/p1-portrait-leak.json', 'utf8'));
const { system, user } = await renderPrompt('_comfy-image-flux', comfyPromptVars('_comfy-image-flux', input), 'prompts');
await writeFile('.tmp/<leaf>/prompts/_comfy-image-flux.md', `${system}\n\n<!-- user -->\n${user}`);
```

The skill-owned `_comfy-*` templates passed this review; do the same read for **your own `purpose` and fixed inputs**, because they are what you control.

## Migrating an existing app

Each existing app moves later, through its own change request. Steps:

1. **Copy the module** (above). Point the settings at the existing ComfyUI endpoint. Run `checkCapabilities` on the settings page for every task the app uses.
2. **Replace hand-written graph patching with builders, and the submit, poll and download loop with `runJob`.** Keep the app's own task table and map the hooks to it: `onPromptId` → the stored prompt ID (saved before waiting), `onStatus` → queued/running, `onProgress` → progress. Resume stored jobs with `knownPromptId`; use `cancelJob` for Cancel. Delete the old client, size tables, LoRA bypass code and ClearFrame copy.
3. **Replace the app's own prompt tasks with `write*Prompt`.** Add the used tasks of `COMFY_PROMPT_TASKS` to `TASKS` and drop the old templates and their supplied-guide copies. Build `purpose`, `subjects`, `references` and `avoidTerms` from saved data per request (the input contract above).
4. **Route edited and hand-written prompts through `validateSubmittedPrompt`** before they reach `runJob`.
5. **Move background and negative policy to code options.** `background: 'greenscreen'` on the job, the app's fixed `negativePrompt`, `useLora`, retry attempts. Delete prompt text about them.

Mapping old code to the module:

| Old app code | Module |
|---|---|
| Hand-built graphs, node-id patching | `build*` builders (via `runJob`'s `build`) |
| `fetch` to `/upload/image`, `/prompt`, `/history`, `/view` | `runJob` (or the client functions) |
| Aspect-ratio table | `sizeFor`, `ASPECT_RATIOS` |
| LoRA bypass helper | `useLora` option / `setOptionalLora` |
| `clearframe.ts` (a copy of `clearframe.example.ts`) | `background: 'greenscreen'` or `removeGreenScreen` |
| Own prompt tasks and templates for image, edit, video, music | `writeImagePrompt`, `writeEditPrompt`, `writeVideoPrompt`, `writeMusicPrompt` |
| Own checks on prompt text | `validateSubmittedPrompt` |

### Kimchi Romance Ramen

- CR-004's `image-prompt`, `image-edit-prompt`, `video-prompt` and `music-prompt` map to `_comfy-image-flux`, `_comfy-edit-flux`, `_comfy-video-ltx23` and `_comfy-music-instrumental`. (Use `_comfy-image-krea2` when the user picks Krea2, and `_comfy-music-song` if the spec adds songs with vocals.)
- Its `MediaTask` keeps persistence: the module only fills it through the hooks.
- Retry and Regenerate semantics stay in the app.
- It runs **LLM module 2.7.0**, so it must **copy the LLM module (2.8.0 or newer, from the llm-module skill) again** first (the prompt tasks need `runExample`, new in 2.8.0).
- Migration is its own change request, after M13.
