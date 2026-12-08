# Rule 11 check: comfyui prompt tasks (phase 4)

Method: each task rendered with `renderPrompt` + `comfyPromptVars` (supplied guide included) for one example, saved in `rendered-prompts/`, read sentence by sentence. Template own text = words outside the include, placeholders and notes (budget 300 words / about 7 instructions).

| Task | Template words / instructions | Changes made during review | Verdict |
|---|---|---|---|
| _comfy-image-flux | 11 / 1 ("The prompt is for {{purpose}}.") | Job sentence changed from "Write the prompt for {{purpose}}." to "The prompt is for {{purpose}}." so every purpose reads naturally; no other text. Guide is the existing, untouched model-prompt-flux-image.md. | PASS |
| _comfy-image-krea2 | 11 / 1 | Same sentence change. New guide: model mechanics kept (state texture/rendering, sentences not tags, exact text in quotes, rare `(keyword)++`), no greenscreen, agent, file or output-format talk beyond the closing "Your answer is only the prompt paragraph" line. The reference's "do not sanitize or polish" prohibition became "a raw, gritty ... look appears only when you name it". | PASS |
| _comfy-edit-flux | 14 / 1 | Same sentence change. `image 1..n` appear only here (edit), from the reference list; unknown uploads read "details not known". | PASS |
| _comfy-video-ltx23 | 14 / 1 | First-frame value changed from "text. (in frame: Mira)" to two lines ("In the frame: Mira") to read naturally. No input-image wording in the template; guide already says to describe the scene directly. | PASS |
| _comfy-music-instrumental | 10 / 1 | "Write the music brief for ..." became "The music is for {{purpose}}." No vocals/lyrics wording beyond the supplied guide. | PASS |
| _comfy-music-song | 10 / 1 | "Write the song for an ending song for a visual novel" read badly: sentence changed to "The song is for {{purpose}}." and the examples' purposes reworded ("the ending of a visual novel"). New guide: vocal described generically (no real-singer imitation is the one positive-form rule it states), no BPM/planning/ABC/job-shape/workflow chatter from Page 1. | PASS |

Across all six: user parts hold only labelled inputs (Subjects, Setting, Scene now, Request, Framing, Reference images, First frame, Length). No JSON instruction, no greenscreen/ClearFrame/transparency, no other model or workflow, no negatives, no precedence or caveat lists, no avoid list, no policy. The module test also asserts these words are absent from every template.

Known and intended: the P1 examples put leaking facts (other characters, planning notes, route lengths) into the inputs on purpose. The template does not add a caveat; the guides turn facts into visible things, and the `avoidTerms` check warns on leaks. Whether the live model leaks is a phase 8 content-review item.

Phase 8 addition: the music `Length` input now reads e.g. "about 90 seconds: about 15 sung lines" or "about 90 seconds: 4 sections" (size computed in code, the same target the checks count). Re-read: in-task terms, positive form. PASS.

Greenscreen variant (15.2 item 1), rendered in `rendered-prompts/_comfy-image-flux-greenscreen.md` and `_comfy-edit-flux-greenscreen.md`: Setting renders "(none)" and Framing ends with "the subject alone; describe no surroundings". Greenscreen, backdrop, transparency and ClearFrame are not named. Positive form, in-task terms. PASS, with one open point for the owner: `scene` and `direction` are passed as the app writes them, so a place-bound scene ("Mira arrives at the hall", "She stands in the doorway") still names surroundings next to the subject-alone line, and the guide lists "the environment" as item 3 (empty here because Setting is "(none)"). The live greenscreen job (ramen-bowl menu art, scene without a place) produced a clean cutout. Whether `scene` should also be dropped or reworded for greenscreen jobs is an owner decision (it would extend 15.2 item 1).
