'use client';
import { create } from 'zustand';
import { readDaily, type DailyRecord } from './daily';
import { useHistory, type GameRecord } from './history';
import { usePassport, type Stamp } from './passport';
import { mergeWallets, useWallet } from './wallet';

/*
 * Your account in the browser: who is signed in, and keeping this device and the account in step.
 * On sign-in the account's saved progress is merged with this device (nothing is lost on either
 * side), then every change here is saved back a moment later.
 */

export interface AccountUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  home: string | null;
  bio: string;
  /** YYYY-MM-DD, private */
  birthday: string | null;
  /** the first-time profile setup is done */
  onboarded: boolean;
  google: boolean;
  password: boolean;
  since: string;
}

interface AccountState {
  status: 'loading' | 'guest' | 'signed-in';
  user: AccountUser | null;
  providers: { google: boolean; email: boolean };
  sync: 'idle' | 'saving' | 'saved' | 'error';
  savedAt: number | null;
}

export const useAccount = create<AccountState>(() => ({ status: 'loading', user: null, providers: { google: false, email: true }, sync: 'idle', savedAt: null }));

type Res<T> = ({ ok: true } & T) | { ok: false; error: string };

async function call<T>(url: string, init?: RequestInit): Promise<Res<T>> {
  try {
    const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) }, credentials: 'same-origin' });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: body.error ?? 'Something went wrong. Try again.' };
    return { ok: true, ...body };
  } catch {
    return { ok: false, error: 'Cannot reach the server. Check your connection.' };
  }
}

/* ---------------- the profile that is saved to the account ---------------- */

interface Profile {
  v: 1;
  passport: Pick<ReturnType<typeof usePassport.getState>, 'name' | 'home' | 'color' | 'eyes' | 'mouth' | 'issued' | 'number' | 'stamps' | 'tries'>;
  history: GameRecord[];
  wallet: Pick<ReturnType<typeof useWallet.getState>, 'ledger' | 'owned' | 'equipped'>;
  daily: DailyRecord;
  palette?: string | null;
}

function snapshot(): Profile {
  const p = usePassport.getState();
  const w = useWallet.getState();
  let palette: string | null = null;
  try {
    palette = localStorage.getItem('pinpoint-palette');
  } catch {
    /* storage blocked */
  }
  return {
    v: 1,
    passport: { name: p.name, home: p.home, color: p.color, eyes: p.eyes ?? null, mouth: p.mouth ?? null, issued: p.issued, number: p.number, stamps: p.stamps, tries: p.tries },
    history: useHistory.getState().games,
    wallet: { ledger: w.ledger, owned: w.owned, equipped: w.equipped },
    daily: readDaily(),
    palette,
  };
}

const RANK: Record<Stamp['tier'], number> = { tag: 1, postage: 2, entry: 3 };

/** combine the account's copy with this device's: the best of both */
function merge(local: Profile, remote: Profile | null): Profile {
  if (!remote) return local;
  const stamps = { ...remote.passport.stamps };
  for (const [code, s] of Object.entries(local.passport.stamps)) {
    const r = stamps[code];
    if (!r || RANK[s.tier] > RANK[r.tier] || (RANK[s.tier] === RANK[r.tier] && s.score > r.score)) stamps[code] = s;
  }
  const tries = { ...remote.passport.tries };
  for (const [code, d] of Object.entries(local.passport.tries)) if (!tries[code] || d > tries[code]) tries[code] = d;
  const games = new Map<string, GameRecord>();
  for (const g of [...remote.history, ...local.history]) games.set(g.id, g);
  const days = { ...(remote.daily?.days ?? {}), ...local.daily.days };
  return {
    v: 1,
    passport: {
      // the account keeps its name and look; this device keeps its own only if the account has none
      name: remote.passport.name || local.passport.name,
      home: remote.passport.home ?? local.passport.home,
      color: remote.passport.color || local.passport.color,
      eyes: remote.passport.eyes ?? local.passport.eyes ?? null,
      mouth: remote.passport.mouth ?? local.passport.mouth ?? null,
      issued: remote.passport.issued && remote.passport.issued < local.passport.issued ? remote.passport.issued : local.passport.issued,
      number: remote.passport.number || local.passport.number,
      stamps,
      tries,
    },
    history: [...games.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-400),
    wallet: mergeWallets(local.wallet, remote.wallet),
    daily: { days },
    palette: remote.palette ?? local.palette,
  };
}

function apply(p: Profile) {
  usePassport.setState(p.passport);
  useHistory.setState({ games: p.history });
  useWallet.getState().replace(p.wallet);
  try {
    localStorage.setItem('pinpoint-daily', JSON.stringify(p.daily));
    if (p.palette) {
      localStorage.setItem('pinpoint-palette', p.palette);
      document.documentElement.setAttribute('data-palette', p.palette);
    }
  } catch {
    /* storage blocked */
  }
}

/* ---------------- syncing ---------------- */

let unsubs: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let applying = false;

const BOARD_GAMES = new Set(['guess-flag', 'pin-drop', 'find-region', 'silhouette']);
const uploaded = new Set<string>();

/** send your own scores to the online boards (the server skips ones it already has) */
async function uploadScores() {
  const fresh = useHistory
    .getState()
    .games.filter((g) => BOARD_GAMES.has(g.game) && !uploaded.has(g.id))
    .map((g) => {
      const me = g.players.find((p) => p.id === 'you');
      return me ? { clientId: g.id, game: g.game, difficulty: g.difficulty, length: String(g.length), score: me.score, right: me.right, rounds: g.rounds, at: g.at } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (!fresh.length) return;
  const r = await call('/api/scores', { method: 'POST', body: JSON.stringify({ scores: fresh }) });
  if (r.ok) fresh.forEach((s) => uploaded.add(s.clientId));
}

async function save() {
  if (useAccount.getState().status !== 'signed-in') return;
  useAccount.setState({ sync: 'saving' });
  const r = await call('/api/profile', { method: 'PUT', body: JSON.stringify(snapshot()) });
  useAccount.setState(r.ok ? { sync: 'saved', savedAt: Date.now() } : { sync: 'error' });
  void uploadScores();
}
const scheduleSave = () => {
  if (applying) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(save, 1500);
};

function startSync() {
  stopSync();
  unsubs = [usePassport.subscribe(scheduleSave), useHistory.subscribe(scheduleSave), useWallet.subscribe(scheduleSave)];
}
function stopSync() {
  unsubs.forEach((u) => u());
  unsubs = [];
  if (timer) clearTimeout(timer);
  timer = null;
}

/** pull the account's progress, merge it with this device, save the result back */
export async function pullAndMerge() {
  const r = await call<{ profile: Profile | null }>('/api/profile');
  if (!r.ok) return;
  applying = true;
  apply(merge(snapshot(), r.profile));
  applying = false;
  startSync();
  await save();
}

/* ---------------- actions ---------------- */

let started = false;
/** once per page load: find out who is signed in */
export async function initAccount() {
  if (started) return;
  started = true;
  const r = await call<{ user: AccountUser | null; providers: AccountState['providers'] }>('/api/auth/me');
  if (!r.ok) return useAccount.setState({ status: 'guest' });
  useAccount.setState({ user: r.user, providers: r.providers, status: r.user ? 'signed-in' : 'guest' });
  if (r.user) await pullAndMerge();
}

async function signedIn(user: AccountUser) {
  useAccount.setState({ user, status: 'signed-in' });
  // a brand-new account takes the passport name you already chose here
  await pullAndMerge();
}

export async function signUp(email: string, password: string, name: string) {
  const r = await call<{ user: AccountUser }>('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email, password, name }) });
  if (r.ok) {
    if (name.trim()) usePassport.getState().setProfile({ name: name.trim().slice(0, 20) });
    await signedIn(r.user);
  }
  return r;
}

export async function signIn(email: string, password: string) {
  const r = await call<{ user: AccountUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (r.ok) await signedIn(r.user);
  return r;
}

export async function signOut() {
  await save();
  stopSync();
  uploaded.clear();
  await call('/api/auth/logout', { method: 'POST', body: '{}' });
  useAccount.setState({ user: null, status: 'guest', sync: 'idle', savedAt: null });
}

export async function deleteAccount() {
  stopSync();
  const r = await call('/api/auth/me', { method: 'DELETE' });
  if (r.ok) useAccount.setState({ user: null, status: 'guest', sync: 'idle', savedAt: null });
  return r;
}

export const syncNow = () => save();

/** change your profile on the account: name, @handle, home country, bio, birthday, or finish the setup */
export async function updateAccount(patch: { handle?: string; name?: string; home?: string | null; bio?: string; birthday?: string | null; onboarded?: boolean }) {
  const r = await call<{ user: AccountUser }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(patch) });
  if (r.ok) {
    useAccount.setState({ user: r.user });
    // the passport shows the same name and home country
    const p: Parameters<ReturnType<typeof usePassport.getState>['setProfile']>[0] = {};
    if (patch.name !== undefined) p.name = r.user.name;
    if (patch.home !== undefined) p.home = r.user.home;
    if (Object.keys(p).length) usePassport.getState().setProfile(p);
  }
  return r;
}

export { call as accountCall };
