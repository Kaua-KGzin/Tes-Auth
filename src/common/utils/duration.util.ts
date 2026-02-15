const UNIT_IN_MS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export const durationToMs = (duration: string): number => {
  const cleaned = duration.trim().toLowerCase();
  const match = cleaned.match(/^(\d+)([smhd])$/);
  if (!match) {
    throw new Error(`Invalid duration format: ${duration}`);
  }

  const value = Number(match[1]);
  const unit = match[2];
  return value * UNIT_IN_MS[unit];
};
