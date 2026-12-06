# Approved Aspect Ratios and Near-1-Megapixel Resolutions

Use only the aspect ratios in this table. The runner converts the selected ratio to a fixed ComfyUI resolution automatically. Each preset is close to 1 megapixel; a small overage is intentionally allowed.

| Aspect ratio | Width | Height | Total pixels | Difference from 1 MP |
|---|---:|---:|---:|---:|
| `1:1` | 1008 | 1008 | 1,016,064 | +1.61% |
| `2:3` | 832 | 1248 | 1,038,336 | +3.83% |
| `3:2` | 1248 | 832 | 1,038,336 | +3.83% |
| `3:4` | 864 | 1152 | 995,328 | -0.47% |
| `4:3` | 1152 | 864 | 995,328 | -0.47% |
| `9:16` | 752 | 1328 | 998,656 | -0.13% |
| `16:9` | 1328 | 752 | 998,656 | -0.13% |

All dimensions are divisible by 16 and all outputs remain at or below 1,050,000 pixels. The `9:16` and `16:9` presets approximate the mathematical ratio within 0.7% so they can stay close to 1 megapixel while retaining diffusion-friendly dimensions.

## Selection guidance

- `1:1`: square compositions, avatars, product shots, centered subjects.
- `2:3`: portrait photographs, posters, full-body vertical framing.
- `3:2`: landscape photographs and conventional camera framing.
- `3:4`: portraits and moderately tall compositions.
- `4:3`: general landscape scenes and classic display framing.
- `9:16`: phone wallpapers, stories, reels, and tall cinematic framing.
- `16:9`: widescreen scenes, desktop wallpapers, and cinematic landscapes.

Do not invent custom dimensions. Set the job's `aspect_ratio`; the runner supplies the approved width and height.
