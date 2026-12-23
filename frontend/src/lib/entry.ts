// In-memory only: lets /cook tell an in-app start from a reload or a pasted link.
// A reload clears it, which is what sends the user back to Welcome.
let cameFromWelcome = false;

export function markStartedFromWelcome(): void {
  cameFromWelcome = true;
}

export function startedFromWelcome(): boolean {
  return cameFromWelcome;
}
