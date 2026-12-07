// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// Output selection from history and byte validation of downloads (design 7, steps 4–5).

import type { OutputFile } from './client';
import type { ComfyGraph, OutputKind, OutputSelector } from './workflows/template';

/** The task's expected files from a history entry's outputs, in node order. */
export function selectOutputs(outputs: Record<string, Record<string, unknown>> | undefined, selector: OutputSelector, graph: ComfyGraph): OutputFile[] {
  if (!outputs || typeof outputs !== 'object') return [];
  const nodes = selector.nodes.length
    ? selector.nodes
    : Object.keys(outputs).filter((id) => selector.classTypes.includes(graph[id]?.class_type ?? ''));
  const files: OutputFile[] = [];
  for (const id of nodes) {
    const node = outputs[id];
    if (!node || typeof node !== 'object') continue;
    for (const list of Object.values(node)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const { filename, subfolder, type } = item as Record<string, unknown>;
        if (typeof filename !== 'string' || !filename) continue;
        if ((type ?? 'output') !== selector.type) continue;
        const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
        if (!selector.extensions.includes(ext)) continue;
        files.push({ filename, subfolder: typeof subfolder === 'string' ? subfolder : '', type: selector.type });
      }
    }
  }
  return files;
}

const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

/** Width and height of a PNG, JPEG or WebP, or null when the bytes are not one of them. */
export function imageInfo(b: Uint8Array): { mime: string; width: number; height: number } | null {
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && ascii(b, 12, 4) === 'IHDR') {
    return { mime: 'image/png', width: u32(b, 16), height: u32(b, 20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null;
      const marker = b[o + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        o += 2;
        continue;
      }
      const len = u16(b, o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mime: 'image/jpeg', width: u16(b, o + 7), height: u16(b, o + 5) };
      }
      o += 2 + len;
    }
    return null;
  }
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const chunk = ascii(b, 12, 4);
    if (chunk === 'VP8X') return { mime: 'image/webp', width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { mime: 'image/webp', width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
    }
    if (chunk === 'VP8 ') return { mime: 'image/webp', width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
  }
  return null;
}

/** The MIME type when the bytes are a valid, non-empty file of the kind, else null. */
export function validateOutput(kind: OutputKind, b: Uint8Array): string | null {
  if (!b || b.length === 0) return null;
  if (kind === 'image') {
    const info = imageInfo(b);
    return info && info.width > 0 && info.height > 0 ? info.mime : null;
  }
  if (kind === 'video') return b.length >= 12 && ascii(b, 4, 4) === 'ftyp' ? 'video/mp4' : null;
  // audio: ID3 tag or an MPEG audio frame sync
  if (b.length >= 3 && ascii(b, 0, 3) === 'ID3') return 'audio/mpeg';
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio/mpeg';
  return null;
}
