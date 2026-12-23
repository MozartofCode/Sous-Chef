"use client";

/** Full-screen live preview. `playsInline` and `muted` are what let iPhone Safari autoplay it. */
export function CameraView({ videoRef }: { videoRef: (el: HTMLVideoElement | null) => void }) {
  return (
    <video
      ref={videoRef}
      playsInline
      muted
      autoPlay
      aria-label="Live view from your camera"
      className="absolute inset-0 size-full bg-pan object-cover"
    />
  );
}
