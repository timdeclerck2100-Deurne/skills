# Optional LoRA Toggle

Use this file when an application must let its user decide whether the LoRA already included in a bundled workflow is applied.

## Public job field

Applicable image and video jobs may include:

```python
"use_lora": True
```

- `True`: use the bundled user-facing/optional LoRA exactly as the workflow defines it.
- `False`: bypass that LoRA and send the upstream base model directly to the downstream sampler/guider.
- If omitted, the examples default to `True` for backward compatibility.
- The value must be a real Python/JSON boolean, not a string such as `"false"`.

This field is supported by:

- `TEXT_TO_IMAGE` with `flux.json` or `krea2.json`;
- `EDIT_ONE_IMAGE`;
- `COMBINE_TWO_IMAGES`;
- `COMBINE_THREE_IMAGES`;
- `LTX23_IMAGE_TO_VIDEO`.

YuE2 music generation has no bundled LoRA toggle and must not receive this field.

## Required implementation pattern

Do not disable a LoRA by changing its strength to `0`, changing its filename, deleting the loader node, or inventing a different workflow.

The bundled examples call:

```python
api.set_optional_lora_enabled(workflow, lora_node_id, JOB.get("use_lora", True))
```

When disabled, the helper finds the `LoraLoaderModelOnly` node's existing upstream `model` link and rewires every downstream consumer of the LoRA model output to that upstream model. The approved JSON stays unchanged on disk.

## Bundled optional LoRA node map

| Workflow | Toggle node | Notes |
|---|---:|---|
| `flux.json` | `103` | Bundled Flux LoRA |
| `krea2.json` | `3` | Bundled Krea2 LoRA |
| `flux-image-edit.json` | `16` | Bundled Flux edit LoRA |
| `flux-2-image-edit.json` | `126` | Bundled two-image edit LoRA |
| `flux-3-image-edit.json` | `126` | Bundled three-image edit LoRA |
| `LTX23_Image2video.json` | `184` | Node title `Optional LoRAs` |

Treat these IDs as workflow-specific. Never copy an ID into another workflow.

## LTX-2.3 special rule

`LTX23_Image2video.json` contains two LoRA loaders:

- node `132`: `Distilled LoRA`;
- node `184`: `Optional LoRAs`.

The application-facing `use_lora` flag controls **only node `184`**. Node `132` is part of the bundled distilled LTX-2.3 model path and must remain enabled. Do not interpret `use_lora=False` as permission to bypass node `132`.

## Application UI guidance

Expose the setting as a checkbox, switch, or equivalent boolean control, for example:

- `Use workflow LoRA` — on by default.

Pass the chosen value directly into the job object. Do not maintain separate copies of each workflow for LoRA-on and LoRA-off modes.
