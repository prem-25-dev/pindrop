'use client';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { accountCall, updateAccount, useAccount } from '@/lib/account';
import { Avatar } from '../game/Avatar';

interface Player {
  id: string;
  handle: string;
  name: string;
  color: string;
  hat: string | null;
  glasses: string | null;
  eyes?: string | null;
  mouth?: string | null;
  title: string | null;
  home: string | null;
}
interface Lists {
  friends: Player[];
  incoming: Player[];
  outgoing: Player[];
}

function PersonRow({ p, children }: { p: Player; children?: React.ReactNode }) {
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -10 }} className="flex items-center gap-3 rounded-2xl px-3 py-2" style={{ background: 'color-mix(in oklab, var(--ink) 4%, transparent)' }}>
      <Avatar color={p.color} size={38} mood="happy" hat={p.hat} glasses={p.glasses} eyes={p.eyes} mouth={p.mouth} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-black">{p.name}</p>
        <p className="truncate text-xs font-bold text-[var(--ink-3)]">
          @{p.handle}
          {p.title ? ` · ${p.title}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5">{children}</div>
    </motion.li>
  );
}

const small = 'clay-focus rounded-full px-3 py-1.5 text-xs font-black';

export function FriendsScreen() {
  const status = useAccount((s) => s.status);
  const me = useAccount((s) => s.user);
  const [lists, setLists] = useState<Lists | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Player[]>([]);
  const [note, setNote] = useState<{ text: string; tone: 'good' | 'bad' } | null>(null);
  const [handle, setHandle] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await accountCall<Lists>('/api/friends');
    if (r.ok) setLists(r);
  }, []);
  useEffect(() => {
    if (status === 'signed-in') void load();
  }, [status, load]);
  useEffect(() => setHandle(me?.handle ?? ''), [me?.handle]);

  // search as you type
  useEffect(() => {
    const t = q.trim().replace(/^@/, '');
    if (t.length < 2) return setFound([]);
    const id = setTimeout(async () => {
      const r = await accountCall<{ players: Player[] }>(`/api/players?q=${encodeURIComponent(t)}`);
      if (r.ok) setFound(r.players);
    }, 250);
    return () => clearTimeout(id);
  }, [q]);

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; status?: string }>, good: string) => {
    const r = await fn();
    setNote(r.ok ? { text: good, tone: 'good' } : { text: (r as { error: string }).error, tone: 'bad' });
    await load();
  };
  const add = (h: string) =>
    act(async () => {
      const r = await accountCall<{ status: string }>('/api/friends', { method: 'POST', body: JSON.stringify({ handle: h }) });
      const who = /^[a-z]{2}\d{7}$/i.test(h) ? h.toUpperCase() : `@${h}`;
      if (r.ok && r.status === 'friends') setNote({ text: `You and ${who} are now friends`, tone: 'good' });
      return r;
    }, `Request sent to ${/^[a-z]{2}\d{7}$/i.test(h) ? h.toUpperCase() : `@${h}`}`);
  const respond = (id: string, accept: boolean) => act(() => accountCall('/api/friends', { method: 'PATCH', body: JSON.stringify({ id, accept }) }), accept ? 'Friend added' : 'Request declined');
  const remove = (id: string, what: string) => act(() => accountCall(`/api/friends?id=${encodeURIComponent(id)}`, { method: 'DELETE' }), what);

  if (status === 'loading') return <div className="min-h-[50vh]" />;
  if (status !== 'signed-in' || !me) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center text-center">
        <Avatar color="#3d7fd1" size={72} mood="thinking" />
        <h1 className="mt-3 text-2xl font-black">Friends need an account</h1>
        <p className="mt-1 font-bold text-[var(--ink-2)]">Sign in to add friends and race them on the Friends board.</p>
        <Link href="/login" className="clay-tint tint-accent clay-focus mt-5 rounded-full px-6 py-3 font-black">
          Sign in
        </Link>
      </div>
    );
  }

  const known = new Set([...(lists?.friends ?? []), ...(lists?.incoming ?? []), ...(lists?.outgoing ?? [])].map((p) => p.id));

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-10">
      <div className="px-1">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Friends</h1>
        <p className="mt-1 text-sm font-bold text-[var(--ink-2)]">Add friends by their @handle or the friend code on their passport, then race them on the Friends board.</p>
      </div>

      {/* your handle */}
      <section className="clay flex flex-wrap items-center gap-3 p-4" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">Your handle</p>
          {editing ? (
            <form
              className="mt-1 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await updateAccount({ handle });
                setNote(r.ok ? { text: `You are now @${r.user.handle}`, tone: 'good' } : { text: r.error, tone: 'bad' });
                if (r.ok) setEditing(false);
              }}
            >
              <label className="clay-well flex h-10 flex-1 items-center rounded-full px-3 font-black">
                @<input value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))} className="w-full bg-transparent outline-none" aria-label="New handle" />
              </label>
              <button type="submit" className={`${small} clay-tint tint-accent h-10 px-4`}>
                Save
              </button>
            </form>
          ) : (
            <p className="text-2xl font-black">@{me.handle}</p>
          )}
        </div>
        {!editing && (
          <div className="flex gap-2">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`@${me.handle}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  /* clipboard blocked */
                }
              }}
              className={`${small} clay clay-interactive`}
              data-elev="1"
            >
              {copied ? 'Copied ✓' : 'Copy'}
            </button>
            <button onClick={() => setEditing(true)} className={`${small} clay clay-interactive`} data-elev="1">
              Change
            </button>
          </div>
        )}
      </section>

      {/* find people */}
      <section className="clay p-4" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
        <p className="mb-2 font-black">Add a friend</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const h = q.trim().replace(/^@/, '');
            if (h) void add(h);
          }}
        >
          <label className="clay-well flex h-11 flex-1 items-center rounded-full px-4">
"            <span className="sr-only">Their handle or friend code</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="@handle or friend code (e.g. ZT2415613)" autoComplete="off" spellCheck={false} className="w-full bg-transparent font-bold outline-none placeholder:text-[var(--ink-3)]" />
          </label>
          <button type="submit" className="clay-tint tint-accent clay-focus h-11 rounded-full px-5 font-black">
            Add
          </button>
        </form>
        {found.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {found.map((p) => (
              <PersonRow key={p.id} p={p}>
                {known.has(p.id) ? (
                  <span className="px-2 text-xs font-black text-[var(--ink-3)]">Added</span>
                ) : (
                  <button onClick={() => add(p.handle)} className={`${small} clay-tint tint-accent`}>
                    Add
                  </button>
                )}
              </PersonRow>
            ))}
          </ul>
        )}
        <AnimatePresence>
          {note && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 text-sm font-black" role="status" style={{ color: note.tone === 'good' ? 'var(--c4)' : 'var(--bad)' }}>
              {note.text}
            </motion.p>
          )}
        </AnimatePresence>
      </section>

      {!!lists?.incoming.length && (
        <section className="clay p-4" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
          <p className="mb-2 font-black">Requests for you · {lists.incoming.length}</p>
          <ul className="space-y-1.5">
            <AnimatePresence initial={false}>
              {lists.incoming.map((p) => (
                <PersonRow key={p.id} p={p}>
                  <button onClick={() => respond(p.id, true)} className={`${small} clay-tint tint-accent`}>
                    Accept
                  </button>
                  <button onClick={() => respond(p.id, false)} className={`${small} clay clay-interactive`} data-elev="1">
                    Decline
                  </button>
                </PersonRow>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <section className="clay p-4" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
        <div className="mb-2 flex items-baseline justify-between">
          <p className="font-black">Your friends · {lists?.friends.length ?? 0}</p>
          <Link href="/leaderboard" className="text-xs font-black text-[var(--ink-3)] hover:text-[var(--ink)]">
            Friends board →
          </Link>
        </div>
        {lists && lists.friends.length === 0 ? (
          <p className="text-sm font-bold text-[var(--ink-3)]">No friends yet. Share your handle, or add someone above.</p>
        ) : (
          <ul className="space-y-1.5">
            <AnimatePresence initial={false}>
              {(lists?.friends ?? []).map((p) => (
                <PersonRow key={p.id} p={p}>
                  <button onClick={() => remove(p.id, `Removed @${p.handle}`)} className={`${small} text-[var(--ink-3)] hover:text-[var(--bad)]`}>
                    Remove
                  </button>
                </PersonRow>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>

      {!!lists?.outgoing.length && (
        <section className="clay p-4" data-elev="1" style={{ borderRadius: 'var(--radius-lg)' }}>
          <p className="mb-2 font-black text-[var(--ink-2)]">Waiting for them · {lists.outgoing.length}</p>
          <ul className="space-y-1.5">
            {lists.outgoing.map((p) => (
              <PersonRow key={p.id} p={p}>
                <button onClick={() => remove(p.id, 'Request cancelled')} className={`${small} text-[var(--ink-3)] hover:text-[var(--bad)]`}>
                  Cancel
                </button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
