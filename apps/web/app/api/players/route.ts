import type { NextRequest } from 'next/server';
import { publicPlayer, searchPlayers } from '@/lib/server/db';
import { currentUser, json, rateLimited } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** find players to add as friends: by handle (start of it) or exact name; signed-in only */
export async function GET(req: NextRequest) {
  const me = currentUser(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  if (rateLimited(req, 'search', 60, 60_000)) return json({ error: 'Slow down' }, 429);
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().replace(/^@/, '').slice(0, 30);
  if (q.length < 2) return json({ players: [] });
  return json({ players: searchPlayers(q, me.id).map(publicPlayer) });
}
