# Write LTX-2.3 Image-to-Video Prompts

Applications: use `templates/app-ts` (`write…Prompt`) or `templates/app-py` instead of these steps; see SKILL.md → App module.

This file applies only to `LTX23_IMAGE_TO_VIDEO` using `LTX23_Image2video.json`.

## LTX-2.3 model selection

The bundled LTX-2.3 image-to-video workflow supports **two selectable GGUF models**. Model selection is a runtime application setting; it does **not** require a second workflow.

Supported values are exactly:

- `10Eros_v1-Q4_K_M.gguf` — custom LTX-2.3 variant and the default/example selection.
- `ltx-2.3-22b-dev-Q4_K_M.gguf` — LTX-2.3 22B Dev Q4_K_M GGUF.

Both models use the exact same `LTX23_Image2video.json` workflow. The selected filename is supplied through the LTX job `model` field and materialized into node `187` (`UnetLoaderGGUF`) at runtime. **Do not create, copy, or maintain a separate workflow per model.**

When building an application around this skill:

- expose a dropdown, radio group, or equivalent selector containing these two choices;
- submit the exact GGUF filename as `job["model"]`;
- default to `10Eros_v1-Q4_K_M.gguf` when the application needs a predefined default;
- reject arbitrary model filenames unless this skill is intentionally extended and the new model is validated;
- keep model choice separate from `use_lora`; changing the base GGUF does not itself enable or disable the optional LoRA.

Example job field:

```python
"model": "ltx-2.3-22b-dev-Q4_K_M.gguf",
```

These two choices use the same LTX-2.3 prompting guidance in this file. Do not rewrite or specialize the diffusion prompt merely because the user switches between the two supported GGUF files.

The input image already establishes the starting composition, subject appearance, environment, and visual style. The prompt should therefore focus primarily on **what happens next**: the main action, physical motion, camera behavior, meaningful scene changes, performance, and synchronized audio.

## Core prompt rule

Write the final LTX-2.3 prompt as **one flowing paragraph in present tense**. Make it detailed enough to direct the full clip, but keep it focused and normally **under about 200 words**.

For strongest adherence:

- lead with the **main action** immediately;
- describe motion **literally and chronologically**;
- use concrete physical observations instead of abstract emotions or poetic language;
- keep one coherent visual idea and avoid competing instructions;
- explicitly state camera behavior rather than leaving it unspecified;
- describe audio when it matters;
- use natural filmmaking language rather than exact mechanical measurements.

Think like a cinematographer describing the shot that should appear on screen, not like a novelist explaining what the scene means.

## Recommended prompt hierarchy

Build the prompt in this priority order. Earlier information has the strongest job of anchoring the generation, so do not bury the core action beneath style or background description.

1. **Main action** — one clear sentence stating what the subject primarily does.
2. **Motion and performance details** — describe the movement as a physical sequence: posture changes, gestures, gaze, steps, hand movement, object interaction, hair/cloth motion, environmental motion, and pauses.
3. **Required continuity or changing details** — state only the appearance/environment information needed to keep important subjects stable or to control an intended change.
4. **Camera behavior** — shot scale and whether the camera is static, pans, tracks, dollies, tilts, or performs another clear movement.
5. **Lighting and atmosphere** — describe these when they change during the shot or are important to the intended result.
6. **Audio and dialogue** — speech, voice quality, ambience, sound effects, and music when wanted.
7. **Ending beat** — for longer clips, describe how the action settles or what the final visible moment becomes.

This hierarchy does not mean the final diffusion prompt should contain headings or a numbered list. Convert it into one natural chronological paragraph.

## Image-to-video rule: describe motion, not the input image

Do **not** refer to the input with phrases such as **`image 1`**, **`the source image`**, **`the reference image`**, or **`the supplied image`** inside the generated LTX-2.3 prompt.

The image is already supplied to the workflow as the first-frame visual condition. Start naturally from what is visible and describe the transition from stillness into motion.

Good:

`The woman turns toward the camera, takes two slow steps forward, and gives a small smile while a light breeze moves her hair.`

Avoid:

`The woman from image 1 turns toward the camera, takes two slow steps forward, and smiles.`

Also avoid spending most of the prompt redescribing static details already visible. Mention appearance, clothing, environment, or objects only when they are important for continuity, identification, interaction, or an intended transformation.

## Action density and duration

LTX-2.3 follows prompts more reliably when the number of meaningful actions matches the clip duration. A useful rule is roughly **one main action or connected beat per 2–3 seconds**, while keeping all beats part of the same coherent shot.

For this 24 fps workflow:

- **1–4 s:** one clear action, usually with one camera behavior.
- **5–8 s:** one main action with 1–2 connected motion or performance beats.
- **9–12 s:** one coherent action sequence with about 3–4 chronological beats.
- **13–15 s:** a compact mini-scene with a clear beginning, progression, and ending; usually about 4–5 connected beats at most.

Do not interpret this as permission to pack unrelated events into a prompt. `walks in, sits down, opens a laptop, types, answers a phone, stands up, and leaves` is too much competing action for a single coherent shot even if the duration is long enough on paper.

When a requested 15-second scene contains too many independent actions, simplify them into the most important connected beats or split the concept into multiple generations.

## Write motion literally and chronologically

Describe what the camera can physically observe, in the order it happens.

Prefer:

`He shifts his weight forward, grips the edge of the desk, raises his head, then turns his eyes toward the doorway.`

Avoid:

`He becomes increasingly anxious and realizes something is wrong.`

The second version describes an internal state. If emotion matters, translate it into visible acting: facial tension, gaze, breathing, posture, hand movement, hesitation, or vocal delivery.

Chronology matters. Do not describe the final state first and then explain how the subject reaches it.

## Character performance and emotion

Direct acting with **physical cues**, not only emotion labels.

Instead of:

`She looks nervous.`

Prefer:

`Her shoulders tighten, her eyes flick toward the door, and she presses her lips together before speaking.`

For subtle performance, specify observable beats such as:

- gaze direction and eye movement;
- pauses before or after speech;
- changes in posture;
- breathing or swallowing;
- small facial reactions;
- hand and finger movement;
- head turns and body orientation;
- how a voice changes between phrases.

Do not overload a short clip with many simultaneous micro-actions. Use only the cues that matter most.

## Dialogue and spoken performance

Put spoken dialogue in quotation marks and state who speaks when multiple characters are present.

For longer dialogue, **break speech into short phrases with acting directions between them** rather than placing one long sentence in a single quotation. This gives LTX-2.3 clearer temporal and performance anchors.

Prefer:

`He looks toward the doorway and says quietly, "We should go." He pauses, takes a short breath, then adds in a firmer voice, "Now."`

Avoid:

`He gives a long emotional speech about how worried he is and that everyone should leave immediately.`

When relevant, describe:

- language;
- accent;
- speaking pace;
- whisper, mutter, normal speech, shout, or scream;
- vocal texture or delivery;
- pauses and breaths.

Keep dialogue realistic for the clip length. Do not ask a character to deliver more speech than can naturally fit in the requested duration.

## Camera instructions are mandatory when camera behavior matters

Unspecified camera behavior can result in unwanted drift or angle changes. Normally include a clear camera instruction, even if that instruction is simply to remain static.

Good camera descriptions:

- `The camera remains locked off at eye level in a medium shot.`
- `The camera slowly dollies forward while keeping her centered.`
- `The camera tracks beside the moving car at matching speed.`
- `The camera gently pans right as he crosses the room.`
- `The shot begins as a medium close-up and slowly pushes in until his face fills the frame.`

Describe camera movement **relative to the subject** and, when useful, state how the framing looks after the movement. This gives the model both a motion instruction and a visual endpoint.

Avoid stacking conflicting camera directions such as `static camera`, `handheld`, and `fast orbit` in the same short shot.

Do not over-specify camera movement with exact degrees per second, exact coordinates, or other rigid numerical mechanics unless the workflow itself provides a dedicated control for them. Natural cinematic language is usually more effective.

## Shot scale and detail

Match descriptive detail to the framing:

- **Close-up / extreme close-up:** give more detail about eyes, mouth, expression, skin, small gestures, focus, and subtle lighting.
- **Medium shot:** emphasize upper-body performance, hand interaction, posture, and camera relationship.
- **Wide shot:** emphasize full-body movement, spatial relationship, environment, and large-scale motion rather than tiny facial details.

Do not devote many words to details that would not be visible at the chosen shot scale.

## Lighting and atmosphere

Use specific, renderable descriptions rather than vague praise.

Prefer:

`Warm late-afternoon sunlight enters from the left and casts long soft shadows.`

Avoid:

`Beautiful cinematic lighting.`

Useful details include light direction, color temperature, shadow character, practical light sources, fog, rain, dust, smoke, reflections, or particles. Keep the lighting logic internally consistent.

For image-to-video, do not redescribe existing lighting unless it must remain stable or change during the clip.

## Audio instructions

LTX-2.3 can generate synchronized audio in this workflow. Audio instructions should be concrete and tied to visible events whenever possible.

Useful audio categories include:

- dialogue and vocal delivery;
- room tone or environmental ambience;
- footsteps, engines, impacts, doors, machinery, rain, wind, and other synchronized effects;
- music, when the user requests it.

Example:

`He looks toward the doorway and says, "We should go now." His voice is quiet and close, while rain taps steadily against the windows and a distant low rumble of thunder sits beneath the room tone.`

If the user wants no dialogue, do not invent it. If they want only natural ambience, state that. If they explicitly want silence, state `no dialogue, no music, no audible sound effects` and reinforce unwanted audio in the negative prompt if necessary.

## Continuity and preservation

Image conditioning already provides strong visual anchoring, so do not fill the prompt with repetitive preservation language. Add continuity instructions only for features whose stability matters to the task or has proven unreliable.

Examples:

- `Her facial identity, hairstyle, clothing, and body proportions remain consistent throughout the shot.`
- `The car's body shape, paint, wheels, badges, and proportions remain unchanged.`

Do not ask the model to redesign a subject unless the user explicitly requests a transformation.

## Avoid conflicting instructions

Every major instruction should reinforce the same shot.

Avoid contradictions such as:

- `the camera is completely static` plus `the camera circles around him`;
- `the room remains unchanged` plus `the room transforms into a forest`;
- `warm sunset light` plus `cold midday light` with no described transition;
- `he runs quickly` plus `his movement is completely frozen`.

If the user wants a deliberate transition, describe the **visible result of that transition chronologically** rather than stating two incompatible conditions at once.

## Avoid vague, poetic, and non-renderable language

Every important phrase should map to something visible or audible.

Weak:

`A haunting moment of existential uncertainty unfolds.`

Stronger:

`He stops mid-step, lowers his hand, and stares at the flickering monitor while the room falls quiet except for a low electrical hum.`

Style words are acceptable when they affect the rendered image, but they should not replace concrete action, camera, lighting, or sound instructions.

## Negative prompt

Use the negative prompt for likely failure modes, not as a second description of the desired scene. Keep it concise and task-specific.

Typical video failures to suppress include:

`flicker, jitter, warped anatomy, duplicate limbs, identity drift, changing clothes, object duplication, melting shapes, inconsistent background, sudden camera jump, text artifacts, low detail, oversharpening`

Add only negatives relevant to the actual scene. Do not blindly append a very large generic list because competing negative concepts can also dilute control.

## Prompt-length rule

The two useful principles are **detail** and **focus**:

- A prompt that is too short for a long clip gives the model too little temporal direction and may cause the requested action to happen too quickly.
- A prompt that is excessively long or filled with secondary details dilutes attention and can reduce adherence.

For this skill, target a dense, purposeful prompt of **up to about 200 words**. A 15-second prompt can be longer than a 3-second prompt, but every sentence should direct something the model can visibly or audibly render.

Do not use headings, bullet points, timestamp blocks, JSON, or screenplay formatting inside the final diffusion prompt. Produce one coherent paragraph.

## Prompt construction checklist

Before sending the prompt to the workflow, verify that it answers these questions:

1. What is the **single primary action**?
2. What connected physical beats happen, and are they in chronological order?
3. Are emotions expressed through visible or audible performance cues?
4. Is the amount of action appropriate for the requested duration?
5. Is camera behavior explicit and non-conflicting?
6. Are lighting and atmosphere concrete where relevant?
7. Is dialogue short enough for the clip and broken into performable phrases when needed?
8. Are important sound effects or ambience described?
9. Are static input-image details avoided unless needed for continuity or change?
10. Is the final prompt focused, internally consistent, and normally under 200 words?
11. Does the prompt avoid any textual reference to `image 1` or the input image?

## Example: 6-second character shot

`The woman turns her head toward the camera, takes two relaxed steps forward, and gives a small natural smile. Her shoulders loosen as she approaches and a light breeze moves her hair and clothing. Her facial identity, hairstyle, clothing, and body proportions remain consistent. The camera slowly dollies backward at eye level to maintain a medium framing, with no cuts or angle changes. Soft outdoor ambience and faint wind remain synchronized with the movement; no dialogue and no music.`

## Example: 12-second dialogue shot

`The man raises his head from the desk and looks toward the dark doorway. His shoulders tense and his fingers stop moving. The camera holds a steady medium close-up as he says quietly, "Did you hear that?" He pauses, glances toward the hallway, and takes a short breath. The camera begins a slow push toward his face while he adds in a firmer voice, "Someone is here." His facial identity, clothing, and the room remain consistent. A low computer fan hum fills the room, followed by a faint floorboard creak from the hallway; no music.`

## Example: 15-second vehicle shot

`The car pulls away smoothly and accelerates along the road, then follows a broad curve while its suspension reacts subtly to the surface. Reflections slide naturally across the bodywork and the wheels rotate at a believable speed. The vehicle design, paint, wheels, badges, and proportions remain unchanged. The camera begins at a low front three-quarter tracking angle, moves alongside at matching speed, then gradually falls behind into a rear three-quarter view without a cut. The existing daylight remains stable. Tire noise, a restrained engine note, and increasing wind stay synchronized with the acceleration; no dialogue and no music.`

## Guidance when adherence is still weak

Prompt quality is only one part of LTX-2.3 adherence. If a clean, focused prompt still produces unwanted drift, do **not** keep adding more prose indefinitely. First simplify conflicting or secondary instructions. Then, if the workflow exposes applicable guidance or camera controls, tune those controls rather than trying to solve every problem through text alone.

For this skill, never invent workflow parameters that are not present in `LTX23_Image2video.json`, and do not modify the workflow graph unless the user explicitly asks for a workflow change.

## Basis for these rules

This guidance incorporates the official LTX-2.3 prompting recommendations published by LTX, especially the principles of detailed but focused prompts, main-action-first hierarchy, chronological literal motion, physical acting cues, explicit camera direction, dialogue segmentation, synchronized audio description, duration-matched complexity, and keeping adherence-focused prompts under roughly 200 words.
