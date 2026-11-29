import type { NextRequest } from 'next/server';
import { friends, publicPlayer, scores } from '@/lib/server/db';
import { currentUser, json } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOP = 50;

/** start of the period, as an ISO time: today (UTC day), this week (from Monday, UTC) or all time */
function since(period: string): string | null {
  const now = new Date();
  if (period === 'today') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  if (period === 'week') {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString();
  }
  return null;
}

const GAMES = new Set(['guess-flag', 'pin-drop', 'find-region', 'silhouette']);

/**
 * One board: total points per player over a period, across every game (game=all) or one game.
 * scope: global (everyone), country (players from one home country), friends (you and your friends).
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const scope = p.get('scope') ?? 'global';
  const user = currentUser(req);
  if (scope === 'friends' && !user) return json({ error: 'Sign in to see your friends' }, 401);
  const country = scope === 'country' ? (p.get('country') ?? user?.home ?? null) : null;
  if (scope === 'country' && !country) return json({ rows: [], me: null, total: 0, needsHome: true });

  const rows = scores.board({
    game: GAMES.has(String(p.get('game'))) ? String(p.get('game')) : null,
    since: since(String(p.get('period') ?? 'all')),
    only: scope === 'friends' && user ? [user.id, ...friends.ids(user.id)] : undefined,
    home: country,
  });
  const ranked = rows.map((r, i) => ({ rank: i + 1, player: publicPlayer(r), points: r.points, best: r.best, games: r.games }));
  const meIdx = user ? ranked.findIndex((r) => r.player.id === user.id) : -1;
  return json({ rows: ranked.slice(0, TOP), me: meIdx >= 0 ? ranked[meIdx] : null, total: ranked.length, country });
}
