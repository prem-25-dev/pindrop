import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/*
 * Accounts live in a small SQLite file (Node's built-in driver, no extra service to run).
 * DATABASE_PATH points it at a persistent volume in production. The plan is Postgres once
 * the community features need it; the queries here are plain SQL and move over as they are.
 */

export const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), '.data');

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  const file = process.env.DATABASE_PATH ?? path.join(DATA_DIR, 'pinpoint.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT,
      google_sub TEXT UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    -- one row per finished game (your own score only); client_id makes uploads idempotent
    CREATE TABLE IF NOT EXISTS scores (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      client_id TEXT NOT NULL,
      game TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      length TEXT NOT NULL,
      score INTEGER NOT NULL,
      right_count INTEGER NOT NULL,
      rounds INTEGER NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (user_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS scores_board ON scores (game, difficulty, length, at);
    -- friendships are stored once per pair (a < b); requested_by says who asked
    CREATE TABLE IF NOT EXISTS friendships (
      a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
      requested_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (a, b)
    );
  `);
  // columns added after the first release
  const cols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name));
  const added = [['handle', 'TEXT'], ['color', 'TEXT'], ['hat', 'TEXT'], ['glasses', 'TEXT'], ['title', 'TEXT'], ['home', 'TEXT'], ['bio', 'TEXT'], ['birthday', 'TEXT'], ['onboarded', 'INTEGER'], ['passport_no', 'TEXT'], ['eyes', 'TEXT'], ['mouth', 'TEXT']] as const;
  for (const [name, type] of added) {
    if (!cols.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_handle ON users (handle COLLATE NOCASE)');
  // the passport number is also a friend code
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_passport ON users (passport_no) WHERE passport_no IS NOT NULL');
  return db;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  google_sub: string | null;
  created_at: string;
  handle: string | null;
  color: string | null;
  hat: string | null;
  glasses: string | null;
  title: string | null;
  home: string | null;
  /** a line about yourself, shown on your passport and profile card */
  bio: string | null;
  /** YYYY-MM-DD, private: only used to wish you a happy birthday */
  birthday: string | null;
  /** 1 once the first-time profile setup is done */
  onboarded: number | null;
  /** passport number, also the friend code (two letters, seven digits) */
  passport_no: string | null;
  eyes: string | null;
  mouth: string | null;
}

/** what anyone may see about a player */
export interface PublicPlayer {
  id: string;
  handle: string;
  name: string;
  color: string;
  hat: string | null;
  glasses: string | null;
  title: string | null;
  home: string | null;
  eyes: string | null;
  mouth: string | null;
}
type Card = Pick<UserRow, 'id' | 'handle' | 'name' | 'color' | 'hat' | 'glasses' | 'title' | 'home'> & Partial<Pick<UserRow, 'eyes' | 'mouth'>>;
export const publicPlayer = (u: Card): PublicPlayer => ({
  id: u.id,
  handle: u.handle ?? '',
  name: u.name,
  color: u.color ?? '#ff8a5b',
  hat: u.hat,
  glasses: u.glasses,
  title: u.title,
  home: u.home,
  eyes: u.eyes ?? null,
  mouth: u.mouth ?? null,
});

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
/** a passport number / friend code: two letters and seven digits */
export const PASSPORT_RE = /^[A-Z]{2}\d{7}$/;
/** a free handle based on the name: lowercase letters and digits, with a number if taken */
export function freeHandle(name: string): string {
  const base = (name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 14) || 'traveller').padEnd(3, '0');
  const taken = (h: string) => !!getDb().prepare('SELECT 1 FROM users WHERE handle = ?').get(h);
  if (!taken(base)) return base;
  for (;;) {
    const h = `${base}${Math.floor(1000 + Math.random() * 9000)}`;
    if (!taken(h)) return h;
  }
}

export const users = {
  byId: (id: string) => getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined,
  byEmail: (email: string) => getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined,
  byGoogle: (sub: string) => getDb().prepare('SELECT * FROM users WHERE google_sub = ?').get(sub) as UserRow | undefined,
  create: (u: Pick<UserRow, 'id' | 'email' | 'name' | 'password_hash' | 'google_sub'>) => {
    getDb()
      .prepare('INSERT INTO users (id, email, name, password_hash, google_sub, created_at, handle) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(u.id, u.email, u.name, u.password_hash, u.google_sub, new Date().toISOString(), freeHandle(u.name));
    return users.byId(u.id)!;
  },
  byHandle: (h: string) => getDb().prepare('SELECT * FROM users WHERE handle = ?').get(h.toLowerCase()) as UserRow | undefined,
  byPassport: (no: string) => getDb().prepare('SELECT * FROM users WHERE passport_no = ?').get(no.toUpperCase()) as UserRow | undefined,
  /** keep the account's passport number (ignored if another account already has it) */
  setPassport: (id: string, no: string) => getDb().prepare('UPDATE OR IGNORE users SET passport_no = ? WHERE id = ?').run(no.toUpperCase(), id),
  setHandle: (id: string, h: string) => getDb().prepare('UPDATE users SET handle = ? WHERE id = ?').run(h.toLowerCase(), id),
  /** handles for accounts made before handles existed */
  ensureHandle: (u: UserRow) => {
    if (u.handle) return u;
    users.setHandle(u.id, freeHandle(u.name));
    return users.byId(u.id)!;
  },
  setLook: (id: string, l: { name: string; color: string | null; hat: string | null; glasses: string | null; title: string | null; home: string | null; eyes: string | null; mouth: string | null }) =>
    getDb().prepare('UPDATE users SET name = ?, color = ?, hat = ?, glasses = ?, title = ?, home = ?, eyes = ?, mouth = ? WHERE id = ?').run(l.name, l.color, l.hat, l.glasses, l.title, l.home, l.eyes, l.mouth, id),
  linkGoogle: (id: string, sub: string) => getDb().prepare('UPDATE users SET google_sub = ? WHERE id = ?').run(sub, id),
  rename: (id: string, name: string) => getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id),
  remove: (id: string) => getDb().prepare('DELETE FROM users WHERE id = ?').run(id),
  /** the profile setup: any of these, plus marking the setup done */
  setProfile: (id: string, p: { home?: string | null; bio?: string | null; birthday?: string | null; onboarded?: boolean }) => {
    const sets: string[] = [];
    const args: (string | number | null)[] = [];
    if (p.home !== undefined) (sets.push('home = ?'), args.push(p.home));
    if (p.bio !== undefined) (sets.push('bio = ?'), args.push(p.bio));
    if (p.birthday !== undefined) (sets.push('birthday = ?'), args.push(p.birthday));
    if (p.onboarded) sets.push('onboarded = 1');
    if (sets.length) getDb().prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...args, id);
  },
};

export const profiles = {
  get: (userId: string) => getDb().prepare('SELECT data, updated_at FROM profiles WHERE user_id = ?').get(userId) as { data: string; updated_at: string } | undefined,
  put: (userId: string, data: string) =>
    getDb()
      .prepare('INSERT INTO profiles (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
      .run(userId, data, new Date().toISOString()),
};

/* ---------------- scores and boards ---------------- */

export interface ScoreIn {
  clientId: string;
  game: string;
  difficulty: string;
  length: string;
  score: number;
  right: number;
  rounds: number;
  at: string;
}

export const scores = {
  /** add scores; ones already uploaded (same client id) are skipped */
  add: (userId: string, list: ScoreIn[]) => {
    const st = getDb().prepare('INSERT OR IGNORE INTO scores (user_id, client_id, game, difficulty, length, score, right_count, rounds, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    let n = 0;
    for (const s of list) n += Number(st.run(userId, s.clientId, s.game, s.difficulty, s.length, s.score, s.right, s.rounds, s.at).changes);
    return n;
  },
  /**
   * Total points per player, most first: across every game, or one game (any level, any length).
   * `only` limits it to some players, `home` to one country.
   */
  board: (q: { game: string | null; since: string | null; only?: string[]; home?: string | null }) => {
    const where = ['1 = 1'];
    const args: (string | number)[] = [];
    if (q.game) {
      where.push('s.game = ?');
      args.push(q.game);
    }
    if (q.since) {
      where.push('s.at >= ?');
      args.push(q.since);
    }
    if (q.only) {
      if (!q.only.length) return [];
      where.push(`s.user_id IN (${q.only.map(() => '?').join(',')})`);
      args.push(...q.only);
    }
    if (q.home) {
      where.push('u.home = ?');
      args.push(q.home);
    }
    const rows = getDb()
      .prepare(
        `SELECT u.id, u.handle, u.name, u.color, u.hat, u.glasses, u.title, u.home, u.eyes, u.mouth,
                SUM(s.score) AS points, MAX(s.score) AS best, COUNT(*) AS games
           FROM scores s JOIN users u ON u.id = s.user_id
          WHERE ${where.join(' AND ')}
          GROUP BY u.id
          ORDER BY points DESC, MIN(s.at) ASC`,
      )
      .all(...args) as (Pick<UserRow, 'id' | 'handle' | 'name' | 'color' | 'hat' | 'glasses' | 'title' | 'home'> & { points: number; best: number; games: number })[];
    return rows;
  },
};

/* ---------------- friends ---------------- */

const pair = (x: string, y: string) => (x < y ? [x, y] : [y, x]);

export const friends = {
  get: (x: string, y: string) => {
    const [a, b] = pair(x, y);
    return getDb().prepare('SELECT * FROM friendships WHERE a = ? AND b = ?').get(a, b) as { a: string; b: string; status: 'pending' | 'accepted'; requested_by: string } | undefined;
  },
  request: (from: string, to: string) => {
    const [a, b] = pair(from, to);
    getDb().prepare('INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?, ?, ?, ?, ?)').run(a, b, 'pending', from, new Date().toISOString());
  },
  accept: (x: string, y: string) => {
    const [a, b] = pair(x, y);
    getDb().prepare("UPDATE friendships SET status = 'accepted' WHERE a = ? AND b = ?").run(a, b);
  },
  remove: (x: string, y: string) => {
    const [a, b] = pair(x, y);
    getDb().prepare('DELETE FROM friendships WHERE a = ? AND b = ?').run(a, b);
  },
  /** everyone you are linked with, and how */
  of: (me: string) =>
    getDb()
      .prepare(
        `SELECT u.id, u.handle, u.name, u.color, u.hat, u.glasses, u.title, u.home, u.eyes, u.mouth, f.status, f.requested_by
           FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = ? THEN f.b ELSE f.a END
          WHERE f.a = ? OR f.b = ?
          ORDER BY u.name`,
      )
      .all(me, me, me) as (Pick<UserRow, 'id' | 'handle' | 'name' | 'color' | 'hat' | 'glasses' | 'title' | 'home'> & { status: 'pending' | 'accepted'; requested_by: string })[],
  ids: (me: string) =>
    (getDb().prepare("SELECT CASE WHEN a = ? THEN b ELSE a END AS id FROM friendships WHERE (a = ? OR b = ?) AND status = 'accepted'").all(me, me, me) as { id: string }[]).map((r) => r.id),
};

/** find players by handle (prefix) or exact name, for adding friends */
export const searchPlayers = (q: string, not: string) =>
  getDb()
    .prepare(
      `SELECT id, handle, name, color, hat, glasses, title, home, eyes, mouth FROM users
        WHERE id <> ? AND (handle LIKE ? ESCAPE '!' OR name = ? COLLATE NOCASE OR passport_no = ?)
        ORDER BY handle LIMIT 10`,
    )
    .all(not, `${q.toLowerCase().replace(/[%_!]/g, (m) => `!${m}`)}%`, q, q.toUpperCase()) as Pick<UserRow, 'id' | 'handle' | 'name' | 'color' | 'hat' | 'glasses' | 'title' | 'home'>[];
