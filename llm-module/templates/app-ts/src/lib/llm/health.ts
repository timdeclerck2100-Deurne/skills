// Shared local-LLM module. DO NOT EDIT in a project.

import { getLlmConfig } from './config';
import { describeFailure } from './errors';

export interface LlmHealth {
  ok: boolean;
  models: string[];
  error?: string;
}

/**
 * Lists the models a server offers, before any model is selected (settings pages).
 * Needs only the address and the optional API key.
 */
export async function listModels(server: {
  baseURL: string;
  apiKey?: string;
  timeoutMs?: number;
  /** Tests only */
  fetch?: typeof fetch;
}): Promise<LlmHealth> {
  const apiKey = server.apiKey?.trim() || undefined;
  try {
    const res = await (server.fetch ?? fetch)(`${server.baseURL.trim().replace(/\/+$/, '')}/models`, {
      signal: AbortSignal.timeout(server.timeoutMs ?? 5000),
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, models: [], error: apiKey ? 'The server rejected the API key' : 'The server requires an API key' };
    }
    if (!res.ok) return { ok: false, models: [], error: `HTTP ${res.status}` };
    const invalid = { ok: false, models: [], error: 'The server returned an invalid model list' };
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return invalid;
    }
    // OpenAI-compatible envelope: { data: [{ id }, …] }. An empty list is valid; a missing or
    // malformed list is not. Numeric ids are accepted as their string form.
    const data = (body as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) return invalid;
    const models: string[] = [];
    for (const entry of data) {
      const id = (entry as { id?: unknown } | null)?.id;
      if (typeof id === 'string' && id.trim()) models.push(id);
      else if (typeof id === 'number' && Number.isFinite(id)) models.push(String(id));
      else return invalid;
    }
    return { ok: true, models };
  } catch (e) {
    if (e instanceof Error && e.name === 'TimeoutError') return { ok: false, models: [], error: 'The server did not answer in time' };
    return { ok: false, models: [], error: `The server could not be reached: ${describeFailure(e)}` };
  }
}

/** Call on startup and when the model server settings are saved: is the configured model there? */
export async function checkLlmHealth(timeoutMs = 5000): Promise<LlmHealth> {
  try {
    const cfg = await getLlmConfig();
    const r = await listModels({ baseURL: cfg.baseURL, apiKey: cfg.apiKey, timeoutMs, fetch: cfg.fetch });
    if (!r.ok) return r;
    return r.models.includes(cfg.model)
      ? r
      : { ok: false, models: r.models, error: `Model "${cfg.model}" is not available on the server` };
  } catch (e) {
    // getLlmConfig's own messages are fixed texts; anything else is classified without its message
    return { ok: false, models: [], error: e instanceof Error && e.name === 'LlmError' ? e.message : describeFailure(e) };
  }
}
