import type { NextRequest } from 'next/server';
import { PASSPORT_RE, profiles, users } from '@/lib/server/db';
import { ITEM } from '@/lib/shop';
import { isEye, isMouth } from '@/lib/face';
import { cleanName, currentUser, json, sameOrigin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 1_000_000;

/** your saved progress: passport, game history, coins and items */
export async function GET(req: NextRequest) {
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  const row = profiles.get(user.id);
  return json({ profile: row ? JSON.parse(row.data) : null, updatedAt: row?.updated_at ?? null });
}

export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad request' }, 400);
  const user = currentUser(req);
  if (!user) return json({ error: 'Not signed in' }, 401);
  const text = await req.text();
  if (text.length > MAX_BYTES) return json({ error: 'Profile is too large' }, 413);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'Bad request' }, 400);
  profiles.put(user.id, JSON.stringify(data));
  // keep the public card (boards, friends) in step with the passport and what is worn
  const d = data as { passport?: { name?: unknown; color?: unknown; home?: unknown; number?: unknown; eyes?: unknown; mouth?: unknown }; wallet?: { equipped?: Record<string, unknown> } };
  // the passport number is the account's friend code
  if (typeof d.passport?.number === 'string' && PASSPORT_RE.test(d.passport.number) && d.passport.number !== user.passport_no) users.setPassport(user.id, d.passport.number);
  const eq = d.wallet?.equipped ?? {};
  const wear = (id: unknown) => (typeof id === 'string' ? (ITEM.get(id)?.value ?? null) : null);
  users.setLook(user.id, {
    name: cleanName(d.passport?.name) || user.name,
    color: typeof d.passport?.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.passport.color) ? d.passport.color : user.color,
    hat: wear(eq.hat),
    glasses: wear(eq.glasses),
    title: wear(eq.title),
    home: typeof d.passport?.home === 'string' && /^[A-Z]{2}$/.test(d.passport.home) ? d.passport.home : null,
    eyes: isEye(d.passport?.eyes) ? d.passport.eyes : null,
    mouth: isMouth(d.passport?.mouth) ? d.passport.mouth : null,
  });
  return json({ ok: true });
}
