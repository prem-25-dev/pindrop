'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAccount } from '@/lib/account';
import { useLook } from '@/lib/look';
import { Avatar } from '../game/Avatar';
import { SignInCard } from './SignInCard';

export function LoginScreen() {
  const router = useRouter();
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const look = useLook();

  // signed in: new players set up their profile first, everyone else lands on their account
  useEffect(() => {
    if (status === 'signed-in') router.replace(user?.onboarded ? '/account' : '/welcome');
  }, [status, user?.onboarded, router]);

  return (
    <div className="mx-auto grid max-w-4xl items-center gap-6 pb-10 pt-4 md:grid-cols-[1fr_minmax(0,420px)]">
      <div className="hidden flex-col items-center text-center md:flex">
        <Avatar color={look.color} size={160} mood="happy" hat={look.hat} glasses={look.glasses} eyes={look.eyes} mouth={look.mouth} />
        <h1 className="mt-4 text-3xl font-black tracking-tight">Keep your passport safe</h1>
        <p className="mt-2 max-w-xs font-bold text-[var(--ink-2)]">Sign in to keep your stamps, coins, items and stats on every device. Everything you have on this device comes with you.</p>
      </div>

      <section className="clay p-6 sm:p-7" data-elev="3" style={{ borderRadius: 'var(--radius-lg)' }}>
        <SignInCard startMode="in" />
        <p className="mt-4 text-center text-xs font-bold text-[var(--ink-3)]">
          No account needed to play. <Link href="/play" className="underline underline-offset-2">Keep playing as a guest</Link>
        </p>
      </section>
    </div>
  );
}
