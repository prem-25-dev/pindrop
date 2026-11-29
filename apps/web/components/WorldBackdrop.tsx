'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

type Continent = { id: 'na' | 'sa' | 'eu' | 'af' | 'as' | 'oc'; name: string; d: string };
type World = { w: number; h: number; continents: Continent[] };

let cache: Promise<World> | null = null;
const loadWorld = () =>
  (cache ??= fetch('/data/manifest.json')
    .then((r) => r.json())
    .then((m: { version: string }) => fetch(`/data/${m.version}/world-continents.json`))
    .then((r) => r.json()));

/** Inner-shadow + cast-shadow filter shared by the continents (raised) and the sea plate (sunken). */
function ClayFilter({ id, raised }: { id: string; raised: boolean }) {
  // raised: shade bottom-right, light top-left, cast shadow below. sunken: the reverse, no cast shadow.
  const s = raised ? 1 : -1;
  return (
    <filter id={id} x="-5%" y="-5%" width="110%" height="118%" colorInterpolationFilters="sRGB">
      <feComponentTransfer in="SourceAlpha" result="inv">
        <feFuncA type="table" tableValues="1 0" />
      </feComponentTransfer>
      <feGaussianBlur in="inv" stdDeviation={raised ? 2.4 : 4} result="blur" />
      <feOffset in="blur" dx={-2.2 * s} dy={-2.6 * s} result="dk" />
      <feFlood style={{ floodColor: raised ? 'var(--land-lo)' : 'var(--clay-lo)' }} />
      <feComposite in2="dk" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="shadeDark" />
      <feOffset in="blur" dx={1.8 * s} dy={2.2 * s} result="lt" />
      <feFlood style={{ floodColor: raised ? 'var(--land-hi)' : 'var(--clay-hi)' }} />
      <feComposite in2="lt" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="shadeLight" />
      {raised ? (
        <>
          <feGaussianBlur in="SourceAlpha" stdDeviation="5" result="castBlur" />
          <feOffset in="castBlur" dx="0" dy="7" result="castOff" />
          <feFlood style={{ floodColor: 'var(--clay-drop)' }} />
          <feComposite in2="castOff" operator="in" result="cast" />
        </>
      ) : null}
      <feMerge>
        {raised && <feMergeNode in="cast" />}
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="shadeDark" />
        <feMergeNode in="shadeLight" />
      </feMerge>
    </filter>
  );
}

/**
 * The wallpaper's world map (Miller cylindrical: straight meridians, nothing slanted at the edges):
 * six raised clay continents, each in its own colour. It stays still (it only fades in once):
 * a background that moves with the pointer is distracting. Purely decorative.
 */
export function WorldBackdrop() {
  const [world, setWorld] = useState<World | null>(null);

  useEffect(() => {
    let alive = true;
    loadWorld()
      .then((w) => alive && setWorld(w))
      .catch(() => {
        cache = null;
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!world) return null;
  const { w, h, continents } = world;
  const viewBox = `0 0 ${w} ${h}`;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[-1] flex items-center justify-center overflow-hidden">
      {/* 90% of the viewport width on tablet/desktop; zoomed in on phones so the land stays readable */}
      <div
        className="relative w-[240vw] max-w-none shrink-0 translate-x-[6%] -translate-y-[22vh] sm:w-[90vw] sm:translate-x-0 sm:translate-y-[2vh]"
        style={{ aspectRatio: `${w} / ${h}` }}
      >
        {continents.map((c, i) => {
          const id = `land-${c.id}`;
          const color = `var(--land-${c.id})`;
          return (
            <motion.div
              key={c.id}
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, delay: 0.1 + 0.06 * i, ease: 'easeOut' }}
            >
              <svg viewBox={viewBox} className="h-full w-full" style={{ overflow: 'visible' }}>
                <defs>
                  <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={w * 0.35} y2={h}>
                    <stop offset="0" style={{ stopColor: `color-mix(in oklab, ${color}, white calc(var(--land-lift) * 100%))` }} />
                    <stop offset="0.55" style={{ stopColor: color }} />
                    <stop offset="1" style={{ stopColor: `color-mix(in oklab, ${color} 86%, black)` }} />
                  </linearGradient>
                  <ClayFilter id={`${id}-clay`} raised />
                </defs>
                <path d={c.d} fill={`url(#${id}-fill)`} filter={`url(#${id}-clay)`} />
              </svg>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
