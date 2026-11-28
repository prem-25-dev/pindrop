import type { NextRequest } from 'next/server';
import { scores, type ScoreIn } from '@/lib/server/db';
import { currentUser, json, rateLimited, sameOrigin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** the most a single round can score in each game (answers are scored on the device, so this is a sanity cap) */
const MAX_PER_ROUND: Record<string, number> = { 'guess-flag': 600, silhouette: 600, 'find-region': 1500, 'pin-drop': 5000 };
const LENGTHS = new Set(['5', '10', '20', '25', 'all', 'endless']);
const LEVELS = new Set(['tourist', 'navigator', 'cartographer']);

function clean(x: unknown): ScoreIn | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, unknown>;
  const game = String(s.game);
  const rounds = Math.floor(Number(s.rounds));
  const score = Math.floor(Number(s.score));
  const right = Math.floor(Number(s.right));
  const at = String(s.at);
  const when = Date.parse(at);
  if (!(game in MAX_PER_ROUND) || !LEVELS.has(String(s.difficulty)) || !LENGTHS.has(String(s.length))) return null;
  if (!Number.isFinite(rounds) || rounds < 1 || rounds > 300) return null;
  if (!Number.isFinite(score) || score < 0 || score > rounds * MAX_PER_ROUND[game]) return null;
  if (!Number.isFinite(right) || right < 0 || right > rounds) return null;
  if (!Number.isFinite(when) || when > Date.now() + 60_000 || when < Date.parse('2026-01-01')) return null;
  const clientId = String(s.clientId ?? '').slice(0, 40);
  if (!/^[\w-]{4,40}$/.test(clientId)) return null;
  return { clientId, game, difficulty: String(s.difficulty), length: String(s.length), score, right, rounds, at: new Date(when).toISOString() };
}

/** upload finished games (yours only); already uploaded ones are ignored */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  if (rateLimited(req, 'scores', 120, 60_000)) return json({ error: 'Slow down' }, 429);
  const body = (await req.json().catch(() => ({}))) as { scores?: unknown[] };
  const list = (Array.isArray(body.scores) ? body.scores.slice(0, 400) : []).map(clean).filter((s): s is ScoreIn => !!s);
  const added = scores.add(user.id, list);
  return json({ ok: true, added, skipped: (body.scores?.length ?? 0) - list.length });
}
