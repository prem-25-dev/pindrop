'use client';
import { AnimatePresence, motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { ClayIcon } from '@pinpoint/ui';
import { useAccount } from '@/lib/account';
import { useWelcome } from '@/lib/welcome';
import { SignInCard } from './SignInCard';

/** pages where the welcome would get in the way */
const QUIET = ['/login', '/welcome', '/party/'];

/**
 * First visit: sign in or create an account, or carry on as a guest. Shown once per device;
 * signing in later is always one tap away in the top bar.
 */
export function WelcomeGate() {
  const path = usePathname();
  const status = useAccount((s) => s.status);
  const { seen, load, dismiss } = useWelcome();
  useEffect(load, [load]);
  useEffect(() => {
    if (status === 'signed-in' && seen === false) dismiss();
  }, [status, seen, dismiss]);

  const open = seen === false && status === 'guest' && !QUIET.some((q) => path.startsWith(q));

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/30 p-3 backdrop-blur-[2px] sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="welcome-title"
            className="clay my-auto w-full max-w-[440px] p-6 sm:p-7"
            data-elev="4"
            style={{ borderRadius: 'var(--radius-lg)' }}
            initial={{ y: 30, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          >
            <div className="mb-5 flex items-center gap-3">
              <ClayIcon name="pin" size={52} />
              <div>
                <h2 id="welcome-title" className="text-2xl font-black leading-tight tracking-tight">Welcome to Pinpoint</h2>
                <p className="text-sm font-bold text-[var(--ink-2)]">Make a free account to keep your passport, coins and scores, and to play with friends.</p>
              </div>
            </div>
            <SignInCard startMode="up" onDone={dismiss} />
            <button onClick={dismiss} className="clay-focus mt-4 w-full rounded-full py-2 text-sm font-extrabold text-[var(--ink-2)] hover:text-[var(--ink)]">
              Not now, play as a guest
            </button>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
