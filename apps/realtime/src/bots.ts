import { randomInt } from 'node:crypto';
import {
  PARTY_BOTS, answerPoints, createRng, pinPoints, regionPoints,
  type Difficulty, type PartyBotLevel, type PartyGame, type PartyRoundResult,
} from '@pinpoint/game';
import { aiFromEnv, askGemini, botInstruction, createLimiter, guardInput } from '@pinpoint/game/ai';
import { centerOf, hasGeometry, kmToCountry, type Country } from './data.ts';

/*
 * Bots for Party Rooms. What they answer comes from the game rules here (instant, free, never
 * stuck); Gemini only gives them something to say in the chat, with canned lines as the fallback.
 */

export const CREW = [
  { name: 'Mira', color: '#3d7fd1' },
  { name: 'Kofi', color: '#2fa36b' },
  { name: 'Lars', color: '#c2629a' },
  { name: 'Aiko', color: '#e0803a' },
  { name: 'Diego', color: '#7a5fd1' },
  { name: 'Noor', color: '#1f9aa3' },
  { name: 'Tane', color: '#b8892a' },
  { name: 'Zara', color: '#d0504f' },
];

/* ---------------- answers ---------------- */

export interface BotPlan {
  /** ms after the question starts */
  ms: number;
  result: Omit<PartyRoundResult, 'id'>;
  /** typed flags: a wrong guess to show in the chat */
  guess?: string;
}

interface PlanInput {
  botId: string;
  level: PartyBotLevel;
  seed: string;
  index: number;
  game: PartyGame;
  difficulty: Difficulty;
  target: Country;
  /** Tourist flags: the four choices */
  choices?: { code: string; name: string }[];
  timerMs: number;
  streak: number;
  scaleKm: number;
  /** countries in play, for plausible mistakes */
  pool: Country[];
}

/** [lon, lat] reached by travelling `km` on `bearing` degrees from a point */
function destination([lon, lat]: [number, number], bearing: number, km: number): [number, number] {
  const d = km / 6371;
  const b = (bearing * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180;
  const l1 = (lon * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((((l2 * 180) / Math.PI + 540) % 360) - 180), (p2 * 180) / Math.PI];
}

/** a believable wrong country: a neighbour, else the same subregion, else the same region */
function lookalike(target: Country, pool: Country[], r: () => number): Country | undefined {
  const others = pool.filter((c) => c.code !== target.code);
  const tiers = [others.filter((c) => target.borders?.includes(c.code)), others.filter((c) => c.subregion === target.subregion), others.filter((c) => c.region === target.region), others];
  const tier = tiers.find((t) => t.length) ?? [];
  return tier[Math.floor(r() * tier.length)];
}

export function planBot(p: PlanInput): BotPlan | null {
  const skill = PARTY_BOTS[p.level];
  const r = createRng(`partybot:${p.botId}:${p.seed}:${p.index}`);
  const [a, b] = skill.seconds;
  // longer timers give everyone, bots included, a bit more thinking time
  const ms = Math.round((a + (b - a) * r()) * 1000 * Math.min(1.6, Math.max(0.8, p.timerMs / 20_000)));
  if (ms >= p.timerMs - 300) return null; // ran out of time
  const timing = { timeLeftMs: p.timerMs - ms, timeTotalMs: p.timerMs };
  const correct = r() < skill.accuracy;

  if (p.game === 'guess-flag') {
    if (correct) return { ms, result: { correct: true, points: answerPoints({ correct: true, difficulty: p.difficulty, streak: p.streak + 1, ...timing }), answer: null } };
    const wrong = p.choices ? p.choices.filter((c) => c.code !== p.target.code)[Math.floor(r() * 3)] : lookalike(p.target, p.pool, r);
    const name = wrong?.name ?? null;
    return { ms, result: { correct: false, points: 0, answer: name }, guess: p.choices ? undefined : (name ?? undefined) };
  }

  if (p.game === 'pin-drop') {
    const center = centerOf(p.target.code);
    if (!center) return null;
    // distance from the middle of the country: exponential, mean set by the level (as in solo games)
    const off = -skill.pinKm * Math.log(1 - r() * 0.999);
    const pin = destination(center, r() * 360, off);
    const km = kmToCountry(pin, p.target.code);
    return { ms, result: { correct: km === 0, points: Number.isFinite(km) ? pinPoints(km, p.scaleKm) : 0, km, pin } };
  }

  // find the region
  if (correct) return { ms, result: { correct: true, points: regionPoints({ correct: true, km: 0, scaleKm: p.scaleKm, ...timing }), km: 0, tapped: p.target.code, pin: centerOf(p.target.code), answer: p.target.name } };
  const wrong = lookalike(p.target, p.pool.filter((c) => hasGeometry(c.code)), r);
  const at = wrong ? centerOf(wrong.code) : null;
  const km = at ? kmToCountry(at, p.target.code) : 3000;
  return { ms, result: { correct: false, points: regionPoints({ correct: false, km, scaleKm: p.scaleKm, ...timing }), km, tapped: wrong?.code ?? null, pin: at, answer: wrong?.name ?? null } };
}

/* ---------------- chat ---------------- */

const LINES = {
  hello: ['hi all 👋', 'hey! ready to lose? 😄 jk', 'hello hello', 'yo! good luck everyone', 'hi! I love this game'],
  right: ['got it 😎', 'easy one', 'yes!!', 'knew that one', 'lucky guess lol'],
  wrong: ['ugh, so close', 'no way', 'I panicked', 'next one is mine', 'mixed those two up again'],
  won: ['gg everyone!', 'gg! that was fun', 'rematch?', 'gg wp 🌍'],
  lost: ['gg! you were too good', 'gg, rematch?', 'I need to study my flags', 'well played!'],
  hush: ['no hints mid-round 🤐', 'shh, focus! ask me after', 'nice try, no spoilers 😄'],
  offTopic: ['haha I only know maps and flags 🗺️', 'no idea, ask me about a country instead!', 'I am just here for the geography 😄'],
  busy: ['brb, thinking…', 'hmm, ask me again in a bit'],
  chat: ['haha', 'good luck everyone!', 'let us gooo 🌍', 'I am ready', 'maps maps maps 🗺️'],
};
export type LineKind = keyof typeof LINES;
export const line = (kind: LineKind) => LINES[kind][randomInt(LINES[kind].length)];

const ai = aiFromEnv(process.env);
export const aiOn = !!ai.key;
/** Gemini calls per room: a few a minute at most, and a daily cap for the whole server */
const perRoom = createLimiter({ perHour: Number(process.env.BOT_AI_PER_HOUR ?? 60), gapMs: 2500, perDay: Number(process.env.GEMINI_DAILY_LIMIT ?? 2000) });

export interface ChatLine {
  name: string;
  text: string;
}

/**
 * A bot's reply to someone in the room. Resolves to a line to post, or null to stay quiet.
 * `recent` is the last few chat lines, for context.
 */
export async function botReply(room: string, bot: { name: string; level: PartyBotLevel }, from: string, raw: string, recent: ChatLine[], situation: string): Promise<string | null> {
  const q = guardInput(raw);
  if (!q.ok) return q.reason === 'rules' ? line('offTopic') : null;
  if (!aiOn) return line('chat');
  // someone else just talked to a bot: wait a moment for the room's turn rather than brushing them off
  let wait = perRoom.take(room);
  if (wait && !wait.daily && wait.wait <= 5) {
    await new Promise((r) => setTimeout(r, wait!.wait * 1000));
    wait = perRoom.take(room);
  }
  if (wait) return line(wait.daily ? 'chat' : 'busy');
  const chat = recent.map((m) => `${m.name}: ${m.text}`).join('\n');
  const r = await askGemini(ai, {
    system: botInstruction(bot.name, `You play at ${PARTY_BOTS[bot.level].label} level. ${situation}`),
    turns: [{ role: 'user', text: `Recent room chat:\n${chat}\n\n${from} says to you: ${q.text}` }],
    maxChars: 160,
    timeoutMs: 8000,
    temperature: 0.9,
  });
  if (!r.ok) return r.error === 'blocked' ? line('offTopic') : null;
  return r.onTopic ? r.reply : line('offTopic');
}

/** a line after a round; Gemini when it is on (and the room has calls left), else a canned one */
export async function roundLine(room: string, bot: { name: string; level: PartyBotLevel }, outcome: 'right' | 'wrong', country: string): Promise<string> {
  if (!aiOn || perRoom.take(room)) return line(outcome);
  const r = await askGemini(ai, {
    system: botInstruction(bot.name, `You play at ${PARTY_BOTS[bot.level].label} level.`),
    turns: [{ role: 'user', text: `The round just ended. The answer was ${country}, and you got it ${outcome === 'right' ? 'right' : 'wrong'}. Say one short line to the room about it, maybe a tiny fun fact about ${country}.` }],
    maxChars: 140,
    timeoutMs: 6000,
    temperature: 1,
  });
  return r.ok && r.onTopic ? r.reply : line(outcome);
}

