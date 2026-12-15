// Ephemeral runtime-only Debug Sandbox guard.
// Never persisted in localStorage: reloading / F5 automatically resets it to false,
// discards any debug-granted resources/progression, and reconnects the user's real account.

let debugSandboxActive = false;
const listeners = new Set<(active: boolean) => void>();

export function isDebugSandboxActive(): boolean {
  return debugSandboxActive;
}

export function activateDebugSandbox(): boolean {
  if (debugSandboxActive) return false;
  debugSandboxActive = true;
  listeners.forEach((cb) => cb(true));
  return true;
}

export function subscribeDebugSandbox(cb: (active: boolean) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
