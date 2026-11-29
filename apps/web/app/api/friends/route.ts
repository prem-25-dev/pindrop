import type { NextRequest } from 'next/server';
import { PASSPORT_RE, friends, publicPlayer, users } from '@/lib/server/db';
import { currentUser, json, rateLimited, sameOrigin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** your friends, requests to you, and requests you sent */
export async function GET(req: NextRequest) {
  const me = currentUser(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  const all = friends.of(me.id);
  return json({
    friends: all.filter((f) => f.status === 'accepted').map(publicPlayer),
    incoming: all.filter((f) => f.status === 'pending' && f.requested_by !== me.id).map(publicPlayer),
    outgoing: all.filter((f) => f.status === 'pending' && f.requested_by === me.id).map(publicPlayer),
  });
}

/** send a friend request by @handle or friend code (passport number); if they already asked you, this accepts it */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const me = currentUser(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  if (rateLimited(req, 'friend-request', 30)) return json({ error: 'Too many requests. Try again later.' }, 429);
  const { handle } = (await req.json().catch(() => ({}))) as { handle?: string };
  const raw = String(handle ?? '').trim().replace(/^@/, '');
  const code = raw.toUpperCase().replace(/\s+/g, '');
  const byCode = PASSPORT_RE.test(code);
  const them = !raw ? undefined : byCode ? users.byPassport(code) : users.byHandle(raw.toLowerCase());
  if (!them) return json({ error: byCode ? `No passport with the code ${code}` : `Nobody has the handle @${raw.toLowerCase() || '…'}` }, 404);
  if (them.id === me.id) return json({ error: 'That is you' }, 400);
  const f = friends.get(me.id, them.id);
  if (f?.status === 'accepted') return json({ ok: true, status: 'friends' });
  if (f && f.requested_by === them.id) {
    friends.accept(me.id, them.id);
    return json({ ok: true, status: 'friends' });
  }
  if (f) return json({ ok: true, status: 'requested' });
  friends.request(me.id, them.id);
  return json({ ok: true, status: 'requested' });
}

/** accept or decline a request sent to you */
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const me = currentUser(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  const { id, accept } = (await req.json().catch(() => ({}))) as { id?: string; accept?: boolean };
  const f = id ? friends.get(me.id, String(id)) : undefined;
  if (!f || f.status !== 'pending' || f.requested_by === me.id) return json({ error: 'No such request' }, 404);
  if (accept) friends.accept(me.id, String(id));
  else friends.remove(me.id, String(id));
  return json({ ok: true });
}

/** remove a friend, or cancel a request you sent */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const me = currentUser(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  const id = req.nextUrl.searchParams.get('id');
  if (id) friends.remove(me.id, id);
  return json({ ok: true });
}
