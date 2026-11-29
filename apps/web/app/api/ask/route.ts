import fs from 'node:fs';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import { OFF_TOPIC_REPLY, aiFromEnv, aiStatus, askGemini, createLimiter, guardInput, guideInstruction, type AiTurn } from '@pinpoint/game/ai';
import { currentUser, json, sameOrigin } from '@/lib/server/auth';
import { serverCountries } from '@/lib/serverData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/*
 * Ask Pip: questions about countries, answered by Gemini on the server.
 * The key never leaves the server; every message is checked, limited and kept on topic.
 */

const limiter = createLimiter({
  perHour: Number(process.env.ASK_PER_HOUR ?? 30),
  gapMs: 2500,
  perDay: Number(process.env.GEMINI_DAILY_LIMIT ?? 2000),
});

let latest: Record<string, Record<string, [number, number]>> | null = null;
function stats(code: string) {
  if (!latest) {
    try {
      const root = path.join(process.cwd(), 'public', 'data');
      const { version } = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')) as { version: string };
      latest = (JSON.parse(fs.readFileSync(path.join(root, version, 'latest.json'), 'utf8')) as { values: typeof latest }).values ?? {};
    } catch {
      latest = {};
    }
  }
  return latest![code] ?? {};
}

const big = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)} trillion` : n >= 1e9 ? `${(n / 1e9).toFixed(1)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n.toLocaleString('en'));

/** the facts Pinpoint already shows for a country, as reference lines for the model */
function contextFor(code: string): { name: string; text: string } | null {
  const all = serverCountries();
  const c = all.find((x) => x.code === code);
  if (!c) return null;
  const name = (cc: string) => all.find((x) => x.code === cc)?.name ?? cc;
  const s = stats(code);
  const lines = [
    `Country: ${c.name} (official name: ${c.official})`,
    `Region: ${c.subregion}, ${c.region}`,
    c.capital?.name && `Capital: ${c.capital.name}`,
    c.population && `Population: ${big(c.population.v)} (${c.population.year}, World Bank)`,
    c.area?.v && `Area: ${c.area.v.toLocaleString('en')} km²`,
    c.languages.length && `Languages: ${c.languages.join(', ')}`,
    c.currency && `Currency: ${c.currency.name} (${c.currency.code})`,
    `Land borders: ${c.borders.length ? c.borders.map(name).join(', ') : 'none'}`,
    c.landlocked ? 'Landlocked: yes' : c.coastline?.text && `Coastline: ${c.coastline.text}`,
    c.drivingSide && `Drives on the ${c.drivingSide}`,
    s.gdp && `GDP: US$${big(s.gdp[0])} (${s.gdp[1]})`,
    s.gdp_pc && `GDP per person: US$${Math.round(s.gdp_pc[0]).toLocaleString('en')} (${s.gdp_pc[1]})`,
    s.life && `Life expectancy: ${s.life[0].toFixed(1)} years (${s.life[1]})`,
    s.hdi && `Human Development Index: ${s.hdi[0]} (${s.hdi[1]})`,
    c.groups.length && `Member of: ${c.groups.join(', ')}`,
  ].filter(Boolean);
  return { name: c.name, text: lines.join('\n') };
}

const ip = (req: NextRequest) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';

/**
 * Is the guide switched on? (the page hides the chat when it is not.) Also says which model answered
 * last and what Google last refused (a status and reason such as "403 API_KEY_INVALID", never the key).
 */
export async function GET() {
  return json({ on: !!aiFromEnv(process.env).key, ...aiStatus() });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Not allowed' }, 403);
  const ai = aiFromEnv(process.env);
  if (!ai.key) return json({ error: 'The guide is not switched on yet.' }, 503);

  const body = (await req.json().catch(() => null)) as { question?: unknown; code?: unknown; history?: unknown } | null;
  const q = guardInput(body?.question);
  if (!q.ok) {
    if (q.reason === 'rules') return json({ reply: OFF_TOPIC_REPLY, onTopic: false });
    return json({ error: q.reason === 'long' ? 'That question is a bit long. Keep it under 300 characters.' : 'Ask me something first!' }, 400);
  }

  const me = currentUser(req);
  const wait = limiter.take(me ? `u:${me.id}` : `ip:${ip(req)}`);
  if (wait) return json({ error: wait.daily ? 'The guide has answered a lot today. Try again tomorrow!' : `Give me ${wait.wait < 120 ? `${wait.wait} seconds` : `${Math.ceil(wait.wait / 60)} minutes`} to catch my breath.` }, 429);

  // the last few turns, so follow-ups like "and its capital?" work
  const history: AiTurn[] = Array.isArray(body?.history)
    ? (body!.history as unknown[])
        .slice(-6)
        .flatMap((t) => {
          const turn = t as { role?: unknown; text?: unknown };
          const role = turn.role === 'model' ? 'model' : turn.role === 'user' ? 'user' : null;
          const text = typeof turn.text === 'string' ? turn.text.replace(/\s+/g, ' ').trim().slice(0, 600) : '';
          return role && text ? [{ role, text } as AiTurn] : [];
        })
    : [];
  // Gemini wants the conversation to start with the user
  while (history[0]?.role === 'model') history.shift();

  const ctx = typeof body?.code === 'string' && /^[A-Z]{2}$/.test(body.code) ? contextFor(body.code) : null;
  const question = ctx ? `[The player is looking at ${ctx.name}.] ${q.text}` : q.text;
  const r = await askGemini(ai, { system: guideInstruction(ctx?.text), turns: [...history, { role: 'user', text: question }], maxChars: 650 });

  if (!r.ok) {
    const msg =
      r.error === 'busy' ? 'Lots of people are asking right now. Try again in a minute.'
      : r.error === 'blocked' ? OFF_TOPIC_REPLY
      : r.error === 'timeout' ? 'That took too long. Try asking again.'
      : 'Pip could not answer just now. Try again in a moment.';
    // 200 with the message: a 502 would be swapped for Cloudflare's own error page
    return r.error === 'blocked' ? json({ reply: msg, onTopic: false }) : json({ error: msg, code: r.detail ?? r.error });
  }
  return json({ reply: r.onTopic ? r.reply : OFF_TOPIC_REPLY, onTopic: r.onTopic });
}
