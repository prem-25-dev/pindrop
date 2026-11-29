'use client';

/* Name Them All: your best run per region and time limit, kept on this device (and shown in the passport). */

export interface NameAllBest {
  found: number;
  total: number;
  scope: string;
  minutes: number;
  /** seconds taken, when every country was named */
  seconds: number | null;
  at: string;
}

const KEY = 'pinpoint-name-all';

function readAll(): Record<string, NameAllBest> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, NameAllBest>;
  } catch {
    return {};
  }
}

/** the best World run (most found, then fastest); falls back to any region */
export function readNameAllBest(scope = 'world'): NameAllBest | null {
  const all = readAll();
  const list = Object.values(all).filter((b) => b.scope === scope);
  const pick = (l: NameAllBest[]) => l.sort((a, b) => b.found / b.total - a.found / a.total || (a.seconds ?? 1e9) - (b.seconds ?? 1e9))[0] ?? null;
  return pick(list) ?? (scope === 'world' ? pick(Object.values(all)) : null);
}

/** keep a run if it beats the best for its region and time limit; true when it is a new best */
export function saveNameAll(run: Omit<NameAllBest, 'at'>): boolean {
  const all = readAll();
  const key = `${run.scope}:${run.minutes}`;
  const prev = all[key];
  const better = !prev || run.found > prev.found || (run.found === prev.found && run.seconds != null && (prev.seconds == null || run.seconds < prev.seconds));
  if (!better) return false;
  all[key] = { ...run, at: new Date().toISOString() };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked */
  }
  return true;
}
