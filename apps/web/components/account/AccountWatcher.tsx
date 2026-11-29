'use client';
import { AnimatePresence, motion } from 'motion/react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { initAccount, useAccount } from '@/lib/account';
import { useWallet } from '@/lib/wallet';

export const BIRTHDAY_COINS = 250;

/** month and day of a YYYY-MM-DD birthday match today, on this device's clock */
export function isBirthday(birthday: string | null | undefined, now = new Date()) {
  if (!birthday) return false;
  const [, m, d] = birthday.split('-').map(Number);
  // 29 February birthdays are celebrated on 28 February in other years
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  if (m === 2 && d === 29 && !leap(now.getFullYear())) return now.getMonth() === 1 && now.getDate() === 28;
  return now.getMonth() + 1 === m && now.getDate() === d;
}

/**
 * Account housekeeping on every page:
 *  - a new account goes to the profile setup until it is done
 *  - on your birthday: a greeting and a coin gift, once a year
 */
export function AccountWatcher() {
  const router = useRouter();
  const path = usePathname();
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const [party, setParty] = useState(false);

  useEffect(() => {
    void initAccount();
  }, []);

  useEffect(() => {
    if (status === 'signed-in' && user && !user.onboarded && path !== '/welcome') router.replace('/welcome');
  }, [status, user, path, router]);

  useEffect(() => {
    if (status !== 'signed-in' || !user?.onboarded || !isBirthday(user.birthday)) return;
    const year = new Date().getFullYear();
    // the ledger id makes the gift once a year, on any device
    const gave = useWallet.getState().earn(`birthday-${year}`, BIRTHDAY_COINS, 'Happy birthday!');
    let shown = false;
    try {
      shown = localStorage.getItem('pinpoint-birthday') === String(year);
      localStorage.setItem('pinpoint-birthday', String(year));
    } catch {
      /* storage blocked */
    }
    if (gave || !shown) setParty(true);
  }, [status, user]);

  return (
    <AnimatePresence>
      {party && user && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setParty(false)}>
          <motion.div
            role="dialog"
            aria-label="Happy birthday"
            className="clay w-full max-w-sm p-7 text-center"
            data-elev="4"
            style={{ borderRadius: 'var(--radius-lg)' }}
            initial={{ scale: 0.8, rotate: -4 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-6xl" aria-hidden>
              🎂
            </p>
            <h2 className="mt-3 text-3xl font-black tracking-tight">Happy birthday, {user.name}!</h2>
            <p className="mt-2 font-bold text-[var(--ink-2)]">Everyone at Pinpoint wishes you a wonderful year of travels. Here are {BIRTHDAY_COINS} coins to spend in the shop.</p>
            <button onClick={() => setParty(false)} className="clay-tint tint-accent clay-focus mt-5 h-12 w-full rounded-full font-black">
              Thank you!
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
