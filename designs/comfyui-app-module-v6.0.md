# Design — ComfyUI app module (comfyui skill v6.0)

**Status:** Implemented in comfyui 6.0 / development-workflow 3.27 / development-workflow-local 2.18 (2026-12-08). Decisions confirmed by the owner 2026-12-07; implementation notes, deviations and owner decisions in section 15.
**Applies to:**
- `comfyui/` (becomes v6.0);
- `development-workflow/` (becomes v3.27) and `development-workflow-local/` (becomes v2.18), for the process rules only.

The shared LLM module (`templates/local-llm/`) is **not** changed.

**Origin:** every app that used ComfyUI had problems writing ComfyUI prompts, and rebuilt the same client code with new bugs. Kimchi Romance Ramen CR-004 is the latest example: leaked non-visual facts, greenscreen/LTX/`image 2` noise in image prompts, and override lists cancelling agent guides. The module ships the proven parts once, tested, the way the shared LLM module did for model access.

---

## 1. Decisions already made (owner, 2026-12-07)

1. **Scope:** both halves.
   - **Client:** ComfyUI transport, workflow builders, capability checks and a stateless job runner.
   - **Prompt writing:** prompt-writing tasks for the app's own local LLM, model-facing guides, and deterministic prompt checks.
2. **Placement (option A):** everything lives in the **comfyui skill**. Its prompt-writing tasks import the shared LLM module (`@/lib/llm`) from development-workflow. Dependency direction: comfyui module → LLM module, never the reverse.
3. **Languages:** TypeScript **and** Python.
   - Python gets everything except LLM calls: client, builders, runner, checks, sizes, LoRA, ClearFrame.
   - Prompt-writing tasks are TypeScript only, because the shared LLM module is TypeScript only.
   - The existing Python `*.example.py` runners stay for agents that operate the skill directly.
4. **Version:** comfyui skill **6.0** (new major: an app module that projects copy and never edit).
5. **Job handling:** building blocks plus one **stateless runner**. Persistence, task tables, approvals and UI stay in each app; the app saves state through callbacks.
6. **Prompt tasks shipped:**
   - Flux image and Krea2 image;
   - Flux edit with 1–3 references;
   - LTX-2.3 image-to-video;
   - YuE2 instrumental and YuE2 songs with vocals.
7. **Author review:** the module supports it, and each app's spec decides. Prompt functions return review-ready fields; a submission check validates edited or hand-written prompts.
8. **Greenscreen + ClearFrame:** included as an optional post-process, **off by default**, switched on in app code per the app's `AGENTS.md`. Prompt tasks never mention it.
9. **LLM failure:** prompt writing shows *failed* with **Retry**, with no automatic fallback. The module accepts a prompt the user writes by hand, run through the same checks.
10. **Delivery:** both TS and Python modules are **copied unchanged** into projects and checked by the workflow audit. No npm or pip package.
11. **Migration:** a migration guide only. Each existing app moves later through its own change request (Kimchi Romance Ramen first, after its M13).
12. **Workflow skills:** both `development-workflow` and `development-workflow-local` get the ComfyUI module rules, audit and review items.

## 2. Problems the module must prevent (requirements)

Each problem becomes requirements here and 3–5 prompt-example inputs in section 8.6.

| ID | Problem seen in apps | Prevention in the module |
|---|---|---|
| P1 | **Irrelevant facts leak in:** non-visual facts, other characters, planning notes, story metadata in image prompts | Inputs are labelled facts the app selects per subject (8.2). Guides turn facts into visible things. `avoidTerms` warning check (8.4). Examples bait leaks and content review checks them. |
| P2 | **Confusing extra concepts:** greenscreen, other workflows/models, `image N` in tasks without references, prohibitions | One model-facing guide per task (skill 5.2 `model-prompt-*.md`). Templates follow `references/llm.md` rule 11. Policy (background treatment, negatives, sizes) lives in code only. A check warns on out-of-task concepts in output. |
| P3 | **Edit identity and anchors:** missing `image 1/2/3`, identities drifting or blending, invented details of reference images | Ordered reference bindings with `known` text or `null` (8.2). A hard check requires exactly the supplied roles. The guide's preservation and "don't invent" rules apply. |
| P4 | **Poor prompt form:** tag lists, filler, wrong length, video describing the still instead of motion, music with sung words | Guides, word targets with wide bands (accepted −30% to +100%, 15.2 item 2), hard checks for video input references and instrumental lyrics, and warnings for filler and Markdown. |

## 3. Principles

1. **Skill-owned, never edited in a project.**
   - The module files are copied unchanged. A needed change is a new comfyui skill version and a fresh copy.
   - Each module carries a `MANIFEST.json` (path → sha256) the workflow audit checks.
2. **Stateless.** The module never touches the app's database, routes or UI. It builds, submits, watches, recovers by known prompt ID, downloads, validates, and returns bytes plus metadata. The app persists through hooks.
3. **Workflows stay byte-identical.** The module loads the skill's JSON workflows unchanged and patches only documented inputs (section 6.2). It never rebuilds a graph. An unresolved `<...>` placeholder is fatal.
4. **Task isolation.** One builder per atomic task type (`TEXT_TO_IMAGE`, `EDIT_ONE_IMAGE`, `COMBINE_TWO_IMAGES`, `COMBINE_THREE_IMAGES`, `LTX23_IMAGE_TO_VIDEO`, `MUSIC_GENERATION`). No universal builder and no arbitrary image counts. Same contract as `task-routing.json`.
5. **Code does what code can do.**
   - Sizes, frames, seeds, LoRA bypass, negative prompts, background treatment, role checks and output selection are code.
   - Prompts contain only what the model needs (`references/llm.md` rules 1, 3 and 11).
6. **Policy belongs to the app, applied in code.** Opaque versus greenscreen, LoRA on or off, retry attempts and the fixed LTX negative are options the app passes in code. They are never prompt text.
7. **Prompt tasks obey the shared LLM rules:** `runTask`, schemas, count bands, one repair, examples, prompt check, content review, rule 11, and rendered prompts reviewed.

## 4. Layout in the skill

```
comfyui/
  SKILL.md, VERSION (6.0), CHANGES.md (new), FILE-INVENTORY.txt, task-routing.json
  *.json workflows                      (unchanged; the single source)
  model-prompt-*.md                     (model-facing guides; 5.2 + new song and krea2 guides)
  00-write-*.md, 0x-*.md, *.example.py  (agent guides and runners; runners refactored onto app-py, section 10)
  templates/
    app-ts/                             (copied into TS projects)
      README.md, MANIFEST.json
      src/lib/comfyui/                  module code (section 5)
      src/lib/comfyui/workflows/*.json  byte copies of the skill workflows
      prompts/_comfy-*.md               prompt-task templates (skill-owned)
      prompts/supplied/comfyui/model-prompt-*.md + SOURCE.md
      test/prompt-examples/_comfy-*/    3–5 examples per task
      test/comfyui-module.test.ts, test/comfyui-prompts.test.ts
    app-py/                             (copied into Python projects)
      README.md, MANIFEST.json
      comfyui_app/                      package (section 9)
      comfyui_app/workflows/*.json
      tests/test_comfyui_app.py         (stdlib unittest)
```

The `templates/app-ts/workflows` and `templates/app-py/workflows` copies are generated from the skill root by a small sync script (`scripts/sync-templates.mjs`, skill-internal), which also rewrites `MANIFEST.json`. CI-free: the implementer runs it before release and the tests assert the copies equal the root files.

## 5. TypeScript module: `src/lib/comfyui/`

Everything is exported from `@/lib/comfyui`; test helpers come from `@/lib/comfyui/testing`. Node.js 22+, server-side only (`import "server-only"`-safe; no browser imports). The only new dependency is `sharp`, and only for the optional ClearFrame post-process, loaded lazily so apps without ClearFrame don't need it.

| File | Contents |
|---|---|
| `config.ts` | `ComfyConfig { endpoint: string; fetch?: typeof fetch; requestTimeoutMs?: number (default 30 000) }`. The endpoint comes from app settings, server-side only. |
| `errors.ts` | `ComfyError` with `code`, `transient: boolean`, `retryable: boolean` and fixed, content-free messages. |
| `client.ts` | `uploadImage`, `queuePrompt`, `getHistory`, `getQueue`, `downloadOutput`, `interrupt`, `deleteQueued`, `watchProgress` |
| `sizes.ts` | Approved aspect ratios (`06-aspect-ratios.md`): `ASPECT_RATIOS`, `sizeFor(ratio)` |
| `lora.ts` | `setOptionalLora(graph, nodeId, enabled)`: rewires downstream consumers to the upstream model (`11-lora-toggle.md`) |
| `workflows/*.ts` | One builder per task (6.1) |
| `capabilities.ts` | `checkCapabilities(cfg, task, opts)` |
| `runner.ts` | `runJob` (section 7) |
| `background.ts` | `applyBackgroundTreatment(prompt, 'greenscreen')` and `removeGreenScreen` (ClearFrame engine, moved from `clearframe.example.ts`) |
| `checks.ts` | Deterministic prompt checks and `validateSubmittedPrompt` (8.4) |
| `prompt-tasks.ts` | Prompt-writing tasks and functions (8.1); imports `@/lib/llm` |
| `testing.ts` | `startComfyStubServer` (HTTP + WebSocket stub) |
| `index.ts` | Public exports, `COMFY_MODULE_VERSION = '6.0.0'`, `COMFY_PROMPT_TASKS` |

**Error codes (`ComfyError.code`):**

| Code | Meaning | transient / retryable |
|---|---|---|
| `unavailable` | Connection refused or reset, request timeout | yes / yes |
| `http` | 408, 429 or 5xx | yes / yes |
| `http` | Other 4xx | no / no |
| `rejected` | `/prompt` returned no `prompt_id` or `node_errors` | no / no |
| `execution` | History `status_str: error`. Transient only when the message matches the connection, timeout or 5xx pattern. | varies |
| `missing-job` | Known prompt ID in neither queue nor history (checked twice) | no / yes (manual) |
| `no-output` | Completed without the task's expected output | no / no |
| `invalid-output` | Downloaded bytes fail validation | no / no |
| `wait-limit` | Still unfinished after the waiting limit. The prompt ID is kept. | yes / yes |
| `capability` | Missing node class or model file | no / no |
| `config` | Bad input: ratio, duration, image count, unknown model, unresolved placeholder | no / no |

Messages never include server response bodies.

## 6. Workflow builders and capabilities

### 6.1 Builders (one per atomic task)

Each builder returns `{ graph, outputSelector, expectedKind }` and never performs I/O. Uploads happen in the runner; the builder takes the **uploaded names**.

| Builder | Input |
|---|---|
| `buildTextToImage` | `{ model: 'flux' \| 'krea2', prompt, aspectRatio, seed, useLora = true, prefix }` |
| `buildEditOneImage` | `{ prompt, aspectRatio, seed, useLora, prefix, images: [string] }` |
| `buildCombineTwoImages` | Same, `images: [string, string]` |
| `buildCombineThreeImages` | Same, `images: [string, string, string]` |
| `buildImageToVideo` | `{ prompt, negativePrompt?, durationSeconds (0 < d ≤ 15), model: LtxModel, seed, useLora, image: string }` |
| `buildMusic` | `{ style, lyrics, abcPlanning = true, planningMode = 'full', maxDurationSeconds = 120, seed }` |

For the LTX models:
- `LtxModel` is `'10Eros_v1-Q4_K_M.gguf' | 'ltx-2.3-22b-dev-Q4_K_M.gguf'`, with the first as default; other filenames are rejected.
- `negativePrompt` defaults to the skill's fixed typical list. An app may pass its own fixed text; it is never written by the LLM.

### 6.2 Node contract (authoritative: the skill runners; verified in phase 0, 2026-12-08)

| Workflow | Prompt | Seed | Size | Prefix | Images | LoRA (`use_lora`) | Other |
|---|---|---|---|---|---|---|---|
| `flux.json` (wrapped in `prompt`; raw numeric placeholders for width, height, seed) | 95 | 106 | 97 | 105 | — | 103 | — |
| `krea2.json` (wrapped in `prompt`; raw numeric placeholders for width, height, seed) | 4 | 6 | 7 | 11 | — | 3 | Negative 5 unchanged |
| `flux-image-edit.json` (plain graph; quoted placeholders) | 5 | 9 | 18 | 11 | 4 | 16 | — |
| `flux-2-image-edit.json` (plain graph; quoted placeholders) | 107 | 127 | 130 | 94 | 76, 81 | 126 | — |
| `flux-3-image-edit.json` (plain graph; quoted placeholders) | 107 | 127 | 130 | 94 | 76, 81, 136 | 126 | — |
| `LTX23_Image2video.json` (plain graph; raw numeric placeholders for width, height, frames, seed) | 121 (negative: 110) | 114 and 115 (same seed) | 111, 1280×720 | 75 | 191 | 184 only; 132 always on | Frames node 112 = round(d × 24), at least 1; model → node 187 |
| `audio_yue2_text2music.json` (plain graph; no placeholders) | 33:36 style, 33:37 lyrics | 33:34 | — | — | — | No LoRA field | 33:31 ABC; 33:24/33:25 mode (set only when ABC planning is on, as in the runner); 33:25 max_duration |

Placeholders per workflow (each must occur exactly as often as listed; any other `<...>` left in the template is fatal):
- `flux.json`, `krea2.json`: `<Enter text prompt>`, `<Enter width>`, `<enter height>`, `<enter seed>`, `< enter current date format YYYY-MM-DD>`, `<enter time in hours and minutes>`, once each.
- `flux-image-edit.json`, `flux-2-image-edit.json`, `flux-3-image-edit.json`: `<PROMPT>`, `<SEED>`, `<WIDTH>`, `<HEIGHT>`, `<DATE>`, `<TIME>`, and `<COMFYUI_INPUT_IMAGE_1>` … `<COMFYUI_INPUT_IMAGE_n>`, once each.
- `LTX23_Image2video.json`: the ten placeholders of the runner, once each, except `<enter seed>` twice (nodes 114 and 115).

**Output selection:**
- Images: SaveImage outputs of type `output`.
- Video: node 75 `images` entry with an `.mp4` name.
- Music: node 10 `audio` entry with an `.mp3` name.

### 6.3 Capability check

`checkCapabilities(cfg, task, { model? })` reads `/object_info` and returns a list of plain problems (an empty list means OK):
- missing node classes used by the workflow;
- model files missing from the loader's option lists (UNET, CLIP, VAE, LoRA, GGUF).

The node and model lists come from the workflow JSON itself, not a hand-kept list, so they can't drift. Apps call it before `runJob` and on their settings page. A `capability` failure is never retried automatically.

## 7. Stateless runner: `runJob`

```ts
runJob(cfg: ComfyConfig, job: ComfyJob, hooks?: RunHooks, opts?: RunOptions): Promise<JobResult>
```

**Inputs:**
- `ComfyJob`: `{ task, build: <builder input without uploaded names>, uploads?: { bytes: Uint8Array; name: string }[], knownPromptId?: string, clientId: string, background?: 'none' | 'greenscreen' }`.
- `RunHooks` (all optional, all awaited):
  - `onUploaded(names)`;
  - `onPromptId(id)`: **the app persists this before waiting**;
  - `onStatus('queued' | 'running')`;
  - `onProgress({ value, max })`;
  - `onAttempt(n, error?)`.
- `RunOptions`:
  - `retry: { attempts: number (default 3), backoffMs: (n) => number (default n × 1000) }`. The app sets this from its risk level; `attempts: 1` means none.
  - `waitLimitMs`: default 900 000; video at least 600 000 per skill rule.
  - `pollMs`: default 2 000.
  - `abortSignal`.

**Flow:**
1. Validate inputs. When the job has no `knownPromptId`, upload images in order, build the graph, queue it, and call `onPromptId`.
2. **Watch** with optional WebSocket progress (`clientId`, matched on `prompt_id`). The queue and history are authoritative and are polled. A WebSocket failure never fails the job.
3. **Recover:**
   - With `knownPromptId`, read history and queue first and never re-queue a known job.
   - A job missing from both, checked twice, gives `missing-job`.
4. **Collect** the task's expected output. A download failure retries the **download only** and never re-renders a completed job.
5. **Validate:**
   - image: PNG, JPEG or WebP signature with non-zero dimensions;
   - video: MP4 `ftyp`;
   - music: MP3 frame or ID3;
   - non-empty in every case.
6. **Background:** with `background: 'greenscreen'`, the prompt gets the skill's fixed greenscreen clause (`applyBackgroundTreatment`, code-owned) **before queueing**, and `removeGreenScreen` runs on the download. The result has `{ original, transparent }`.
7. **Return** `{ promptId, files: [{ bytes, filename, mime, kind }], attempts }`.

**Retries:**
- Only `transient` errors are retried, up to `attempts` with backoff, and only before a prompt ID exists or while reading history, queue or download for a known ID.
- `rejected`, `config`, `capability`, `no-output` and `invalid-output` fail at once.
- A lost `/prompt` response may duplicate a job. This is documented as acceptable under single-user risk, not prevented.

**Cancel:** `abortSignal` stops waiting. `cancelJob(cfg, promptId)` deletes a pending job or interrupts a running one, and the app decides when to call it.

## 8. Prompt writing (TypeScript only)

### 8.1 Tasks and functions

| Function | Task name | Guide included | Output schema | Targets |
|---|---|---|---|---|
| `writeImagePrompt` | `_comfy-image-flux` | `model-prompt-flux-image.md` | `{ prompt }` | ~100 words |
| `writeImagePrompt` with `model: 'krea2'` | `_comfy-image-krea2` | `model-prompt-krea2-image.md` (**new**, phase 4) | `{ prompt }` | ~100 words |
| `writeEditPrompt` | `_comfy-edit-flux` | `model-prompt-flux-edit.md` | `{ prompt }` | ~120 words |
| `writeVideoPrompt` | `_comfy-video-ltx23` | `model-prompt-ltx23-video.md` | `{ prompt }` | ~120 words (guide ceiling ~200) |
| `writeMusicPrompt` with `vocals: false` | `_comfy-music-instrumental` | `model-prompt-yue2-instrumental.md` | `{ style, arrangement }` | style ~50 words, 4–6 sections |
| `writeMusicPrompt` with `vocals: true` | `_comfy-music-song` | `model-prompt-yue2-song.md` (**new**, phase 4) | `{ style, lyrics }` | style ~50 words, lyrics sized to duration |

- Each function is `await fn(input, runOptions)`. It calls `runTask` with the task, runs the checks (8.4) as task rules, and returns `{ fields, status, issues, repaired }`, like the LLM module's shared tools. Errors are the normal `LlmError`; apps show *failed* with **Retry**.
- `COMFY_PROMPT_TASKS` lists all six tasks. The app adds the ones it uses to `TASKS` in `src/ai/tasks.ts`, so the LLM module's prompt check covers them unchanged.

### 8.2 Input contract: labelled facts, chosen by the app

Rule 3 applies: only the facts this call needs, short labels, no IDs, file paths, service addresses or project policy. All fields are plain text.

| Field | Used by | Meaning |
|---|---|---|
| `purpose` | All | One app-written line naming the job, e.g. "a full-body portrait of a visual-novel character", "a menu loop for a cooking game". This replaces any system-prompt text about the app. |
| `subjects[]` | Image, edit, video | `{ label, facts, age? }`. Only the people or things that appear. `facts` is the app's chosen description (appearance, identity, personality). `age` is passed exactly as authored. |
| `setting` | All | World, place, time and tone in a few lines |
| `scene` | Image, edit, video, music | What is happening now, e.g. accepted narration |
| `direction` | All | The user's own request, unchanged |
| `references[]` | Edit | Ordered `{ role: 'image 1' \| 'image 2' \| 'image 3', contributes, subjectLabel?, known: string \| null }`. `known` is text about what that source shows (its accepted prompt or description); `null` means an upload whose details are unknown. |
| `firstFrame` | Video | `{ known: string \| null, subjectLabels[] }` |
| `durationSeconds` | Video, music | — |
| `framing` | Image, edit | Plain words, e.g. "tall portrait, whole body in frame" |
| `avoidTerms[]` | All | Names and words that must not appear: other characters, planning terms. **Never sent to the model**; used only by the warning check. |

The README gives a mapping example per task. Example: a visual-novel portrait has one subject, and the scene and other characters are omitted.

### 8.3 Templates (skill-owned `prompts/_comfy-*.md`)

- Each template is the included guide, one or two sentences naming the job with `{{purpose}}`, then labelled inputs. Nothing else.
- They must pass rule 11: no greenscreen, ClearFrame, transparency, other models or workflows, `image N` outside edit, LTX negatives, vision disclaimers, precedence or caveat lists. The phase-4 review reads the rendered prompts.
- Template text (excluding the guide) stays within the rule-5 budget.

### 8.4 Deterministic checks (`checks.ts`; Python parity in `checks.py`)

The same functions back three things:
- the prompt tasks' rules (hard checks are `fail` and get the module's single repair; warnings are `warn`);
- `validateSubmittedPrompt(kind, fields, ctx)`, which checks edited or hand-written prompts before an app submits them;
- the Python module.

**Hard checks** (block, with a readable error per field):
- Required fields are non-empty and at most 10 000 characters, with no unresolved `<...>`.
- Edit: the prompt names exactly the supplied roles, as literal `image 1`, `image 2` and `image 3`, and no other role.
- Video: no reference to the input ("image 1", "the image", "source/reference/supplied image", "the picture").
- Instrumental: `style` contains "instrumental" and "no vocals". Every non-empty `arrangement` line is one bracketed tag, with no words outside brackets.
- Song: `lyrics` has at least one section tag and sung lines. `style` names a vocal character.

**Warnings** (shown; the result is still usable):
- Counts outside the accepted range (target −30% to +100%) but within the fail limits (−60% / +200%); counts beyond those fail. For a manual edit, counts are warnings only. *(Owner decision 15.2 item 2; was ±30/±60.)*
- Markdown, bullets, labels or several paragraphs in a diffusion prompt (never in arrangement or lyrics).
- Filler such as "masterpiece", "best quality", "8K" or "4K".
- Out-of-task concepts: `image N` in text-to-image or video, "green screen" or "transparent background" when background treatment is off.
- An `avoidTerms` hit.

**Content review only** (prompt-check samples and the user; not claimed as code guarantees): one visible subject where asked, ages kept as authored, no planning or story metadata, nothing invented about unknown references.

### 8.5 Manual prompts and review

- Apps may skip the LLM and let the user write fields by hand, or show model fields for review. Both go through `validateSubmittedPrompt` before `runJob`.
- Whether review is mandatory is the app's spec decision. The module never decides it.

### 8.6 Examples (skill-owned `test/prompt-examples/_comfy-*/`)

3–5 per task, built to reproduce the problems:
- **P1:** a subject whose facts mention another person and a planning note, plus tone text with route lengths;
- **P2:** a background request with no subjects;
- **P3:** a three-image composition with one unknown upload, and two subjects whose current outfit differs from the source;
- **P4:** a 3-second video with too much action requested, and a 90-second instrumental.

Each example lists its `avoidTerms`. Prompt check and content review run at skill verification (phase 8).

### 8.7 New guides (phase 4, written to rule 11)

- `model-prompt-krea2-image.md`: from `krea2-system-prompt-reference.md`, keeping its model mechanics but no output-format chatter. The weighted `(term)++` syntax is kept, used sparingly.
- `model-prompt-yue2-song.md`: from the guide's Page 1. Covers the style order (language, genre, vocal character, tempo, instruments, arrangement, mood, production) and singable lyric rules with section tags.

## 9. Python module: `comfyui_app/` (stdlib only, Python 3.10+)

- **Parity with TS, except LLM calls:**
  - `config.py`, `errors.py`, `client.py` (urllib; WebSocket progress optional and skipped when unavailable, with polling authoritative);
  - `sizes.py`, `lora.py`, `workflows.py` (the same six builders), `capabilities.py`;
  - `runner.py` with `run_job(cfg, job, hooks, opts)` and the same flow and retry rules;
  - `background.py` (ClearFrame engine moved from `clearframe.example.py`, still stdlib only);
  - `checks.py` (the same hard checks and warnings, with `validate_submitted_prompt`).
- Names are snake_case equivalents. The README has a parity table, and the tests share the same fixtures (JSON cases in `templates/shared-fixtures/`) so both languages assert identical check results.
- Tests are stdlib `unittest` against a stub HTTP server (`comfyui_app.testing.start_stub_server`).

## 10. Skill changes beyond the modules

- **`SKILL.md` (6.0):**
  - a new "App module" section with the decision table: an agent operating ComfyUI uses the runners; an app uses `templates/app-ts` or `templates/app-py`;
  - the 5.2 "Prompt guides for an application's own model" table extended with the two new guides.
- **`*.example.py` runners** become thin wrappers over `app-py` with the same job fields and behaviour. Their duplicated HTTP, LoRA and ClearFrame code is removed, and `comfyui_api.example.py` and `clearframe.example.py` re-export from the package. `task_guard.example.py` stays.
- **`clearframe.example.ts`** is kept as a pointer to `background.ts` for one major version, then removed.
- **Also updated:** `FILE-INVENTORY.txt`, `VERSION` (6.0), and a new `CHANGES.md` (5.2 → 6.0). Agent-facing `00-write-*` guides are unchanged except for one line pointing apps to the module.
- **Unchanged:** workflow JSON files and `task-routing.json`.

## 11. development-workflow 3.27 and development-workflow-local 2.18

Identical rule text in both.

- **New `references/comfyui.md`:**
  - when an app uses ComfyUI, the first leaf that needs it copies `templates/app-ts` (or `app-py`) unchanged;
  - all ComfyUI calls go through it, with no hand-built graphs and no direct `fetch` to ComfyUI;
  - the app persists `onPromptId` before waiting;
  - retry attempts come from the risk level in `AGENTS.md`;
  - background policy is set in code from `AGENTS.md`;
  - prompt tasks come from `COMFY_PROMPT_TASKS` and are added to `TASKS`; apps write `purpose` and select subjects per request (8.2);
  - review and manual prompts go through `validateSubmittedPrompt`;
  - a needed module change is a question for the user and a new comfyui skill version.
- **`references/llm.md`:** one line saying `_comfy-*` tasks are skill-owned like `_tool-*` (never edited, examples kept).
- **SKILL.md:** a pointer to `references/comfyui.md`, plus the compatibility pin "comfyui app module 6.x needs LLM module ≥ 2.8.0 (supplied includes and `runExample`)". Verified in phase 0 (section 15, item 1).
- **Agents:**
  - the developer copies and uses the module;
  - the reviewer flags MAJOR: edited module files, graphs built by hand, ComfyUI calls outside the module, prompt ID not persisted before waiting, policy in prompts, `_comfy-*` edits, prompts submitted without `validateSubmittedPrompt`;
  - the planner plans media leaves around the module.
- **`workflow-audit.mjs`:** verifies project copies against the module's `MANIFEST.json` (both TS and Python layouts). It needs no path to the comfyui skill, because the manifest travels with the copy.
- **CHANGES** entries in both skills.

## 12. Tests

- **TS (vitest, `startComfyStubServer`):**
  - builders: node values per table 6.2; LoRA bypass rewiring (including LTX 184 only); placeholder resolution failures; invalid ratio, duration, model and image count;
  - client: error classification;
  - runner:
    - persists the ID before waiting;
    - resumes from a known ID without re-queueing;
    - missing job checked twice;
    - download retry without re-render;
    - transient retry limits;
    - WebSocket failure falls back to polling;
    - abort;
    - greenscreen path;
  - capability parsing;
  - checks: shared fixtures for every hard check and warning;
  - prompt functions with `createLlmStub`: valid, repair and invalid paths; the result maps to fields.
- **Python (unittest):** the same cases, with the same fixtures for checks and builders.
- **Live services for tests** (owner's LAN, for prompt checks, live runs and the integration app):
  ```
  LLM_BASE_URL=http://192.168.1.25:8083/v1
  LLM_MODEL=gemma4-vain-26b
  ```
  Set these in the integration app's `.env` (or `configureLlm`). Unit tests never use them; they stay on `createLlmStub` and the ComfyUI stub server.
- **Live verification (phase 8):**
  - a throwaway integration app from the development-workflow templates;
  - one live run per task type and prompt task;
  - the `llm-prompt-check` ledger for all six `_comfy-*` tasks;
  - content review of samples against P1–P4;
  - rendered prompts read per rule 11.

  A service that is down is "not run", not a pass.

## 13. Implementation plan (separate session; one phase per review)

| Phase | Work | Done when |
|---|---|---|
| 0. Verify | Re-read runners and workflows. Confirm table 6.2 against every workflow (placeholders, node IDs, output nodes). Confirm the LLM module version that supports `{{> supplied/…}}`. Record findings in this document's section 15. | Node table verified or corrected. Minimum LLM module version stated. |
| 1. TS core | `config`, `errors`, `client`, `sizes`, `lora`, six builders, `capabilities`, `testing` stub, sync script and `MANIFEST.json` | Builder, client and capability tests pass. Workflow copies are byte-equal to the skill root. |
| 2. TS runner | `runJob`, `cancelJob`, `background.ts` (ClearFrame port) | Runner tests (section 12) pass, including resume, no re-render and greenscreen. |
| 3. Checks | `checks.ts`, `validateSubmittedPrompt`, shared fixtures | Every hard check and warning covered by fixtures. Manual-prompt path tested. |
| 4. Prompt tasks | Two new guides (8.7), six `_comfy-*` templates (rule 11), schemas, functions, `COMFY_PROMPT_TASKS`, 3–5 examples each (8.6), `SOURCE.md` for the guides | Stubbed prompt tests pass. Rendered prompts saved and reviewed (rule 11, no out-of-task concepts). Template budgets met. |
| 5. Python | `comfyui_app` parity (section 9), runners refactored onto it, stub server, unittest | Python tests pass on shared fixtures. Example runners produce the same graphs as before for the same job (golden JSON). |
| 6. Skill docs | `SKILL.md` 6.0, READMEs (copy steps, API, input mapping examples, migration guide), `FILE-INVENTORY`, `VERSION`, `CHANGES.md` | Docs match the code. Migration guide covers mapping old app code to the module and the Romance Ramen notes. |
| 7. Workflow skills | Section 11 in development-workflow 3.27 and -local 2.18, including `workflow-audit.mjs` manifest check | The audit detects an edited module file in a test project. Both skills carry identical rule text. |
| 8. Verify | Integration app, live runs, prompt-check ledgers, content review, independent review | All six tasks first-try valid or repaired with at most one failure each. P1–P4 samples pass content review. Reviewer APPROVED. |

Phases 1–4 and 5 can overlap after phase 1 is stable. Phase 7 comes after phases 4 and 5 so the rules describe the real API.

## 14. Migration guide outline (written in phase 6; doc only)

1. Copy the module. Point the settings at the existing endpoint. Run `checkCapabilities` on the settings page.
2. Replace hand-written graph patching with builders, and the app's submit, poll and download loop with `runJob`. Keep the app's own task table and map `onPromptId`, `onStatus` and `onProgress` to it.
3. Replace app prompt tasks with `write*Prompt` and add the used `COMFY_PROMPT_TASKS` to `TASKS`. Build `purpose`, `subjects`, `references` and `avoidTerms` from saved data per request.
4. Route edited and hand-written prompts through `validateSubmittedPrompt`.
5. Move background and negative policy to code options. Delete prompt text about them.
6. Kimchi Romance Ramen notes:
   - CR-004's `image-prompt`, `image-edit-prompt`, `video-prompt` and `music-prompt` map to `_comfy-image-flux`, `_comfy-edit-flux`, `_comfy-video-ltx23` and `_comfy-music-instrumental`;
   - its `MediaTask` keeps persistence;
   - Retry and Regenerate semantics stay in the app;
   - migration is its own CR after M13.

## 15. Open points for the implementation session

1. Confirm in phase 0 the minimum LLM module version for supplied includes (Kimchi Romance Ramen runs 2.7.0 with includes).
   - **Phase 0 result (2026-12-08):** supplied includes (`{{> supplied/…}}`) exist since module **2.4.0**. The comfyui prompt tasks also need `LlmTask.runExample` (module **2.8.0**), so `llm-prompt-check.ts` runs each example through the complete `write*Prompt` function (its context-dependent checks included) instead of rendering the example as raw placeholder values. **Minimum: LLM module 2.8.0.** The compatibility pin in section 11 reads "comfyui app module 6.x needs LLM module ≥ 2.8.0". Kimchi Romance Ramen (2.7.0) copies module 2.8.0 again in its migration CR.
   - **Phase 0 node check:** table 6.2 corrected: `krea2.json` is wrapped with raw numeric placeholders like `flux.json`; the LTX placeholders now have their node IDs (prompt 121, negative 110, size 111, frames 112, seed 114 + 115, model 187, image 191, prefix 75); a placeholder list per workflow was added. Output nodes confirmed: SaveImage (type `output`) for images, node 75 `SaveVideo` (`format: mp4`), node 10 `SaveAudioAdvanced` (`format: mp3`).
2. Krea2's negative node 5 is fixed (`anime`) in the workflow. Keep it unchanged unless the owner decides otherwise.
3. WebSocket in Node 22 is built in. Python has no stdlib WebSocket client, so Python progress is polling only, unless a later decision adds a dependency.
4. Song lyrics: when the user supplies exact lyrics, the app passes them as fields and skips `writeMusicPrompt`. The checks still run.

### 15.1 Implementation notes and deviations (implementation session, 2026-12-08)

Recorded per phase. None changes a section 1 decision.

**Phase 1 (TS core)**
- `MANIFEST.json` sits inside the module folder, `src/lib/comfyui/MANIFEST.json` (TS) and `comfyui_app/MANIFEST.json` (Python), not at the template root. That way it travels with the copy, can't collide with other files at a project root, and the audit finds it at a fixed path. Format: `{ module, version, note, files: { "<project-relative path>": "<sha256>" } }`. It lists every skill-owned file the project copies (module code, workflow copies, `_comfy-*` prompts, supplied guides, examples, tests, fixtures), and never `README.md`.
- Builders: `seed` is optional (a random seed from 0 to 2^31−1, as in the runners). An optional `now: Date` makes the default `filename_prefix` (`<root>/<YYYY-MM-DD>/<HHMM>`, as in the runners) deterministic. `prefix`, when given, replaces the whole `filename_prefix` (letters, digits, `_`, `-`, `/` only).
- Builders verify the class of every documented node (`expectNode`), so a changed workflow fails as `config` instead of being patched wrongly.
- LTX frames: `max(1, floor(d × 24 + 0.5))` (round half up) in both languages, so TS and Python agree. The old Python runner used banker's rounding, which only differs at exact halves (e.g. 0.0625 s).
- Prompt text containing `<...>` is a `config` error in the builders (the old LTX runner refused `<`/`>` too). This keeps "unresolved placeholder is fatal" unambiguous.
- Workflow files are read from `COMFY_WORKFLOWS_DIR`, else the module's own folder, else `src/lib/comfyui/workflows` under the working directory (bundled server builds).
- `checkCapabilities(cfg, task, { model?, useLora? })`: with `useLora: false` the optional LoRA file isn't required. Only nodes the output nodes depend on are checked, which is what ComfyUI validates. Model files are the inputs whose value ends in a model extension and whose `/object_info` input has an option list (old `[[…]]` and new `["COMBO", {options}]` formats).
- Client: `/prompt` returning HTTP 400 is `rejected` (ComfyUI's validation answer), not `http`. A 200 whose body is broken JSON is `unavailable` (transient), except on `/prompt`, where it is `rejected`.
- Test helper extras: `makePng`, `STUB_MP4` and `STUB_MP3` from `@/lib/comfyui/testing`.

**Phase 2 (TS runner)**
- `ComfyJob.build` never carries image names: `uploads` (role order) become `images`/`image` in the runner. A `build` with `images`/`image` is a `config` error, so an app can't bypass the upload order.
- Retries wrap one HTTP operation at a time (upload, queue, each history/queue poll, each download). `onAttempt(1)` fires at the start and `onAttempt(n, error)` before every retry; `JobResult.attempts` = 1 + retries used. `execution` and `wait-limit` errors are classified (transient or not) for the app's Retry/resume decision but never retried inside `runJob`, because both happen after a prompt ID exists and a retry would re-render or just wait longer.
- `waitLimitMs` below 600 000 for a video job is a `config` error (skill rule: video timeouts under 500 s are configuration errors), not silently raised.
- Missing job: two consecutive polls where the ID is in neither history nor queue. This applies to resumed and fresh jobs alike.
- Greenscreen: `JobResult.background = [{ original, transparent }]` per image; `files` keeps the originals. No detectable green screen is `invalid-output` with `problems: ['No green screen detected']`. The prompt gets the skill's clause (11-game-assets-clearframe.md, "Greenscreen prompt treatment") appended in code. `background` on video or music is `config`.
- WebSocket progress hooks are serialised and their errors ignored, because a progress hook must never fail a job. The awaited hooks (`onUploaded`, `onPromptId`, `onStatus` from polling, `onAttempt`) propagate errors: a failing `onPromptId` stops the run before waiting.
- `outputs.ts` (new file, not in table 5): `selectOutputs`, `validateOutput` and `imageInfo`, shared logic for the runner and the Python parity.
- `newClientId()` helper. ClearFrame port checked byte-identical to `clearframe.example.ts` on a test image.

**Phase 3 (checks)**
- API: `checkPromptFields(kind, fields, ctx)` and `validateSubmittedPrompt(kind, fields, ctx)`, with `kind` one of `image | edit | video | instrumental | song`. A `ctx` holds `roles`, `background`, `avoidTerms`, `targets` and `manual`. A `CheckIssue` holds `path`, `severity`, `code` and `message`: the LLM module's `ContentIssue` shape plus a stable `code` for TS/Python parity. `DEFAULT_TARGETS`: image prompt 100 words, edit 120, video 120, style 50, instrumental sections 5. Lyric lines are counted only when the caller gives a target.
- checks.ts has no `@/lib/llm` import (Python mirrors it; `validateSubmittedPrompt` works without a model).
- Messages are content-free: `avoidTerms[i] appears in prompt`, never the term or field text (the LLM module logs issues).
- A missing required field is an `empty` issue. Non-string fields, an unknown kind, a bad `ctx` (background, avoidTerms, targets, roles), and an edit without `roles` are `config` errors (programmer input).
- Warnings run on the kind's required fields only, once per code per field (avoid terms: once per term per field). Count issues are skipped for an empty field.
- 59 shared fixture cases cover every code and a clean case per kind (`templates/shared-fixtures/checks.json`).

**Phase 4 (prompt tasks)**
- New guides `model-prompt-krea2-image.md` and `model-prompt-yue2-song.md` (skill root, copied into `prompts/supplied/comfyui/` by the sync script).
- Six templates: the guide include, one job sentence ("The prompt is for {{purpose}}."), then labelled inputs (10–14 template words each). Unused optional inputs render as "(none)". `avoidTerms` and `background` never reach the model, which a test asserts on the stub requests.
- Functions return `{ fields, status, issues, repaired, usage, ms }`, a superset of design 8.1 (`usage` and `ms` come from `runTask`). Wrong input shapes are `TypeError` before any request, as in the LLM module's tools.
- Exports: `COMFY_PROMPT_TASKS` (object keyed `imageFlux`, `imageKrea2`, `edit`, `video`, `musicInstrumental`, `musicSong`), `COMFY_PROMPT_TASK_LIST` (array, for `TASKS`), and `comfyPromptVars(task, input)` for `renderPrompt` reviews.
- Targets: instrumental sections are sized to duration (≤45 s → 3, ≤90 s → 4, else 5); song lyric lines target `max(4, round(d / 6))`.
- `index.ts` exports the prompt tasks, so the TS module needs the LLM module (≥ 2.8.0) in the project. Python apps and manual-prompt-only flows have no LLM dependency in `checks`.
- 22 examples (3–4 per task) cover P1–P4. Rendered prompts and the rule 11 review are in `designs/comfyui-app-module-v6.0-review/`; all six PASS (re-read by the coordinator).

**Phase 5 (Python)**
- `comfyui_app` mirrors the TS module, except for LLM calls and WebSocket progress (none; `on_status` only, design 15 item 3). Units are seconds (`request_timeout_s`, `wait_limit_s`, `poll_s`, `backoff_s`). Cancellation uses `RunOptions.cancel_event` (a `threading.Event`), raising `ComfyCancelled`; it is checked before each request and between polls. Check context keys are snake_case (`avoid_terms`, `targets.lyric_lines`), and issue messages are identical to TS. Word boundaries use `re.ASCII` to match JavaScript's `\b`.
- ClearFrame (`background.py`) is moved unchanged from `clearframe.example.py`: stdlib PNG codec, and Pillow only when it happens to be installed (as before; never required). A non-PNG input without Pillow raises `UnsupportedImageError`, which the runner maps to `invalid-output` with a fixed problem line.
- Runners are thin wrappers over the package. Goldens captured from the old runners before the change (bundled jobs plus no-LoRA, krea2 9:16, LTX dev 2.5 s, music melody with and without planning) are identical, key order included (`comfyui/tests/test_runner_golden.py`, skill-internal).
- Runner behaviour kept: `comfyui_api.example.py` and `clearframe.example.py` re-export the old names. `download_outputs` still saves every listed file, as before. The LTX runner still honours the job's `width`/`height` by overriding node 111 after the build; the module itself is fixed at 1280×720. Errors are now `ComfyError` instead of bare urllib errors.

**Phase 7 (workflow skills)**
- `references/comfyui.md` is byte-identical in both skills, and the new audit block is identical in both `workflow-audit.mjs` (same sha256).
- The audit finds every `src/lib/comfyui/MANIFEST.json` and `comfyui_app/MANIFEST.json` (skipping node_modules, .git, venvs, `__pycache__`). It reports missing or changed files as `[comfyui-module-edited]` (judgement, like `llm-module-edited`); extra files are not reported. Verified on scratch TS and Python projects (clean → no finding; edited `runner.ts`, deleted `_comfy-edit-flux.md`, edited `checks.py` → reported) with both skills' scripts.
- Beyond section 11: development-workflow's `AGENTS.md` / `AGENTS.local-ai.md` templates gained a short optional "ComfyUI integration" block, because the rules take retry attempts and background policy from `AGENTS.md`.

**Phase 6 (skill docs)**
- SKILL.md 6.0 has an "App module" section and the extended guide table. Both READMEs are written: app-ts covers the API, an input mapping per task and the migration guide (section 14); app-py has a parity table. Also CHANGES.md, VERSION 6.0, FILE-INVENTORY (generated from `git ls-files`), one pointer line in each `00-write-*` guide, and a deprecation header on `clearframe.example.ts` (code unchanged for one major version).
- All 16 TS snippets in the app-ts README compile against the real API, and the Python snippets ran against the stub server.

### 15.2 Owner decisions during implementation

1. **Greenscreen and prompt writing (2026-12-08, phase 8 live finding).** With `background: 'greenscreen'`, a live run asked `writeImagePrompt` for a described setting (a ramen kitchen). The LLM described the kitchen in detail, which overpowered the code's greenscreen clause, so ClearFrame (correctly) refused the image. **Decision: the module adapts.** For `background: 'greenscreen'`, `writeImagePrompt` and `writeEditPrompt` leave `setting` out (rendered "(none)") and add one positive framing line, `SUBJECT_ALONE` = "the subject alone; describe no surroundings", after the app's own framing. Greenscreen is never named in the prompt (rule 11), and the code still adds the backdrop clause in `runJob`. Exported `SUBJECT_ALONE`; covered by a unit test.

2. **Wider count margins (2026-12-08, phase 8).** The owner: "don't be too strict on the AI model output, give bigger margins. 70 to 200." The comfyui checks no longer mirror the LLM module's ±30/±60 bands: a count is accepted from target −30% to +100% (100 words → 70–200; style 50 → 35–100; 15 lyric lines → 10–30), warns beyond that, and fails (one repair) only below −60% or above +200% (under 40 or over 300 words for a 100-word target). The fail limits were the implementer's choice and the owner confirmed them (2026-12-08). Applies to every count (prompt and style words, sections, lyric lines) in TS and Python; shared fixtures updated (61 cases). The shared LLM module is unchanged.
3. **Greenscreen also drops `scene` (2026-12-08, after the independent review).** A place-bound scene ("Mira arrives at the hall") still named surroundings next to the subject-alone line. **Decision: drop it.** For `background: 'greenscreen'`, `writeImagePrompt` and `writeEditPrompt` render `scene` as "(none)" too; `direction` (what the subject does and how) stays. Extends item 1; unit-tested; greenscreen renders and rule-11 note updated.

**Phase 8 (live verification): fixes from the content review** (rule 11 fix order: input structure → examples → one positive guide line)
- P1 (planning note became a prop, "packed bag", in flux image and LTX video samples): the flux and krea2 guides said "Turn character, story and mood into visible things", which invited visualising plans. They now read "Write only what can be seen in this one moment. Turn character and mood into visible things…". The LTX guide's item 3 now reads "Only the appearance details visible in this shot…".
- P4 (3-second clip with six actions; the request overrode the guide's length table): the video `Length` input now carries the budget computed in code from the guide's own table (`videoLength(3)` = "3 seconds: room for one action"). Exported, unit-tested.
- Krea2 output copied the guide's backticks around `(keyword)++`. The guide now shows the syntax as plain text.
- Example fix: `avoidTerms` "reveal" contradicted one example's own purpose ("a short reveal sting") and caught ordinary English; replaced with "chapter" / "foreshadow".
- P4 for music (songs overshot the lyric line count, which the checks count but the model never saw; 2 of 3 song examples needed a repair): the music `Length` input now carries the size the checks expect, computed in code (`musicLength(90, true)` = "about 90 seconds: about 15 sung lines"; instrumental "…: 4 sections"). Exported, unit-tested; rendered prompts re-checked against rule 11 (in-task terms, positive form).

**Phase 8 results (2026-12-08; LLM `gemma4-vain-26b` on llama.cpp, ComfyUI on the LAN)**
- Prompt check, run 1 (guides before the content fixes): selfchecks 1/1 + 1/1; image-flux 4/4 first try (2 with warnings, 1 repaired); image-krea2 4/4; edit-flux 4/4; video-ltx23 4/4; music-instrumental 3/3 (1 warning); music-song 1/3 first try, 2 after one repair, 0 failed (lyric line overshoot).
- Prompt check, run 2 (final guides, `musicLength`; before the wider bands): selfchecks 1/1 + 1/1; image-flux 4/4 first try (4 with word-count warnings, 1 avoid-term warning); image-krea2 4/4 (1 warning); edit-flux 4/4; video-ltx23 4/4; music-instrumental 3/3 (1 warning); music-song 3/3 first try (2 style-length warnings). 0 failed, 0 repairs. Under the wider bands (15.2 item 2) every observed image prompt length (108–161 words) is accepted.
- Content review (all 12 image/edit outputs dumped, plus the samples): grounded, consistent, single moment, no names or planning terms from `avoidTerms`. Residual: the P1 bait "planning note: foreshadow with a packed bag" still becomes a visible bag in both image models. The note explicitly asks for a visible prop; the defence is the app's per-subject fact selection (8.2), and this stays content-review only (8.4), not a code guarantee. No further guide prohibition (rule 11).
- Live capability checks: all 8 task/model combinations returned no problems.
- Live jobs (all through `runJob`): text-to-image flux OK (9 s), krea2 OK (18 s); edit one image OK (12 s), two images OK (15 s), three images OK (18 s; output matched the described outfits, props and harbour street); greenscreen flux with a `writeImagePrompt` prompt after decision 15.2 item 1 OK (transparent PNG, clean cutout), earlier attempt correctly `invalid-output`; music instrumental OK (mp3, 21 s), song OK (mp3, 18 s; prompt repaired once).
- **LTX image-to-video live: OK** (rerun 2026-12-08 after the owner changed the ComfyUI server settings). Capability check clean; a Flux 16:9 first frame (24 s), then `writeVideoPrompt` on the P1 8-second example (first try, no issues) and `runJob` LTX23_IMAGE_TO_VIDEO: mp4 1280×704, 24 fps, 185 frames (7.7 s) with audio, 130 s, 1 attempt. The motion matches the prompt (a sip, then leaning forward to look at the bowl) and the subject stays consistent with the first frame. The first attempt, before the server change, had ended in a server-side `torch.OutOfMemoryError` at node 172, correctly reported as a non-transient `execution` error.
- `npm audit` of the integration app: 0 vulnerabilities. Tests: TS 307/307, Python 70 + 3 skill-internal OK, `sync-templates --check` in sync.

**Fixes from the independent review (2026-12-08; verdict PASS WITH NOTES)**
- `execution` transient detection no longer treats any number from 500 to 599 as an HTTP 5xx: "Tried to allocate 512.00 MiB" in an out-of-memory message was classified transient. 5xx now counts only next to `HTTP`/`status`, or as the status phrases (TS and Python; the stub's OOM message carries such a number, so the existing non-transient tests cover it).
- Docs updated for 15.2 item 1 and the late phase 8 additions: README (background behaviour, `SUBJECT_ALONE`, `videoLength`, `musicLength`), the `background` doc comment, CHANGES (greenscreen prompts, count bands).
- Greenscreen variants of the image and edit prompts rendered and rule-11 checked (`designs/comfyui-app-module-v6.0-review/`). Owner decision 15.2 item 3 followed: `scene` is dropped too.
- TS greenscreen jobs check that `sharp` loads before uploading or queueing (`config` before any GPU work). A ClearFrame decode failure becomes `invalid-output` with the prompt ID, as in Python.
- Both reviewer agents: "an edited or missing module file" (the audit does not report extra files).
