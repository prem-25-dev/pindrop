import type { NextRequest } from 'next/server';
import { HANDLE_RE, users } from '@/lib/server/db';
import { serverCountries } from '@/lib/serverData';
import { cleanName, clearSession, currentUser, googleConfigured, json, publicUser, sameOrigin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** who is signed in, and which sign-in methods this server offers; ?handle=x checks whether a handle is free */
export async function GET(req: NextRequest) {
  const user = currentUser(req);
  const ask = req.nextUrl.searchParams.get('handle');
  if (ask !== null) {
    if (!user) return json({ error: 'Not signed in' }, 401);
    const h = ask.trim().replace(/^@/, '').toLowerCase();
    if (!HANDLE_RE.test(h)) return json({ handle: h, valid: false, available: false });
    const owner = users.byHandle(h);
    return json({ handle: h, valid: true, available: !owner || owner.id === user.id });
  }
  return json({ user: user ? publicUser(user) : null, providers: { google: googleConfigured(), email: true } });
}

/** a real date, between 5 and 120 years ago */
function validBirthday(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return false;
  const years = (Date.now() - d.getTime()) / (365.25 * 864e5);
  return years >= 5 && years <= 120;
}

/** change the display name, @handle, home country, bio or birthday; or mark the first-time setup done */
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  const body = (await req.json().catch(() => ({}))) as { name?: string; handle?: string; home?: string | null; bio?: string; birthday?: string | null; onboarded?: boolean };
  // finishing the first-time setup: the player picks all of these themselves (nothing is assumed)
  if (body.onboarded === true && !user.onboarded) {
    const missing = [
      !cleanName(body.name) && 'your name',
      !body.handle && 'a handle',
      !body.home && 'your home country',
      !body.birthday && 'your birthday',
    ].filter(Boolean);
    if (missing.length) return json({ error: `Please add ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')}` }, 400);
  }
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
  const profile: Parameters<typeof users.setProfile>[1] = {};
  if (body.home !== undefined) {
    const code = body.home ? String(body.home).toUpperCase() : null;
    if (code && !serverCountries().some((c) => c.code === code)) return json({ error: 'Pick a country from the list' }, 400);
    profile.home = code;
  }
  if (body.bio !== undefined) {
    // eslint-disable-next-line no-control-regex
    const bio = String(body.bio).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (bio.length > 160) return json({ error: 'Keep your bio under 160 characters' }, 400);
    profile.bio = bio || null;
  }
  if (body.birthday !== undefined) {
    const b = body.birthday ? String(body.birthday) : null;
    if (b && !validBirthday(b)) return json({ error: 'That birthday does not look right' }, 400);
    profile.birthday = b;
  }
  if (body.onboarded === true) profile.onboarded = true;
  users.setProfile(user.id, profile);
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
