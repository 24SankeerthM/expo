export type FunnelStage = { stage: string; n: number };

/** Step conversion vs the previous stage and vs the first. Counts are events, so a step can exceed the one before it. */
export function funnelRows(stages: FunnelStage[]) {
  const first = stages[0]?.n ?? 0;
  return stages.map((s, i) => ({
    ...s,
    fromPrev: i === 0 ? null : ratio(s.n, stages[i - 1].n),
    fromTop: i === 0 ? null : ratio(s.n, first),
  }));
}

export function ratio(a: number, b: number): number | null {
  return b > 0 ? Math.min(1, Math.round((a / b) * 1000) / 1000) : null;
}

export const pct = (r: number | null) => (r === null ? "n/a" : `${Math.round(r * 100)}%`);

/** Watch-through: seconds watched over (video length x views), capped at 100%. Mirrors company_video_stats(). */
export function watchThrough(watchSeconds: number, views: number, durationSeconds: number): number {
  const possible = views * durationSeconds;
  return possible > 0 ? Math.min(1, Math.round((watchSeconds / possible) * 1000) / 1000) : 0;
}

/** Hide tiny samples so a single visitor cannot be inferred from a daily number. */
export const MIN_SAMPLE = 5;
export const suppressSmall = (n: number) => (n > 0 && n < MIN_SAMPLE ? null : n);
