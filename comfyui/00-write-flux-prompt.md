# Write a Flux Prompt

Applications: use `templates/app-ts` (`write…Prompt`) or `templates/app-py` instead of these steps; see SKILL.md → App module.

Use this file only after the user selects **Flux**.

Transform the user's image request into one cohesive prompt compatible with the supplied Flux workflow. Follow the complete rules in `flux-system-prompt-reference.md`.

## Required prompt structure

Write a natural-language paragraph in this order:

1. Subject and visible action.
2. Composition and spatial arrangement.
3. Environment and important visible details.
4. Camera, framing, perspective, focus, and motion treatment when relevant.
5. Lighting, atmosphere, color behavior, and mood.

Use concrete visible descriptions. Avoid chaotic tag lists, contradictory instructions, workflow terminology, and generic quality filler such as `masterpiece`, `best quality`, or `8K`.

When exact text must appear, put it in double quotation marks and describe its placement and typography.

The final runner value must contain only the optimized prompt paragraph, with no labels, Markdown, JSON, Python, or `<...>` placeholders.

## Game assets and character images

If the requested output is a **game asset or character image**, read `11-game-assets-clearframe.md` and apply the project's `AGENTS.md` greenscreen policy (see `11-game-assets-clearframe.md`). Greenscreen + ClearFrame is optional: use it only when that policy requires it or the current request explicitly asks for a transparent/cut-out result; otherwise write a normal prompt with whatever background suits the request and leave `remove_background` out. When it applies, make the final prompt require a solid matte dark-green greenscreen plus strict anti-spill treatment: no green reflection, bounce, spill, rim light, halo, tint, or contamination on the subject, including skin, hair, fur, clothing, props, glossy or metallic surfaces, glass, highlights, edges, and shadows. Keep subject lighting independent and neutral/appropriate rather than allowing the greenscreen to act as an environmental light source. Set `"remove_background": True` on the job so the bundled in-process ClearFrame component keys the downloaded image; the transparent PNG it produces is the final asset.

## Transparency

These supplied workflows do not reliably generate an alpha channel. Do not promise a transparent background. Offer a uniformly lit green-screen background and a separate background-removal step when subject isolation is required. See `09-transparent-backgrounds.md`.
