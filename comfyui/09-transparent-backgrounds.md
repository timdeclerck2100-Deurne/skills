# Transparent backgrounds

## Limitation

The supplied ComfyUI image-generation and image-edit workflows do not provide a reliable alpha-channel generation path. Their saved image output should be treated as opaque RGB output even when the prompt asks for transparency.

Do not tell the user that these workflows can directly generate a dependable transparent PNG.

## Green-screen alternative

When the user needs an ordinary isolated subject, generate it against a chroma-key background. For **game assets and character images**, this path is optional; when the project's `AGENTS.md` requires it (see `11-game-assets-clearframe.md`), follow that file:

- use a solid **dark-green** chroma-key backdrop (DarkGreen-like, approximately `#006400`) for game assets and character images;
- uniform saturated green backdrop for ordinary isolation requests;
- flat, even background illumination;
- clear separation between subject and backdrop;
- no green clothing, props, reflections, or translucent materials when avoidable;
- no green bounce light, reflection, rim light, edge halo, spill, or tint on game assets and character images; for ordinary isolation requests, minimize green spill on hair and edges;
- no cast shadows on the backdrop unless the downstream keyer supports them.

Example direction:

> Full subject isolated against a seamless solid matte dark-green chroma-key greenscreen, flat uniform textureless background, clean silhouette and strong edge separation. The greenscreen does not reflect, bounce, spill, rim-light, halo, or cast any green tint onto the subject; no green contamination on skin, hair, fur, clothing, props, glossy or metallic surfaces, glass, highlights, edges, or shadows.

## Post-processing

Transparency must be created in a separate post-processing step after the ComfyUI image is downloaded. The bundled ClearFrame component is the chroma-key step for this skill. Preserve the original generated image as a fallback because fine hair, glass, smoke, motion blur, and translucent materials are difficult to key cleanly.

When the greenscreen pipeline applies to **game assets and character images**, the post-processing step is the bundled **ClearFrame component** (`clearframe.example.py`, or `clearframe.example.ts` for Node apps, or the app module's `background.ts`). It runs in-process inside the application, without a separate server. Set `"remove_background": True` on the image job, or call the component directly. Use the transparent PNG it produces as the final asset and keep the original dark-green image as a fallback/debug artifact. See `11-game-assets-clearframe.md`.
