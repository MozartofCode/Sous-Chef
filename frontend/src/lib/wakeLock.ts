/** Keeps the screen on. The lock is lost whenever the page is hidden, so ask again on return. */
export class ScreenWakeLock {
  private sentinel: WakeLockSentinel | null = null;

  static isSupported(): boolean {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  async request(): Promise<boolean> {
    if (!ScreenWakeLock.isSupported()) return false;
    if (this.sentinel && !this.sentinel.released) return true;
    try {
      this.sentinel = await navigator.wakeLock.request("screen");
      return true;
    } catch {
      return false;
    }
  }

  release(): void {
    void this.sentinel?.release().catch(() => {});
    this.sentinel = null;
  }
}
