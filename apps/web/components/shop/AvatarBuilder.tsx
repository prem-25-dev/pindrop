'use client';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useAvatarColors, useLook } from '@/lib/look';
import { usePassport } from '@/lib/passport';
import { ITEMS } from '@/lib/shop';
import { useWallet } from '@/lib/wallet';
import { Avatar, EYE_STYLES, MOUTH_STYLES } from '../game/Avatar';

type Part = 'hat' | 'glasses' | 'eyes' | 'mouth' | 'color';
const PARTS: { id: Part; label: string }[] = [
  { id: 'hat', label: 'Hat' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'color', label: 'Colour' },
];

function Arrow({ dir, label, onClick }: { dir: -1 | 1; label: string; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.85, x: dir * 2 }}
      aria-label={`${dir < 0 ? 'Previous' : 'Next'} ${label.toLowerCase()}`}
      title={label}
      className="clay clay-interactive clay-focus grid h-9 w-9 place-items-center rounded-full text-xl font-black leading-none text-[var(--ink-2)]"
      data-elev="1"
    >
      {dir < 0 ? '‹' : '›'}
    </motion.button>
  );
}

/**
 * Build your character like skribbl.io: arrows on both sides change the hat, glasses, eyes, mouth
 * and colour. Eyes, mouths and the starter colours are free; hats, glasses and extra colours come
 * from the shop.
 */
export function AvatarBuilder({ size = 168 }: { size?: number }) {
  const look = useLook();
  const setProfile = usePassport((s) => s.setProfile);
  const owned = useWallet((s) => s.owned);
  const equipped = useWallet((s) => s.equipped);
  const equip = useWallet((s) => s.equip);
  const colors = useAvatarColors();

  const hats = useMemo(() => [null, ...ITEMS.filter((i) => i.category === 'hat' && owned.includes(i.id)).map((i) => i.id)], [owned]);
  const glasses = useMemo(() => [null, ...ITEMS.filter((i) => i.category === 'glasses' && owned.includes(i.id)).map((i) => i.id)], [owned]);
  const moreHats = ITEMS.filter((i) => (i.category === 'hat' || i.category === 'glasses') && !owned.includes(i.id)).length;

  const step = <T,>(list: readonly T[], cur: T, d: number) => list[(Math.max(0, list.indexOf(cur)) + d + list.length) % list.length];
  const eyeIds = EYE_STYLES.map((e) => e.id as string);
  const mouthIds = MOUTH_STYLES.map((m) => m.id as string);

  const change = (part: Part, d: number) => {
    if (part === 'hat') equip('hat', step(hats, equipped.hat ?? null, d));
    if (part === 'glasses') equip('glasses', step(glasses, equipped.glasses ?? null, d));
    if (part === 'eyes') setProfile({ eyes: step(eyeIds, look.eyes ?? 'classic', d) });
    if (part === 'mouth') setProfile({ mouth: step(mouthIds, look.mouth ?? 'smile', d) });
    if (part === 'color') setProfile({ color: step(colors, look.color, d) });
  };
  const randomise = () => {
    const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
    setProfile({ eyes: pick(eyeIds), mouth: pick(mouthIds), color: pick(colors) });
    equip('hat', pick(hats));
    equip('glasses', pick(glasses));
  };

  const nameOf: Record<Part, string> = {
    hat: ITEMS.find((i) => i.id === equipped.hat)?.name ?? 'No hat',
    glasses: ITEMS.find((i) => i.id === equipped.glasses)?.name ?? 'No glasses',
    eyes: EYE_STYLES.find((e) => e.id === look.eyes)?.label ?? 'Classic',
    mouth: MOUTH_STYLES.find((m) => m.id === look.mouth)?.label ?? 'Smile',
    color: 'Colour',
  };

  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex flex-col gap-2">
          {PARTS.map((p) => (
            <Arrow key={p.id} dir={-1} label={p.label} onClick={() => change(p.id, -1)} />
          ))}
        </div>
        <motion.div key={`${look.eyes}-${look.mouth}-${look.color}-${look.hat}-${look.glasses}`} initial={{ scale: 0.9 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 14 }} className="grid place-items-center" style={{ width: size, height: size + 20, paddingTop: 20 }}>
          <Avatar color={look.color} size={size} mood="happy" hat={look.hat} glasses={look.glasses} eyes={look.eyes ?? 'classic'} mouth={look.mouth ?? 'smile'} label="Your avatar" />
        </motion.div>
        <div className="flex flex-col gap-2">
          {PARTS.map((p) => (
            <Arrow key={p.id} dir={1} label={p.label} onClick={() => change(p.id, 1)} />
          ))}
        </div>
      </div>
      <dl className="mt-3 grid w-full max-w-xs grid-cols-2 gap-x-3 gap-y-0.5 text-xs font-bold">
        {PARTS.filter((p) => p.id !== 'color').map((p) => (
          <div key={p.id} className="flex justify-between gap-2">
            <dt className="text-[var(--ink-3)]">{p.label}</dt>
            <dd className="truncate font-black">{nameOf[p.id]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={randomise} className="clay clay-interactive clay-focus rounded-full px-4 py-2 text-sm font-black" data-elev="1">
          🎲 Random
        </button>
        {moreHats > 0 && (
          <Link href="/shop?c=hat" className="clay-focus rounded-full px-3 py-2 text-xs font-black text-[var(--ink-3)] hover:text-[var(--ink)]">
            {moreHats} more hats and glasses in the shop →
          </Link>
        )}
      </div>
    </div>
  );
}
