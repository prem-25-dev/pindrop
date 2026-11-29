'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Segmented } from '@pinpoint/ui';
import type { Difficulty } from '@pinpoint/game';
import { GAMES, type GameId, type Length } from '@/lib/games';
import { useHistory, type Period } from '@/lib/history';
import { DIFFICULTIES } from '@/lib/modes';
import { OnlineBoard, type OnlineScope } from './OnlineBoard';

const TABS: { id: OnlineScope; label: string }[] = [
  { id: 'global', label: 'Global' },
  { id: 'country', label: 'My country' },
  { id: 'friends', label: 'Friends' },
];
const BOARD_GAMES: GameId[] = ['guess-flag', 'pin-drop', 'find-region', 'silhouette'];
const PERIODS: { id: Period; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'week', label: 'This week' },
  { id: 'today', label: 'Today' },
];
const lengthLabel = (l: Length) => (l === 'all' ? 'Every country' : l === 'endless' ? 'Endless' : `${l} rounds`);
const select = 'clay clay-interactive clay-focus h-10 rounded-full pl-4 pr-8 text-sm font-extrabold outline-none';

/** The online boards: best score per player, for everyone, your country or your friends. */
export function LeaderboardScreen() {
  const [mounted, setMounted] = useState(false);
  const [where, setWhere] = useState<OnlineScope>('global');
  const [game, setGame] = useState<GameId>('guess-flag');
  const [level, setLevel] = useState<Difficulty>('navigator');
  const [length, setLength] = useState<Length>(10);
  const [period, setPeriod] = useState<Period>('all');

  // open on whatever was played last
  useEffect(() => {
    setMounted(true);
    const last = useHistory.getState().games.filter((g) => BOARD_GAMES.includes(g.game)).at(-1);
    if (last) {
      setGame(last.game);
      setLevel(last.difficulty);
      setLength(last.length);
    }
  }, []);

  const pickGame = (g: GameId) => {
    setGame(g);
    if (!GAMES[g].lengths.includes(length)) setLength(GAMES[g].defaultLength);
  };

  if (!mounted) return <div className="min-h-[60vh]" />;

  return (
    <div className="mx-auto max-w-3xl pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Leaderboard</h1>
          <p className="mt-1 text-sm font-bold text-[var(--ink-2)]">Best score per player. Sign in and your games count.</p>
        </div>
        <div className="clay-well flex gap-1 rounded-full p-1" role="tablist" aria-label="Who to compare with">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={where === t.id} onClick={() => setWhere(t.id)} className={`clay-focus rounded-full px-4 py-1.5 text-sm font-black ${where === t.id ? 'clay' : 'text-[var(--ink-2)]'}`} data-elev={where === t.id ? '2' : undefined}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* one row of settings */}
      <div className="clay mt-4 flex flex-wrap items-center gap-2 p-3" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
        <select aria-label="Game" value={game} onChange={(e) => pickGame(e.target.value as GameId)} className={select} data-elev="1">
          {BOARD_GAMES.map((g) => (
            <option key={g} value={g}>
              {GAMES[g].title}
            </option>
          ))}
        </select>
        <Segmented label="Level" size="sm" value={level} onChange={(d: Difficulty) => setLevel(d)} options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.label }))} />
        <select aria-label="Length" value={String(length)} onChange={(e) => setLength(/^\d+$/.test(e.target.value) ? Number(e.target.value) : (e.target.value as Length))} className={select} data-elev="1">
          {GAMES[game].lengths.map((l) => (
            <option key={String(l)} value={String(l)}>
              {lengthLabel(l)}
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
        <motion.div key={`${where}-${game}-${level}-${String(length)}-${period}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.16 }} className="mt-4">
          <OnlineBoard scope={where} game={game} level={level} length={length} period={period} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
