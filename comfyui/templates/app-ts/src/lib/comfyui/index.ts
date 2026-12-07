// ComfyUI app module (comfyui skill v6.0). DO NOT EDIT in a project.
// App code imports only from '@/lib/comfyui'. Tests may also import '@/lib/comfyui/testing'.
// Server-side only (Node.js 22+). A needed change is a new comfyui skill version, copied again.

export const COMFY_MODULE_VERSION = '6.0.0';

export { DEFAULT_REQUEST_TIMEOUT_MS, endpointOf, type ComfyConfig } from './config';
export { ComfyError, type ComfyErrorCode } from './errors';
export {
  uploadImage,
  queuePrompt,
  getHistory,
  getQueue,
  downloadOutput,
  interrupt,
  deleteQueued,
  getObjectInfo,
  watchProgress,
  type CallOptions,
  type HistoryEntry,
  type OutputFile,
} from './client';
export { ASPECT_RATIOS, sizeFor, type AspectRatio } from './sizes';
export { setOptionalLora } from './lora';
export {
  COMFY_TASKS,
  TASK_BUILDERS,
  buildTextToImage,
  buildEditOneImage,
  buildCombineTwoImages,
  buildCombineThreeImages,
  buildImageToVideo,
  buildMusic,
  framesFor,
  LTX_MODELS,
  DEFAULT_LTX_MODEL,
  DEFAULT_LTX_NEGATIVE,
  LTX_MAX_SECONDS,
  type ComfyTask,
  type ComfyGraph,
  type ComfyNode,
  type BuiltWorkflow,
  type OutputSelector,
  type OutputKind,
  type ImageModel,
  type LtxModel,
  type TextToImageInput,
  type EditOneImageInput,
  type CombineTwoImagesInput,
  type CombineThreeImagesInput,
  type ImageToVideoInput,
  type MusicInput,
} from './workflows';
export { checkCapabilities, capabilityProblems, type CapabilityOptions } from './capabilities';
export { runJob, cancelJob, buildJob, newClientId, DEFAULT_WAIT_LIMIT_MS, MIN_VIDEO_WAIT_LIMIT_MS, DEFAULT_POLL_MS, type ComfyJob, type JobBuildInputs, type RunHooks, type RunOptions as ComfyRunOptions, type JobResult, type ComfyFile } from './runner';
export { selectOutputs, validateOutput, imageInfo } from './outputs';
export {
  applyBackgroundTreatment,
  removeGreenScreen,
  NoGreenScreenDetectedError,
  GREENSCREEN_CLAUSE,
  detectKeyColor,
  computeAlpha,
  suppressSpill,
  decontaminate,
  featherAlpha,
  type BackgroundMode,
  type KeyColor,
} from './background';
export {
  checkPromptFields,
  validateSubmittedPrompt,
  DEFAULT_TARGETS,
  type PromptKind,
  type EditRole,
  type PromptFields,
  type CheckContext,
  type CheckTargets,
  type CheckIssue,
  type CheckCode,
} from './checks';
export {
  writeImagePrompt,
  writeEditPrompt,
  writeVideoPrompt,
  writeMusicPrompt,
  comfyPromptVars,
  SUBJECT_ALONE,
  videoLength,
  musicLength,
  COMFY_PROMPT_TASKS,
  COMFY_PROMPT_TASK_LIST,
  type ComfyPromptTaskName,
  type ImagePromptInput,
  type EditPromptInput,
  type VideoPromptInput,
  type MusicPromptInput,
  type PromptSubject,
  type PromptReference,
  type PromptResult,
  type PromptField,
  type InstrumentalFields,
  type SongFields,
} from './prompt-tasks';
