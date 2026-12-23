import { encodeMicChunk } from "./pcm";

export interface MicCapture {
  stop(): void;
}

/**
 * Stream the mic as base64 16 kHz 16-bit PCM, in chunks of about 100 ms.
 * The mute button never touches this: it only silences the coach's voice.
 */
export async function startMicCapture(
  ctx: AudioContext,
  stream: MediaStream,
  onChunk: (base64Pcm: string) => void,
): Promise<MicCapture> {
  await ctx.audioWorklet.addModule("/worklets/mic-capture.js");
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "mic-capture", { numberOfInputs: 1, numberOfOutputs: 1 });
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(encodeMicChunk(e.data, ctx.sampleRate));

  // Browsers only run nodes that lead to the output, so route through silence.
  const silence = ctx.createGain();
  silence.gain.value = 0;
  source.connect(node).connect(silence).connect(ctx.destination);

  return {
    stop() {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      silence.disconnect();
    },
  };
}
