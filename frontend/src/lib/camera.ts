import { IS_MOCK } from "./env";
import { frameSize } from "./pcm";

export type MediaFailure = "unsupported" | "denied" | "unavailable";

export class MediaError extends Error {
  constructor(readonly reason: MediaFailure) {
    super(reason);
    this.name = "MediaError";
  }
}

/** In-app browsers (Instagram and the like) often have no camera access at all. */
export function isMediaSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Ask for the rear camera and the mic. Must be called from inside a tap. */
export async function openCameraAndMic(): Promise<MediaStream> {
  if (IS_MOCK && new URLSearchParams(window.location.search).has("fakecam")) return paintedStream();
  if (!isMediaSupported()) throw new MediaError("unsupported");
  try {
    return await navigator.mediaDevices.getUserMedia({
      // `ideal`, never `exact`: a phone with no rear camera still gets a picture.
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: AUDIO,
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") throw new MediaError("denied");
    if (name === "OverconstrainedError" || name === "NotFoundError") {
      try {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: AUDIO });
      } catch (second) {
        const n = second instanceof DOMException ? second.name : "";
        throw new MediaError(n === "NotAllowedError" ? "denied" : "unavailable");
      }
    }
    throw new MediaError("unavailable");
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export interface FrameSender {
  stop(): void;
}

const FRAME_INTERVAL_MS = 1000; // the API's stated maximum is 1 frame per second
const JPEG_QUALITY = 0.7;

/** Send one JPEG per second from the preview element. Pauses while the page is hidden. */
export function startFrameSender(video: HTMLVideoElement, onFrame: (base64Jpeg: string) => void): FrameSender {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const timer = setInterval(() => {
    if (!ctx || document.hidden || video.readyState < 2 || video.videoWidth === 0) return;
    const { width, height } = frameSize(video.videoWidth, video.videoHeight);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.drawImage(video, 0, 0, width, height);
    const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    onFrame(url.slice(url.indexOf(",") + 1));
  }, FRAME_INTERVAL_MS);
  return { stop: () => clearInterval(timer) };
}

/**
 * Mock mode only (`?fakecam`): a painted countertop instead of a real camera,
 * for looking at the cook screen on a machine with no webcam.
 */
function paintedStream(): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1280;
  const c = canvas.getContext("2d")!;
  let t = 0;
  const paint = () => {
    t += 1;
    const wood = c.createLinearGradient(0, 0, 720, 1280);
    wood.addColorStop(0, "#b98a5e");
    wood.addColorStop(1, "#8a5f3c");
    c.fillStyle = wood;
    c.fillRect(0, 0, 720, 1280);
    c.fillStyle = "#3a3f47";
    c.beginPath();
    c.arc(360, 660, 250, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#2a2e35";
    c.beginPath();
    c.arc(360, 660, 215, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#f4d35e";
    c.beginPath();
    c.ellipse(360 + Math.sin(t / 20) * 8, 660, 120, 96, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#f6f1e4";
    c.beginPath();
    c.ellipse(150, 250, 62, 80, 0.3, 0, Math.PI * 2);
    c.ellipse(290, 215, 62, 80, -0.2, 0, Math.PI * 2);
    c.fill();
  };
  paint();
  const timer = setInterval(paint, 100);
  const stream = canvas.captureStream(10);
  stream.getVideoTracks()[0]?.addEventListener("ended", () => clearInterval(timer));
  return stream;
}
