'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import type { GameId } from '@/lib/games';
import type { Period } from '@/lib/history';
import { OnlineBoard, type OnlineScope } from './OnlineBoard';

const TABS: { id: OnlineScope; label: string }[] = [
  { id: 'global', label: 'Global' },
  { id: 'country', label: 'My country' },
  { id: 'friends', label: 'Friends' },
];
const select = 'clay clay-interactive clay-focus h-10 rounded-full pl-4 pr-8 text-sm font-extrabold outline-none';
const BOARDS: { id: GameId | 'all'; label: string }[] = [
  { id: 'all', label: 'All games' },
  { id: 'guess-flag', label: 'Guess the Flag' },
  { id: 'pin-drop', label: 'Pin Drop' },
  { id: 'find-region', label: 'Find the Region' },
  { id: 'silhouette', label: 'Silhouette' },
];
const PERIODS: { id: Period; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'week', label: 'This week' },
  { id: 'today', label: 'Today' },
];

/** The online boards: total points per player, for everyone, your country or your friends. */
export function LeaderboardScreen() {
  const [where, setWhere] = useState<OnlineScope>('global');
  const [game, setGame] = useState<GameId | 'all'>('all');
  const [period, setPeriod] = useState<Period>('all');

  return (
    <div className="mx-auto max-w-3xl pb-12">
      <div className="px-1">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Leaderboard</h1>
        <p className="mt-1 text-sm font-bold text-[var(--ink-2)]">Total points from every game you finish while signed in.</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="clay-well flex gap-1 rounded-full p-1" role="tablist" aria-label="Who to compare with">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={where === t.id} onClick={() => setWhere(t.id)} className={`clay-focus rounded-full px-3.5 py-1.5 text-sm font-black sm:px-4 ${where === t.id ? 'clay' : 'text-[var(--ink-2)]'}`} data-elev={where === t.id ? '2' : undefined}>
              {t.label}
            </button>
          ))}
        </div>
        <select aria-label="Game" value={game} onChange={(e) => setGame(e.target.value as GameId | 'all')} className={select} data-elev="1">
          {BOARDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={select} data-elev="1">
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={`${where}-${game}-${period}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.16 }} className="mt-4">
          <OnlineBoard scope={where} game={game} period={period} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
