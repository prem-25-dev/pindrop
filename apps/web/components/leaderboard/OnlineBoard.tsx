'use client';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { accountCall, useAccount } from '@/lib/account';
import { useCountries } from '@/lib/countries';
import type { GameId } from '@/lib/games';
import type { Period } from '@/lib/history';
import { Avatar } from '../game/Avatar';

export type OnlineScope = 'global' | 'country' | 'friends';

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
interface Row {
  rank: number;
  player: Player;
  points: number;
  best: number;
  games: number;
}
interface Board {
  rows: Row[];
  me: Row | null;
  total: number;
  country?: string | null;
  needsHome?: boolean;
}

const MEDALS = ['#f2c14e', '#b9c3cf', '#d99a6c'];

function PlayerRow({ r, me, i }: { r: Row; me: boolean; i: number }) {
  const list = useCountries();
  const home = r.player.home ? list?.find((c) => c.code === r.player.home) : undefined;
  return (
    <motion.li
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(0.02 * i, 0.4) }}
      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${me || r.rank <= 3 ? 'clay' : ''}`}
      data-elev={me ? '2' : r.rank <= 3 ? '1' : undefined}
      style={me ? { boxShadow: '0 0 0 2px var(--accent)' } : r.rank > 3 ? { background: 'color-mix(in oklab, var(--surface) 82%, transparent)' } : undefined}
    >
      <span
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black tabular-nums"
        style={r.rank <= 3 ? { background: MEDALS[r.rank - 1], color: '#2a2418', boxShadow: 'inset 2px 2px 3px rgba(255,255,255,.6), inset -2px -3px 4px rgba(0,0,0,.18)' } : { color: 'var(--ink-3)' }}
      >
        {r.rank}
      </span>
      <Avatar color={r.player.color} size={36} mood={r.rank === 1 ? 'happy' : 'idle'} hat={r.player.hat} glasses={r.player.glasses} eyes={r.player.eyes} mouth={r.player.mouth} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-black">
          {r.player.name}
          {me && <span className="ml-1.5 text-[10px] font-extrabold uppercase text-[var(--accent)]">you</span>}
        </p>
        <p className="flex items-center gap-1.5 truncate text-[11px] font-bold text-[var(--ink-3)]">
          {home && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={home.flagSquare} alt={home.name} className="h-3.5 w-3.5 rounded-full object-cover" />
          )}
          @{r.player.handle}
          {r.player.title && <span className="truncate">· {r.player.title}</span>}
          <span>· {r.games} {r.games === 1 ? 'game' : 'games'}</span>
        </p>
      </div>
      <span className="text-right">
        <span className="block font-black tabular-nums leading-tight">{r.points.toLocaleString('en')}</span>
        <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">points</span>
      </span>
    </motion.li>
  );
}

/** a board from the server: best score per player for these settings */
export function OnlineBoard({ scope, game, period }: { scope: OnlineScope; game: GameId | 'all'; period: Period }) {
  const status = useAccount((s) => s.status);
  const me = useAccount((s) => s.user);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'loading' || (scope !== 'global' && status !== 'signed-in')) return;
    let gone = false;
    setBoard(null);
    setError(null);
    const q = new URLSearchParams({ scope, game, period });
    void accountCall<Board>(`/api/leaderboard?${q}`).then((r) => {
      if (gone) return;
      if (r.ok) setBoard(r);
      else setError(r.error);
    });
    return () => {
      gone = true;
    };
  }, [scope, game, period, status]);

  const card = (children: React.ReactNode) => (
    <div className="clay flex flex-col items-center px-6 py-10 text-center" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
      {children}
    </div>
  );

  if (scope !== 'global' && status !== 'signed-in') {
    return card(
      <>
        <Avatar color="#3d7fd1" size={64} mood="thinking" />
        <p className="mt-3 text-xl font-black">{scope === 'friends' ? 'See how your friends do' : 'See the best in your country'}</p>
        <p className="mt-1 max-w-sm text-sm font-bold text-[var(--ink-2)]">Sign in and your games count on the online boards. Everything on this device comes with you.</p>
        <Link href="/login" className="clay-tint tint-accent clay-focus mt-5 rounded-full px-6 py-3 font-black">
          Sign in
        </Link>
      </>,
    );
  }
  if (error) return card(<p className="font-bold text-[var(--bad)]">{error}</p>);
  if (!board) return card(<p className="font-bold text-[var(--ink-3)]">Loading the board…</p>);
  if (board.needsHome) {
    return card(
      <>
        <p className="text-xl font-black">Pick your home country</p>
        <p className="mt-1 max-w-sm text-sm font-bold text-[var(--ink-2)]">Add it to your profile and this board shows the best players from there.</p>
        <Link href="/welcome" className="clay-tint tint-accent clay-focus mt-5 rounded-full px-6 py-3 font-black">
          Edit your profile
        </Link>
      </>,
    );
  }
  if (!board.rows.length) {
    return card(
      <>
        <Avatar color="#8e6cf0" size={64} mood="thinking" />
        <p className="mt-3 text-xl font-black">Nobody here yet</p>
        <p className="mt-1 max-w-sm text-sm font-bold text-[var(--ink-2)]">
          {scope === 'friends' ? 'Add friends, or play a game first to open the board.' : 'Be the first: finish a game while signed in.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href={game === 'all' ? '/play' : `/play/${game}`} className="clay-tint tint-accent clay-focus rounded-full px-6 py-3 font-black">
            Play now
          </Link>
          {scope === 'friends' && (
            <Link href="/friends" className="clay clay-interactive clay-focus rounded-full px-6 py-3 font-black" data-elev="1">
              Find friends
            </Link>
          )}
        </div>
      </>,
    );
  }

  const meOnPage = board.me && board.rows.slice(0, 25).some((r) => r.player.id === board.me!.player.id);
  return (
    <div>
      <p className="mb-2 px-1 text-xs font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
        {board.total} {board.total === 1 ? 'player' : 'players'}
        {scope === 'country' && board.country ? ` from ${board.country}` : ''}
        {board.me ? ` · you are #${board.me.rank}` : ''}
      </p>
      <ol className="space-y-2">
        {board.rows.slice(0, 25).map((r, i) => (
          <PlayerRow key={r.player.id} r={r} me={r.player.id === me?.id} i={i} />
        ))}
      </ol>
      {board.me && !meOnPage && (
        <>
          <p className="my-2 text-center text-sm font-black text-[var(--ink-3)]">…</p>
          <ol>
            <PlayerRow r={board.me} me i={0} />
          </ol>
        </>
      )}
      {scope === 'friends' && (
        <Link href="/friends" className="clay clay-interactive clay-focus mt-4 inline-flex rounded-full px-5 py-2 text-sm font-black" data-elev="1">
          Manage friends
        </Link>
      )}
    </div>
  );
}
