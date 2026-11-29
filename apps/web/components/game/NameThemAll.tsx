'use client';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClayIcon } from '@pinpoint/ui';
import { judge, normalize } from '@pinpoint/game';
import { useCountries, type CountryIndexItem } from '@/lib/countries';
import { useFocusMode } from '@/lib/focus';
import { loadWorldShapes, type WorldShapes } from '@/lib/geo';
import { readNameAllBest, saveNameAll } from '@/lib/nameAll';
import { SCOPES, inScope } from '@/lib/scopes';
import { play } from '@/lib/sound';
import { useWallet } from '@/lib/wallet';
import { Confetti } from './shared';

type Phase = 'setup' | 'play' | 'over';
const TIMES = [5, 10, 15, 0] as const;
const timeLabel = (m: number) => (m ? `${m} min` : 'No limit');

/** a colour per continent, like the home page map */
const tone = (c: CountryIndexItem) =>
  c.region === 'Africa' ? 'var(--land-af)'
  : c.region === 'Europe' ? 'var(--land-eu)'
  : c.region === 'Asia' ? 'var(--land-as)'
  : c.region === 'Oceania' ? 'var(--land-oc)'
  : c.subregion === 'South America' ? 'var(--land-sa)'
  : 'var(--land-na)';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** the map: found countries in colour, the rest blank; after the game the missed ones in red */
function FillMap({ world, pool, scope, found, over, flash }: { world: WorldShapes; pool: CountryIndexItem[]; scope: string; found: Set<string>; over: boolean; flash: string | null }) {
  const inPlay = useMemo(() => new Map(pool.map((c) => [c.code, c])), [pool]);
  // frame the region from its lon/lat box (country boxes would stretch across the date line)
  const view = useMemo(() => {
    const v = SCOPES.find((s) => s.id === scope)?.view;
    const a = v && world.projection([v[0][0], v[1][1]]);
    const b = v && world.projection([v[1][0], v[0][1]]);
    if (!a || !b) return `0 0 ${world.w} ${world.h}`;
    const pad = Math.max(b[0] - a[0], b[1] - a[1]) * 0.04;
    return `${a[0] - pad} ${a[1] - pad} ${b[0] - a[0] + pad * 2} ${b[1] - a[1] + pad * 2}`;
  }, [world, scope]);
  return (
    <svg viewBox={view} className="block h-full w-full" role="img" aria-label={`Map: ${found.size} of ${pool.length} named`}>
      {world.shapes.map((s) => {
        const c = inPlay.get(s.code);
        const got = found.has(s.code);
        // still to find: a clear pale land colour; outside the region: faint
        const fill = !c ? 'color-mix(in oklab, var(--ink) 5%, transparent)' : got ? tone(c) : over ? '#e2604a' : 'color-mix(in oklab, var(--ink) 30%, var(--surface))';
        return <path key={s.code} d={s.d} fill={fill} stroke="var(--surface)" strokeWidth={0.6} opacity={over && c && !got ? 0.85 : 1} className={flash === s.code ? 'name-all-pop' : undefined} style={{ transformOrigin: `${s.center[0]}px ${s.center[1]}px`, transformBox: 'view-box' }} />;
      })}
    </svg>
  );
}

/**
 * Name Them All: type every country you can before the clock runs out. Each one you name fills in
 * on the map; typing the exact name counts at once, Enter also takes small typos.
 */
export function NameThemAll() {
  const all = useCountries();
  const [world, setWorld] = useState<WorldShapes | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scope, setScope] = useState('world');
  const [minutes, setMinutes] = useState<number>(15);
  const [found, setFound] = useState<Set<string>>(new Set());
  const [order, setOrder] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [endedAt, setEndedAt] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [miss, setMiss] = useState(false);
  const [best, setBest] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const setFocus = useFocusMode((s) => s.setFocus);

  useEffect(() => {
    loadWorldShapes().then(setWorld).catch(() => {});
  }, []);
  useEffect(() => {
    setFocus(phase === 'play');
    return () => setFocus(false);
  }, [phase, setFocus]);

  const pool = useMemo(() => (all ?? []).filter((c) => c.un195 && inScope(c, scope)).sort((a, b) => a.name.localeCompare(b.name)), [all, scope]);
  // every name we know, normalised, for instant matches while typing
  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of pool) for (const a of [c.name, c.official, ...c.aliases]) if (a) m.set(normalize(a), c.code);
    return m;
  }, [pool]);
  const byCode = useMemo(() => new Map(pool.map((c) => [c.code, c])), [pool]);

  const limit = minutes * 60;
  const elapsed = Math.max(0, ((phase === 'over' ? endedAt : now) - startedAt) / 1000);
  const left = limit ? Math.max(0, limit - elapsed) : null;

  // the clock
  useEffect(() => {
    if (phase !== 'play') return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => {
    if (phase === 'play' && left === 0) finish(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, phase]);

  const start = () => {
    setFound(new Set());
    setOrder([]);
    setText('');
    setBest(false);
    setStartedAt(Date.now());
    setNow(Date.now());
    setPhase('play');
    setTimeout(() => input.current?.focus(), 50);
  };

  function finish(got: Set<string>) {
    const end = Date.now();
    setEndedAt(end);
    setPhase('over');
    const complete = got.size === pool.length;
    setBest(saveNameAll({ found: got.size, total: pool.length, scope, minutes, seconds: complete ? Math.round((end - startedAt) / 1000) : null }));
    if (got.size) useWallet.getState().earn(`name-all-${end}`, Math.max(1, Math.round(got.size / 2)), 'Name Them All');
    play(complete ? 'win' : 'pop');
  }

  const take = (code: string) => {
    if (found.has(code)) return false;
    const next = new Set(found).add(code);
    setFound(next);
    setOrder((o) => [code, ...o]);
    setText('');
    setFlash(code);
    setTimeout(() => setFlash((f) => (f === code ? null : f)), 700);
    play('right');
    if (next.size === pool.length) finish(next);
    return true;
  };

  const onType = (v: string) => {
    setText(v);
    setMiss(false);
    const code = names.get(normalize(v));
    if (code && !found.has(code)) take(code);
  };

  const onEnter = () => {
    const q = text.trim();
    if (!q) return;
    const exact = names.get(normalize(q));
    if (exact) {
      if (found.has(exact)) {
        setMiss(true);
        return;
      }
      take(exact);
      return;
    }
    // small typos: the first country still to find that the answer matches
    const hit = pool.find((c) => !found.has(c.code) && judge(q, c, pool, 'navigator').correct);
    if (hit) take(hit.code);
    else {
      setMiss(true);
      play('wrong');
    }
  };

  const regions = useMemo(() => {
    const out = new Map<string, CountryIndexItem[]>();
    for (const c of pool) {
      const r = c.region === 'Americas' ? (c.subregion === 'South America' ? 'South America' : 'North America') : c.region;
      out.set(r, [...(out.get(r) ?? []), c]);
    }
    return [...out].sort((a, b) => a[0].localeCompare(b[0]));
  }, [pool]);

  if (!all || !world) {
    return <p className="pt-16 text-center font-bold text-[var(--ink-3)]">Loading the map…</p>;
  }

  const prev = readNameAllBest(scope);

  if (phase === 'setup') {
    return (
      <div className="mx-auto max-w-2xl space-y-5 pb-10 pt-2">
        <div className="clay flex items-center gap-4 p-6" data-elev="3" style={{ borderRadius: 'var(--radius-lg)' }}>
          <ClayIcon name="trophy" size={64} />
          <div>
            <h1 className="text-3xl font-black tracking-tight">Name Them All</h1>
            <p className="font-bold text-[var(--ink-2)]">Type every country you can think of. Each one fills in on the map. No hints, no choices.</p>
          </div>
        </div>
        <div className="clay space-y-4 p-6" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">Region</p>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Region">
              {SCOPES.map((s) => (
                <button key={s.id} role="radio" aria-checked={scope === s.id} onClick={() => setScope(s.id)} className={`clay-focus rounded-full px-4 py-2 text-sm font-extrabold ${scope === s.id ? 'clay-tint tint-accent' : 'clay clay-interactive text-[var(--ink-2)]'}`} data-elev="1">
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">Time</p>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Time">
              {TIMES.map((t) => (
                <button key={t} role="radio" aria-checked={minutes === t} onClick={() => setMinutes(t)} className={`clay-focus rounded-full px-4 py-2 text-sm font-extrabold ${minutes === t ? 'clay-tint tint-accent' : 'clay clay-interactive text-[var(--ink-2)]'}`} data-elev="1">
                  {timeLabel(t)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
            <p className="text-sm font-bold text-[var(--ink-2)]">
              {pool.length} countries{prev ? ` · your best: ${prev.found} / ${prev.total}` : ''}
            </p>
            <button onClick={start} className="clay-tint tint-accent clay-focus h-12 rounded-full px-8 text-base font-black">
              Start
            </button>
          </div>
        </div>
      </div>
    );
  }

  const over = phase === 'over';
  const pct = Math.round((found.size / pool.length) * 100);

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-10">
      {over && found.size === pool.length && <Confetti fire={endedAt} />}
      {/* status bar */}
      <div className="clay flex flex-wrap items-center gap-3 p-3 sm:p-4" data-elev="3" style={{ borderRadius: 'var(--radius-lg)' }}>
        <div className="min-w-[110px]">
          <p className="text-3xl font-black tabular-nums leading-none">
            {found.size}
            <span className="text-lg text-[var(--ink-3)]"> / {pool.length}</span>
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--ink)_8%,transparent)]">
            <motion.div className="h-full rounded-full" style={{ background: 'linear-gradient(90deg, var(--accent), var(--c3))' }} animate={{ width: `${pct}%` }} />
          </div>
        </div>
        {!over ? (
          <form
            className="flex min-w-[220px] flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onEnter();
            }}
          >
            <input
              ref={input}
              value={text}
              onChange={(e) => onType(e.target.value)}
              placeholder="Type a country…"
              aria-label="Type a country"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className={`clay-well h-12 min-w-0 flex-1 rounded-full px-5 text-lg font-bold outline-none ${miss ? 'name-all-shake' : ''}`}
              style={miss ? { boxShadow: '0 0 0 2px var(--bad)' } : undefined}
            />
          </form>
        ) : (
          <p className="flex-1 text-lg font-black">
            {found.size === pool.length ? `Every country, in ${clock(elapsed)}! 🎉` : `${pct}% named${left === 0 ? ', time is up' : ''}.`}
            {best && <span className="ml-2 rounded-full px-2.5 py-0.5 text-xs font-black text-white" style={{ background: 'var(--accent)' }}>New best</span>}
          </p>
        )}
        <p className="font-mono text-2xl font-black tabular-nums" aria-label="Time">
          {left != null ? clock(left) : clock(elapsed)}
        </p>
        {!over ? (
          <button onClick={() => finish(found)} className="clay clay-interactive clay-focus rounded-full px-4 py-2 text-sm font-black" data-elev="1">
            Give up
          </button>
        ) : (
          <div className="flex gap-2">
            <button onClick={start} className="clay-tint tint-accent clay-focus rounded-full px-5 py-2 text-sm font-black">
              Play again
            </button>
            <button onClick={() => setPhase('setup')} className="clay clay-interactive clay-focus rounded-full px-4 py-2 text-sm font-black" data-elev="1">
              Change
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="clay overflow-hidden p-2" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
          <div className="aspect-[16/10] w-full">
            <FillMap world={world} pool={pool} scope={scope} found={found} over={over} flash={flash} />
          </div>
          <AnimatePresence>
            {!over && order[0] && (
              <motion.p key={order[0]} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-3 pb-1 pt-2 text-sm font-black text-[var(--ink-2)]">
                ✓ {byCode.get(order[0])?.name}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* the list: blanks to fill, by continent (small countries you cannot see on the map count too) */}
        <div className="clay max-h-[70vh] space-y-4 overflow-y-auto p-4" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
          {regions.map(([region, list]) => {
            const got = list.filter((c) => found.has(c.code)).length;
            return (
              <section key={region}>
                <p className="flex justify-between text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                  <span>{region}</span>
                  <span className="tabular-nums">
                    {got} / {list.length}
                  </span>
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1">
                  {list.map((c) => {
                    const g = found.has(c.code);
                    return (
                      <li
                        key={c.code}
                        className="rounded-lg px-1.5 py-0.5 text-[11px] font-extrabold"
                        style={g ? { background: `color-mix(in oklab, ${tone(c)} 22%, transparent)` } : over ? { color: '#c2412f', background: 'color-mix(in oklab, #e2604a 12%, transparent)' } : { color: 'transparent', background: 'color-mix(in oklab, var(--ink) 7%, transparent)', minWidth: `${Math.min(9, Math.max(3, c.name.length * 0.6))}ch` }}
                        aria-label={g || over ? c.name : 'not named yet'}
                      >
                        {g || over ? c.name : '·'}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      {over && (
        <p className="text-center text-sm font-bold text-[var(--ink-3)]">
          Missed ones are in red. <Link href="/explore" className="underline underline-offset-2">Explore them on the map</Link>
        </p>
      )}
    </div>
  );
}
