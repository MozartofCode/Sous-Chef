// PCM helpers shared by mic capture (16 kHz up) and playback (24 kHz down).

export const MIC_RATE = 16000;
export const PLAYBACK_RATE = 24000;

export function resampledLength(inputLength: number, fromRate: number, toRate: number): number {
  return Math.round((inputLength * toRate) / fromRate);
}

/**
 * Resample mono float samples. Downsampling averages each window (a cheap
 * low-pass); upsampling interpolates linearly.
 */
export function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const outLength = resampledLength(input.length, fromRate, toRate);
  const out = new Float32Array(outLength);
  const ratio = fromRate / toRate;
  if (ratio > 1) {
    for (let i = 0; i < outLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      out[i] = end > start ? sum / (end - start) : 0;
    }
  } else {
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio;
      const a = Math.min(input.length - 1, Math.floor(pos));
      const b = Math.min(input.length - 1, a + 1);
      out[i] = input[a] + (input[b] - input[a]) * (pos - a);
    }
  }
  return out;
}

export function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

export function int16ToFloat(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = input[i] / 0x8000;
  return out;
}

/** 16-bit samples as little-endian bytes, whatever the platform's byte order. */
export function int16ToBytes(input: Int16Array): Uint8Array {
  const bytes = new Uint8Array(input.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < input.length; i++) view.setInt16(i * 2, input[i], true);
  return bytes;
}

export function bytesToInt16(bytes: Uint8Array): Int16Array {
  const n = Math.floor(bytes.length / 2);
  const out = new Int16Array(n);
  const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
  for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Mic chunk at the context's rate to base64 16 kHz 16-bit PCM. */
export function encodeMicChunk(samples: Float32Array, contextRate: number): string {
  return bytesToBase64(int16ToBytes(floatToInt16(resample(samples, contextRate, MIC_RATE))));
}

/** Base64 16-bit PCM from the model to float samples. */
export function decodeModelAudio(base64: string): Float32Array {
  return int16ToFloat(bytesToInt16(base64ToBytes(base64)));
}

/** Size of the frame sent to the model: long edge scaled down to `longEdge`. */
export function frameSize(width: number, height: number, longEdge = 768): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, longEdge / long);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
