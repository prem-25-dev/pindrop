import type { NextRequest } from 'next/server';
import { HANDLE_RE, users } from '@/lib/server/db';
import { cleanName, clearSession, currentUser, googleConfigured, json, publicUser, sameOrigin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** who is signed in, and which sign-in methods this server offers */
export async function GET(req: NextRequest) {
  const user = currentUser(req);
  return json({ user: user ? publicUser(user) : null, providers: { google: googleConfigured(), email: true } });
}

/** change the display name or the @handle */
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  const body = (await req.json().catch(() => ({}))) as { name?: string; handle?: string };
  if (body.name !== undefined) {
    const clean = cleanName(body.name);
    if (!clean) return json({ error: 'Pick a name' }, 400);
    users.rename(user.id, clean);
  }
  if (body.handle !== undefined) {
    const h = String(body.handle).trim().replace(/^@/, '').toLowerCase();
    if (!HANDLE_RE.test(h)) return json({ error: 'Handles are 3 to 20 letters, digits or _' }, 400);
    const owner = users.byHandle(h);
    if (owner && owner.id !== user.id) return json({ error: `@${h} is taken` }, 409);
    users.setHandle(user.id, h);
  }
  return json({ user: publicUser(users.byId(user.id)!) });
}

/** delete the account and everything stored with it */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  users.remove(user.id);
  return clearSession(json({ ok: true }));
}
