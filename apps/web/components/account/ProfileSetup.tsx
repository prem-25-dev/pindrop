'use client';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ClayIcon, type ClayIconName } from '@pinpoint/ui';
import { normalize } from '@pinpoint/game';
import { accountCall, updateAccount, useAccount } from '@/lib/account';
import { useCountries } from '@/lib/countries';
import { useLook } from '@/lib/look';
import { Avatar } from '../game/Avatar';
import { flagThumb } from '../ClayFlag';
import { AvatarBuilder } from '../shop/AvatarBuilder';

const label = 'text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]';
const field = 'clay-well mt-1 h-12 w-full rounded-full px-4 font-bold outline-none';

/** where to go next, so nobody lands on a screen and wonders what to do */
const NEXT: { href: string; icon: ClayIconName; title: string; body: string }[] = [
  { href: '/play/guess-flag', icon: 'flag', title: 'Play a quick game', body: 'Guess the Flag: 10 flags, about two minutes.' },
  { href: '/party', icon: 'party', title: 'Play with friends', body: 'Open a room and share the code. Bots can join too.' },
  { href: '/explore', icon: 'explore', title: 'Explore the map', body: 'Tap any country for facts, or ask Pip about it.' },
  { href: '/passport', icon: 'passport', title: 'See your passport', body: 'Your profile, stamps, badges and stats.' },
];

/** a country picker that filters as you type */
function CountryPicker({ value, onChange }: { value: string | null; onChange: (code: string | null) => void }) {
  const countries = useCountries();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const chosen = countries?.find((c) => c.code === value);
  const matches = useMemo(() => {
    if (!countries) return [];
    const n = normalize(q);
    const all = countries.filter((c) => c.un195 || c.code === 'TW' || c.code === 'XK' || c.code === 'PS').sort((a, b) => a.name.localeCompare(b.name));
    return n ? all.filter((c) => c.aliases.some((a) => normalize(a).startsWith(n)) || normalize(c.name).includes(n)).slice(0, 8) : all.slice(0, 8);
  }, [countries, q]);

  if (chosen && !open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="clay clay-interactive clay-focus mt-1 flex h-12 w-full items-center gap-3 rounded-full pl-2 pr-4 text-left font-black" data-elev="1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={flagThumb(chosen.code)} alt="" width={40} height={30} className="h-8 w-10 rounded-lg object-cover" />
        <span className="flex-1">{chosen.name}</span>
        <span className="text-xs font-extrabold text-[var(--ink-3)]">Change</span>
      </button>
    );
  }
  return (
    <div>
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Start typing your country…"
        aria-label="Home country"
        className={field}
      />
      {open && (
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2" role="listbox" aria-label="Countries">
          {matches.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                role="option"
                aria-selected={value === c.code}
                onClick={() => {
                  onChange(c.code);
                  setOpen(false);
                  setQ('');
                }}
                className="clay clay-interactive clay-focus flex w-full items-center gap-2 rounded-2xl p-1.5 pr-3 text-left text-sm font-extrabold"
                data-elev="1"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={flagThumb(c.code)} alt="" width={32} height={24} className="h-6 w-8 rounded-md object-cover" />
                <span className="truncate">{c.name}</span>
              </button>
            </li>
          ))}
          {!matches.length && <li className="text-sm font-bold text-[var(--ink-3)]">No country by that name.</li>}
        </ul>
      )}
    </div>
  );
}

/**
 * First-time profile setup after signing in (also how you edit your profile later):
 * name, @handle, home country, birthday and a short bio. Then clear next steps.
 */
export function ProfileSetup() {
  const router = useRouter();
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const look = useLook();
  const editing = !!user?.onboarded;
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [home, setHome] = useState<string | null>(null);
  const [birthday, setBirthday] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (status === 'guest') router.replace('/login');
    if (!user || loaded) return;
    // a new player chooses everything themselves: nothing is filled in for them
    if (user.onboarded) {
      setName(user.name);
      setHandle(user.handle);
      setHome(user.home);
      setBirthday(user.birthday ?? '');
      setBio(user.bio ?? '');
    }
    setLoaded(true);
  }, [status, user, loaded, router]);

  // is the handle free? (checked a moment after you stop typing)
  const [handleState, setHandleState] = useState<'idle' | 'checking' | 'free' | 'taken' | 'invalid'>('idle');
  useEffect(() => {
    if (!handle) return setHandleState('idle');
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) return setHandleState('invalid');
    if (user?.onboarded && handle === user.handle) return setHandleState('free');
    setHandleState('checking');
    const t = setTimeout(async () => {
      const r = await accountCall<{ available: boolean; valid: boolean }>(`/api/auth/me?handle=${encodeURIComponent(handle)}`);
      setHandleState(r.ok ? (r.available ? 'free' : 'taken') : 'idle');
    }, 350);
    return () => clearTimeout(t);
  }, [handle, user?.onboarded, user?.handle]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!home) return setError('Pick your home country');
    if (!birthday) return setError('Add your birthday');
    if (handleState === 'taken') return setError(`@${handle} is taken, try another`);
    setBusy(true);
    setError(null);
    const r = await updateAccount({ name, handle, home, bio, birthday: birthday || null, onboarded: true });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (editing) router.push('/account');
    else setDone(true);
  };

  if (!user) return <p className="pt-10 text-center font-bold text-[var(--ink-3)]">One moment…</p>;

  const maxDate = new Date(Date.now() - 5 * 365.25 * 864e5).toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-2xl pb-10 pt-2">
      <AnimatePresence mode="wait">
        {!done ? (
          <motion.form key="form" onSubmit={save} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} className="clay space-y-5 p-6 sm:p-8" data-elev="3" style={{ borderRadius: 'var(--radius-lg)' }}>
            <div className="flex items-center gap-4">
              <Avatar color={look.color} size={72} mood="happy" hat={look.hat} glasses={look.glasses} eyes={look.eyes} mouth={look.mouth} />
              <div>
                <h1 className="text-3xl font-black tracking-tight">{editing ? 'Edit your profile' : 'Set up your profile'}</h1>
                <p className="font-bold text-[var(--ink-2)]">{editing ? 'This is what other players see on your passport.' : 'Pick how other players see you. Everything marked * is needed before you play.'}</p>
              </div>
            </div>

            <div className="clay-well rounded-3xl px-3 py-4">
              <p className={`${label} mb-2 text-center`}>Make your character</p>
              <AvatarBuilder size={132} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={label}>Name *</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required className={field} autoComplete="nickname" placeholder="What should we call you?" />
              </label>
              <label className="block">
                <span className={label}>Handle * (friends find you by it)</span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 mt-0.5 -translate-y-1/2 font-black text-[var(--ink-3)]">@</span>
                  <input value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} minLength={3} maxLength={20} required className={`${field} pl-8`} autoComplete="username" placeholder="flagfan_23" aria-describedby="handle-note" />
                </div>
                <span id="handle-note" className="mt-1 block px-2 text-xs font-bold" style={{ color: handleState === 'taken' || handleState === 'invalid' ? 'var(--bad)' : handleState === 'free' ? 'var(--good, #2f8f62)' : 'var(--ink-3)' }} aria-live="polite">
                  {handleState === 'checking' ? 'Checking…' : handleState === 'free' ? `@${handle} is yours` : handleState === 'taken' ? `@${handle} is taken` : handleState === 'invalid' ? '3 to 20 letters, digits or _' : 'Lowercase letters, digits and _'}
                </span>
              </label>
            </div>

            <div>
              <span className={label}>Home country *</span>
              <CountryPicker value={home} onChange={setHome} />
            </div>

            <label className="block">
              <span className={label}>Birthday * (private: only used to wish you a happy birthday)</span>
              <input type="date" value={birthday} max={maxDate} min="1906-01-01" required onChange={(e) => setBirthday(e.target.value)} className={field} />
            </label>

            <label className="block">
              <span className={label}>Bio (optional) · {160 - bio.length} left</span>
              <textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 160))} rows={2} placeholder="Flag nerd from Chennai. Ask me about Oceania." className="clay-well mt-1 w-full resize-none rounded-3xl px-4 py-3 font-bold outline-none" />
            </label>

            {error && (
              <p className="rounded-2xl px-4 py-2.5 text-sm font-bold" role="alert" style={{ background: 'color-mix(in oklab, var(--bad) 12%, transparent)', color: 'var(--bad)' }}>
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {editing && (
                <Link href="/account" className="clay-focus rounded-full px-4 py-2 font-extrabold text-[var(--ink-2)]">
                  Cancel
                </Link>
              )}
              <button type="submit" disabled={busy} className="clay-tint tint-accent clay-focus h-12 rounded-full px-8 text-base font-black disabled:opacity-60">
                {busy ? 'Saving…' : editing ? 'Save' : 'Save and continue'}
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.section key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <div className="clay flex items-center gap-4 p-6" data-elev="3" style={{ borderRadius: 'var(--radius-lg)' }}>
              <Avatar color={look.color} size={72} mood="happy" hat={look.hat} glasses={look.glasses} eyes={look.eyes} mouth={look.mouth} />
              <div>
                <h1 className="text-3xl font-black tracking-tight">You are all set, {name}!</h1>
                <p className="font-bold text-[var(--ink-2)]">Your progress now saves to your account. Pick where to start:</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {NEXT.map((n, i) => (
                <Link key={n.href} href={n.href} className={`clay clay-interactive clay-focus flex items-center gap-4 p-4 ${i === 0 ? 'ring-2 ring-[var(--accent)]' : ''}`} data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
                  <ClayIcon name={n.icon} size={56} />
                  <span>
                    <span className="block text-lg font-black leading-tight">{n.title}</span>
                    <span className="text-sm font-bold text-[var(--ink-2)]">{n.body}</span>
                  </span>
                </Link>
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
