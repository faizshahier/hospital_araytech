/** Account lockout rule: after `maxFailures` wrong passwords in a row the account is locked for `lockMinutes`. */
export function registerLoginFailure(
  failedCount: number,
  now: Date,
  maxFailures: number,
  lockMinutes: number,
): { failedLoginCount: number; lockedUntil: Date | null } {
  const next = failedCount + 1;
  if (next >= maxFailures) {
    return { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + lockMinutes * 60_000) };
  }
  return { failedLoginCount: next, lockedUntil: null };
}

export function isLocked(lockedUntil: Date | null | undefined, now: Date): boolean {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}
