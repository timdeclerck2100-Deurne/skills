# Write a Krea2 Prompt

Applications: use `templates/app-ts` (`write…Prompt`) or `templates/app-py` instead of these steps; see SKILL.md → App module.

Use this file only after the user selects **Krea2**.

Transform the user's image request into one cohesive natural-language prompt compatible with the supplied Krea2 Turbo workflow. Follow the complete rules in `krea2-system-prompt-reference.md`.

## Required prompt structure

Include:

1. Subject and visible action.
2. Camera language, framing, and perspective when useful.
3. Concrete lighting environment.
4. Texture, surface character, medium, and rendering finish.

Krea2 is sensitive to visual taste and texture. Explicitly preserve requested polished, raw, gritty, lo-fi, glossy, painterly, analog, imperfect, or stylized qualities.

Use `(keyword)++` or `(keyword)--` only for rare critical emphasis. When exact text must appear, place it in double quotation marks and describe placement and typography.

The final runner value must contain only the optimized prompt paragraph, with no model recommendation label, Markdown, JSON, Python, or `<...>` placeholders.

## Game assets and character images

If the requested output is a **game asset or character image**, read `11-game-assets-clearframe.md` and apply the project's `AGENTS.md` greenscreen policy (see `11-game-assets-clearframe.md`). Greenscreen + ClearFrame is optional: use it only when that policy requires it or the current request explicitly asks for a transparent/cut-out result; otherwise write a normal prompt with whatever background suits the request and leave `remove_background` out. When it applies, make the final prompt require a solid matte dark-green greenscreen plus strict anti-spill treatment: no green reflection, bounce, spill, rim light, halo, tint, or contamination on the subject, including skin, hair, fur, clothing, props, glossy or metallic surfaces, glass, highlights, edges, and shadows. Keep subject lighting independent and neutral/appropriate rather than allowing the greenscreen to act as an environmental light source. Set `"remove_background": True` on the job so the bundled in-process ClearFrame component keys the downloaded image; the transparent PNG it produces is the final asset.

## Transparency

These supplied workflows do not reliably generate an alpha channel. Do not promise a transparent background. Offer a uniformly lit green-screen background and a separate background-removal step when subject isolation is required. See `09-transparent-backgrounds.md`.
