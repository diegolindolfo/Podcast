import { SharedClip } from '../types';
import { formatClipTime } from '../utils';

export const MIN_CLIP_DURATION = 5;
export const MAX_CLIP_DURATION = 600; // 10 minutes
export const MAX_TITLE_LEN = 160;
export const MAX_PODCAST_LEN = 100;
export const MAX_NOTE_LEN = 160;
export const MAX_ENCODED_CLIP_LEN = 8192;
export const MAX_DECOMPRESSED_CLIP_BYTES = 16384;

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatClipDurationLabel(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function validateClipRange(
  start: number,
  end: number,
  duration?: number
): { start: number; end: number } {
  const hasValidDuration =
    typeof duration === 'number' && isFinite(duration) && duration >= MIN_CLIP_DURATION;
  const maxEnd = hasValidDuration ? Math.floor(duration!) : Number.MAX_SAFE_INTEGER;

  let s = isFinite(start) ? Math.max(0, Math.floor(start)) : 0;
  let e = isFinite(end) ? Math.max(0, Math.floor(end)) : s + 30;

  if (e > maxEnd) {
    e = maxEnd;
  }
  if (s >= maxEnd) {
    s = Math.max(0, maxEnd - MIN_CLIP_DURATION);
  }
  if (e - s < MIN_CLIP_DURATION) {
    if (s + MIN_CLIP_DURATION <= maxEnd) {
      e = s + MIN_CLIP_DURATION;
    } else {
      e = maxEnd;
      s = Math.max(0, e - MIN_CLIP_DURATION);
    }
  }
  if (e - s > MAX_CLIP_DURATION) {
    e = s + MAX_CLIP_DURATION;
  }

  return { start: s, end: e };
}

function truncateText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeClipInput(input: unknown): SharedClip | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;

  if (raw.v !== 1) return null;
  if (typeof raw.a !== 'string' || !isSafeHttpUrl(raw.a)) return null;

  const s = typeof raw.s === 'number' && isFinite(raw.s) ? Math.floor(raw.s) : NaN;
  const e = typeof raw.e === 'number' && isFinite(raw.e) ? Math.floor(raw.e) : NaN;

  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  if (s < 0 || e <= s) return null;
  const clipLen = e - s;
  if (clipLen < MIN_CLIP_DURATION || clipLen > MAX_CLIP_DURATION) return null;

  const t = truncateText(raw.t, MAX_TITLE_LEN) || 'Episódio sem título';
  const p = truncateText(raw.p, MAX_PODCAST_LEN) || 'Podcast';

  const clip: SharedClip = {
    v: 1,
    s,
    e,
    a: raw.a.trim(),
    t,
    p,
  };

  if (typeof raw.img === 'string' && isSafeHttpUrl(raw.img)) {
    clip.img = raw.img.trim();
  }
  const note = truncateText(raw.n, MAX_NOTE_LEN);
  if (note) {
    clip.n = note;
  }
  if (typeof raw.pid === 'number' && isFinite(raw.pid) && raw.pid >= 0) {
    clip.pid = Math.floor(raw.pid);
  }
  if (typeof raw.eid === 'string' && raw.eid.trim()) {
    clip.eid = raw.eid.trim().slice(0, 300);
  }
  if (typeof raw.f === 'string' && isSafeHttpUrl(raw.f)) {
    clip.f = raw.f.trim();
  }
  if (typeof raw.d === 'number' && isFinite(raw.d) && raw.d > 0) {
    clip.d = Math.floor(raw.d);
  }

  return clip;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  if (!/^[A-Za-z0-9\-_]+$/.test(input)) {
    throw new Error('Base64url inválido.');
  }
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readStreamWithLimit(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Payload descomprimido excede o limite de segurança.');
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

async function transformStreamWithLimit(
  transform: CompressionStream | DecompressionStream,
  bytes: Uint8Array,
  maxBytes: number
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  // Start consuming readable BEFORE awaiting writer.write/close to prevent
  // Web Streams backpressure deadlocks in Chromium browsers.
  const readPromise = readStreamWithLimit(transform.readable, maxBytes);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => {
      // Errors on the write side (e.g. readable canceled due to size cap) are handled by readPromise
    });

  const [result] = await Promise.all([readPromise, writePromise]);
  return result;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await transformStreamWithLimit(
      new CompressionStream('deflate-raw'),
      bytes,
      MAX_DECOMPRESSED_CLIP_BYTES
    );
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream indisponível neste navegador.');
  }
  return await transformStreamWithLimit(
    new DecompressionStream('deflate-raw'),
    bytes,
    MAX_DECOMPRESSED_CLIP_BYTES
  );
}

export async function encodeClipPayload(clip: SharedClip): Promise<string> {
  const sanitized = sanitizeClipInput(clip);
  if (!sanitized) {
    throw new Error('Dados do trecho inválidos.');
  }

  const json = JSON.stringify(sanitized);
  const utf8 = new TextEncoder().encode(json);
  const plainCandidate = `j.${bytesToBase64Url(utf8)}`;

  const compressed = await compressDeflateRaw(utf8);
  if (compressed) {
    const compressedCandidate = `z.${bytesToBase64Url(compressed)}`;
    if (compressedCandidate.length < plainCandidate.length) {
      return compressedCandidate;
    }
  }

  return plainCandidate;
}

export async function decodeClipPayload(encoded: string): Promise<SharedClip | null> {
  if (!encoded || typeof encoded !== 'string') return null;
  const trimmed = encoded.trim();
  if (trimmed.length < 3 || trimmed.length > MAX_ENCODED_CLIP_LEN) return null;

  try {
    let utf8Bytes: Uint8Array;
    if (trimmed.startsWith('j.')) {
      utf8Bytes = base64UrlToBytes(trimmed.slice(2));
      if (utf8Bytes.byteLength > MAX_DECOMPRESSED_CLIP_BYTES) return null;
    } else if (trimmed.startsWith('z.')) {
      const compressed = base64UrlToBytes(trimmed.slice(2));
      utf8Bytes = await decompressDeflateRaw(compressed);
    } else {
      return null;
    }

    const json = new TextDecoder().decode(utf8Bytes);
    const parsed = JSON.parse(json);
    return sanitizeClipInput(parsed);
  } catch {
    return null;
  }
}

export async function buildClipShareUrl(clip: SharedClip, origin?: string): Promise<string> {
  const token = await encodeClipPayload(clip);
  const rawOrigin = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const base = rawOrigin.replace(/\/+$/, '');
  return `${base}/clip?d=${encodeURIComponent(token)}`;
}

export function buildClipShareText(clip: SharedClip): string {
  const range = `${formatClipTime(clip.s)} – ${formatClipTime(clip.e)}`;
  if (clip.n && clip.n.trim()) {
    return `🎧 "${clip.n.trim()}"\n${clip.t} — ${clip.p} (${range})`;
  }
  return `🎧 Ouça esse trecho de ${clip.p}: "${clip.t}" (${range})`;
}
