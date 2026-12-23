"use client";

import type { MediaFailure } from "@/lib/camera";
import { BigButton } from "./BigButton";

interface Props {
  /** Null while the browser's own permission prompt is showing. */
  blockedBy: MediaFailure | null;
  onRetry(): void;
}

export function PermissionScreen({ blockedBy, onRetry }: Props) {
  if (blockedBy === null) {
    return (
      <Shell title="Tap Allow when your phone asks">
        <p>The coach needs your camera to see the pan and your microphone to hear you.</p>
      </Shell>
    );
  }

  if (blockedBy === "unsupported") {
    return (
      <Shell title="Open this in Safari or Chrome">
        <p>
          This browser can&rsquo;t use the camera. Apps like Instagram open links in their own small browser, and
          that one won&rsquo;t work.
        </p>
        <p>Copy this page&rsquo;s address, then open it in Safari on iPhone or Chrome on Android.</p>
      </Shell>
    );
  }

  if (blockedBy === "unavailable") {
    return (
      <Shell title="The camera didn't start" onRetry={onRetry}>
        <p>Another app may be using it. Close other camera apps, then try again.</p>
      </Shell>
    );
  }

  return (
    <Shell title="The camera and microphone are blocked" onRetry={onRetry}>
      <p>The coach can&rsquo;t see or hear you until you allow both for this page.</p>
      <dl className="space-y-4">
        <div>
          <dt className="font-bold">iPhone, Safari</dt>
          <dd>
            Tap the icon at the left of the address bar, then Website Settings. Set Camera and Microphone to
            Allow.
          </dd>
        </div>
        <div>
          <dt className="font-bold">Android, Chrome</dt>
          <dd>
            Tap the icon at the left of the address bar, then Permissions. Turn on Camera and Microphone.
          </dd>
        </div>
      </dl>
    </Shell>
  );
}

function Shell({ title, children, onRetry }: { title: string; children: React.ReactNode; onRetry?: () => void }) {
  return (
    <main className="flex min-h-dvh animate-screen-in flex-col bg-shell px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-pan">
      <h1 className="display text-[40px]">{title}</h1>
      <div className="mt-6 space-y-4 text-[19px] leading-[1.42]">{children}</div>
      {onRetry && (
        <BigButton tone="pan" className="mt-auto" onClick={onRetry}>
          Try again
        </BigButton>
      )}
    </main>
  );
}
