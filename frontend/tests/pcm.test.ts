import { describe, expect, it } from "vitest";
import {
  base64ToBytes,
  bytesToBase64,
  bytesToInt16,
  decodeModelAudio,
  encodeMicChunk,
  floatToInt16,
  frameSize,
  int16ToBytes,
  int16ToFloat,
  resample,
  resampledLength,
} from "@/lib/pcm";

describe("resample", () => {
  it("gives the expected length for common mic rates", () => {
    expect(resampledLength(4800, 48000, 16000)).toBe(1600);
    expect(resampledLength(4410, 44100, 16000)).toBe(1600);
    expect(resample(new Float32Array(4800), 48000, 16000)).toHaveLength(1600);
    expect(resample(new Float32Array(4410), 44100, 16000)).toHaveLength(1600);
    expect(resample(new Float32Array(800), 8000, 16000)).toHaveLength(1600);
  });

  it("returns the input untouched at the same rate", () => {
    const input = new Float32Array([0.1, 0.2]);
    expect(resample(input, 16000, 16000)).toBe(input);
  });

  it("keeps a constant signal constant", () => {
    const out = resample(new Float32Array(480).fill(0.5), 48000, 16000);
    for (const v of out) expect(v).toBeCloseTo(0.5, 6);
  });

  it("averages when downsampling", () => {
    const out = resample(new Float32Array([0, 0.3, 0.6, 1, 1, 1]), 48000, 16000);
    expect(out[0]).toBeCloseTo(0.3, 6);
    expect(out[1]).toBeCloseTo(1, 6);
  });
});

describe("Int16 conversion", () => {
  it("maps the float range onto 16 bits and clips", () => {
    expect(Array.from(floatToInt16(new Float32Array([0, 1, -1, 2, -2, 0.5])))).toEqual([
      0, 32767, -32768, 32767, -32768, 16384,
    ]);
  });

  it("is little-endian on the wire", () => {
    expect(Array.from(int16ToBytes(new Int16Array([1, -2, 0x1234])))).toEqual([1, 0, 0xfe, 0xff, 0x34, 0x12]);
  });

  it("round-trips through bytes", () => {
    const samples = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
    expect(Array.from(bytesToInt16(int16ToBytes(samples)))).toEqual(Array.from(samples));
  });

  it("int16ToFloat stays inside [-1, 1)", () => {
    const f = int16ToFloat(new Int16Array([-32768, 0, 32767]));
    expect(f[0]).toBe(-1);
    expect(f[1]).toBe(0);
    expect(f[2]).toBeLessThan(1);
  });
});

describe("base64", () => {
  it("round-trips bytes, including a large buffer", () => {
    const bytes = new Uint8Array(100_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) % 256;
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe("aGk=");
  });

  it("encodes a mic chunk as 16 kHz PCM and decodes model audio", () => {
    const encoded = encodeMicChunk(new Float32Array(4800).fill(0.25), 48000);
    expect(base64ToBytes(encoded)).toHaveLength(1600 * 2);
    const decoded = decodeModelAudio(encoded);
    expect(decoded).toHaveLength(1600);
    expect(decoded[10]).toBeCloseTo(0.25, 3);
  });
});

describe("frameSize", () => {
  it("scales the long edge to 768 and never upscales", () => {
    expect(frameSize(1280, 720)).toEqual({ width: 768, height: 432 });
    expect(frameSize(720, 1280)).toEqual({ width: 432, height: 768 });
    expect(frameSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(frameSize(0, 0)).toEqual({ width: 0, height: 0 });
  });
});
