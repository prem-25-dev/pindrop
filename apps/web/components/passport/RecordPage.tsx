'use client';
import { useMemo } from 'react';
import type { CountryIndexItem } from '@/lib/countries';
import { readDaily, streakOf } from '@/lib/daily';
import { GAMES, type GameId } from '@/lib/games';
import type { GameRecord } from '@/lib/history';
import { today, type Stamp } from '@/lib/passport';
import { isWin, placeIn } from '@/lib/progress';
import { readNameAllBest } from '@/lib/nameAll';
import { useWallet } from '@/lib/wallet';
import { Paper } from './Book';

const INK = '#6a1b29';
const LABEL = '#8a7350';
const CONTINENTS = ['Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];

function Big({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 rounded-xl px-2 py-1" style={{ background: 'rgba(255,255,255,.4)', boxShadow: 'inset 1px 1px 2px rgba(255,255,255,.8), inset -1px -1px 3px rgba(150,115,60,.18)' }}>
      <p className="truncate text-[8px] font-extrabold uppercase tracking-wider" style={{ color: LABEL }}>
        {label}
      </p>
      <p className="truncate text-[15px] font-black leading-tight tabular-nums text-[#2a2418]">{value}</p>
      {sub && <p className="truncate text-[9px] font-bold" style={{ color: LABEL }}>{sub}</p>}
    </div>
  );
}

/** Travel record: everything you have done, in numbers */
export function RecordPage({ games, stamps, byCode, n }: { games: GameRecord[]; stamps: Stamp[]; byCode: Map<string, CountryIndexItem>; n?: number }) {
  const earned = useWallet((s) => s.ledger.filter((e) => e.amount > 0).reduce((t, e) => t + e.amount, 0));
  const r = useMemo(() => {
    const mine = games.map((g) => ({ g, me: g.players.find((p) => p.id === 'you') })).filter((x) => x.me);
    const points = mine.reduce((t, x) => t + x.me!.score, 0);
    const right = mine.reduce((t, x) => t + x.me!.right, 0);
    const rounds = mine.reduce((t, x) => t + x.g.rounds, 0);
    const count = new Map<GameId, number>();
    const best = new Map<GameId, number>();
    for (const { g, me } of mine) {
      count.set(g.game, (count.get(g.game) ?? 0) + 1);
      best.set(g.game, Math.max(best.get(g.game) ?? 0, me!.score));
    }
    const fav = [...count].sort((a, b) => b[1] - a[1])[0];
    const days = new Set(games.map((g) => g.at.slice(0, 10))).size;
    const continents = new Set(stamps.map((s) => byCode.get(s.code)?.region).filter(Boolean));
    const versusBots = games.filter((g) => g.players.length > 1);
    const places = versusBots.map(placeIn).filter((p): p is number => p != null);
    const pct = (k: number) => (versusBots.length ? `${Math.round((k / versusBots.length) * 100)}%` : '–');
    return {
      winRate: pct(versusBots.filter(isWin).length),
      podiumRate: pct(places.filter((p) => p <= 3).length),
      avgPlace: places.length ? (places.reduce((t, p) => t + p, 0) / places.length).toFixed(1) : '–',
      played: games.length,
      points,
      accuracy: rounds ? Math.round((right / rounds) * 100) : null,
      right,
      fav: fav ? GAMES[fav[0]]?.title ?? fav[0] : null,
      best,
      days,
      continents,
      wins: versusBots.filter(isWin).length,
      versus: versusBots.length,
      streak: streakOf(readDaily(), today()),
    };
  }, [games, stamps, byCode]);
  const nameAll = readNameAllBest();

  return (
    <Paper n={n}>
      <div className="flex h-full flex-col pb-7 pl-[7%] pr-[11%] pt-[6%]">
        <p className="text-[10px] font-black tracking-[.3em]" style={{ color: INK }}>
          TRAVEL RECORD
        </p>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Big label="Games played" value={r.played.toLocaleString('en')} sub={r.days ? `on ${r.days} ${r.days === 1 ? 'day' : 'days'}` : undefined} />
          <Big label="Points" value={r.points.toLocaleString('en')} />
          <Big label="Accuracy" value={r.accuracy != null ? `${r.accuracy}%` : '–'} sub={`${r.right.toLocaleString('en')} right`} />
          <Big label="Win rate" value={r.winRate} sub={r.versus ? `${r.wins} of ${r.versus} vs others` : 'play against bots'} />
          <Big label="Podium rate" value={r.podiumRate} sub="top 3 finishes" />
          <Big label="Average place" value={r.avgPlace} sub={r.versus ? `over ${r.versus} games` : undefined} />
          <Big label="Daily streak" value={`${r.streak} ${r.streak === 1 ? 'day' : 'days'}`} />
          <Big label="Coins earned" value={earned.toLocaleString('en')} />
        </div>

        <p className="mt-2 text-[8px] font-extrabold uppercase tracking-wider" style={{ color: LABEL }}>
          Best scores
        </p>
        <ul className="mt-1 space-y-0.5 text-[11px] font-black text-[#2a2418]">
          {(['guess-flag', 'pin-drop', 'find-region', 'silhouette'] as GameId[]).map((id) => (
            <li key={id} className="flex justify-between gap-2 border-b border-dotted pb-0.5" style={{ borderColor: 'rgba(138,115,80,.35)' }}>
              <span className="truncate">{GAMES[id].title}</span>
              <span className="tabular-nums">{r.best.has(id) ? r.best.get(id)!.toLocaleString('en') : '–'}</span>
            </li>
          ))}
          <li className="flex justify-between gap-2 border-b border-dotted pb-0.5" style={{ borderColor: 'rgba(138,115,80,.35)' }}>
            <span className="truncate">Name Them All</span>
            <span className="tabular-nums">{nameAll ? `${nameAll.found} / ${nameAll.total}` : '–'}</span>
          </li>
        </ul>

        <p className="mt-2 text-[8px] font-extrabold uppercase tracking-wider" style={{ color: LABEL }}>
          Continents stamped · {r.continents.size} of {CONTINENTS.length}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {CONTINENTS.map((c) => (
            <span key={c} className="rounded-full px-2 py-0.5 text-[10px] font-black" style={r.continents.has(c) ? { background: INK, color: '#fff7e8' } : { background: 'rgba(138,115,80,.15)', color: LABEL }}>
              {c}
            </span>
          ))}
        </div>
        {r.fav && (
          <p className="mt-auto text-[11px] font-bold italic" style={{ color: LABEL }}>
            Favourite game: <span className="not-italic font-black text-[#2a2418]">{r.fav}</span>
          </p>
        )}
      </div>
    </Paper>
  );
}
