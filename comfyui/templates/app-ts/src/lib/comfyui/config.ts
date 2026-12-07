// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

import { configError } from './errors';

export interface ComfyConfig {
  /** ComfyUI base URL from the app's settings, read server-side, e.g. http://192.168.1.30:8188 */
  endpoint: string;
  /** Replaces the global fetch (tests, proxies). */
  fetch?: typeof fetch;
  /** Per HTTP request; default 30 000 ms. Waiting for a job is limited by RunOptions.waitLimitMs instead. */
  requestTimeoutMs?: number;
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

/** The endpoint as `scheme://host[:port][/path]` without a trailing slash; credentials are refused. */
export function endpointOf(cfg: ComfyConfig): string {
  let url: URL;
  try {
    url = new URL(cfg?.endpoint ?? '');
  } catch {
    throw configError('The ComfyUI endpoint is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw configError('The ComfyUI endpoint must use http or https.');
  if (url.username || url.password) throw configError('The ComfyUI endpoint must not contain a user name or password.');
  if (url.search || url.hash) throw configError('The ComfyUI endpoint must not contain a query or fragment.');
  return url.toString().replace(/\/+$/, '');
}
