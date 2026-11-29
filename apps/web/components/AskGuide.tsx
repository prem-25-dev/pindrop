'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

/*
 * Ask Pip: a small chat about one country, answered by Gemini on the server (/api/ask).
 * Hidden entirely when the server has no Gemini key.
 */

interface Msg {
  role: 'user' | 'model';
  text: string;
  /** an error or a refusal, drawn quieter and not sent back as history */
  note?: boolean;
}

let onCache: Promise<boolean> | null = null;
/** whether the guide is switched on (asked once per page load) */
export function useGuideOn() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    onCache ??= fetch('/api/ask')
      .then((r) => r.json())
      .then((d: { on?: boolean }) => !!d.on)
      .catch(() => false);
    let live = true;
    void onCache.then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

const starters = (name: string) => [`What does the flag of ${name} mean?`, `Tell me a fun fact about ${name}`, `What food is ${name} known for?`, `What is the best time to visit ${name}?`];

/** one conversation per country, kept while the page is open */
const memory = new Map<string, Msg[]>();

export function AskGuide({ code, name, compact = false }: { code: string; name: string; compact?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(() => memory.get(code) ?? []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => setMsgs(memory.get(code) ?? []), [code]);
  useEffect(() => {
    memory.set(code, msgs);
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [code, msgs]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs.filter((m) => !m.note).map(({ role, text }) => ({ role, text }));
    setMsgs((m) => [...m, { role: 'user', text: question }]);
    setText('');
    setBusy(true);
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, code, history }) });
      const d = (await r.json().catch(() => ({}))) as { reply?: string; onTopic?: boolean; error?: string };
      setMsgs((m) => [...m, d.reply ? { role: 'model', text: d.reply, note: d.onTopic === false } : { role: 'model', text: d.error ?? 'Something went wrong. Try again.', note: true }]);
    } catch {
      setMsgs((m) => [...m, { role: 'model', text: 'You seem to be offline. Try again when you are back online.', note: true }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col">
      <div ref={list} className={`space-y-2.5 overflow-y-auto overscroll-contain ${compact ? 'max-h-[42vh]' : 'max-h-[440px]'}`} aria-live="polite">
        {msgs.length === 0 && (
          <div className="clay-well rounded-3xl p-4">
            <p className="text-sm font-extrabold">Hi, I am Pip, your geography guide 🌍</p>
            <p className="mt-1 text-xs font-semibold text-[var(--ink-2)]">Ask me anything about {name}: its flag, history, food, places to see. I only talk about countries and places.</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {starters(name).map((s) => (
                <button key={s} onClick={() => void ask(s)} className="clay clay-interactive clay-focus rounded-full px-3 py-1.5 text-left text-xs font-extrabold" data-elev="1">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <p
                className={`max-w-[88%] whitespace-pre-wrap rounded-3xl px-4 py-2.5 text-sm font-bold leading-snug ${m.role === 'user' ? 'clay-tint tint-accent' : m.note ? 'clay-well text-[var(--ink-2)]' : 'clay'}`}
                data-elev={m.role === 'model' && !m.note ? '1' : undefined}
              >
                {m.text}
              </p>
            </motion.div>
          ))}
        </AnimatePresence>
        {busy && (
          <div className="flex justify-start" aria-label="Pip is typing">
            <span className="clay flex gap-1 rounded-full px-4 py-3" data-elev="1">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--ink-3)]" style={{ animationDelay: `${d * 0.15}s` }} />
              ))}
            </span>
          </div>
        )}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder={`Ask about ${name}…`}
          aria-label={`Ask Pip about ${name}`}
          className="clay-well h-11 min-w-0 flex-1 rounded-full px-4 text-sm font-bold outline-none"
        />
        <button type="submit" disabled={busy || !text.trim()} className="clay-tint tint-accent clay-focus h-11 shrink-0 rounded-full px-4 text-sm font-black disabled:opacity-50">
          Ask
        </button>
      </form>
      <p className="mt-2 text-[10px] font-bold text-[var(--ink-3)]">Answers come from Google Gemini and can be wrong. Check the sources for anything important.</p>
    </div>
  );
}

/** the guide as its own section on a country page (nothing when it is switched off) */
export function CountryGuide({ code, name }: { code: string; name: string }) {
  const on = useGuideOn();
  if (!on) return null;
  return (
    <section aria-label={`Ask about ${name}`}>
      <h2 className="mb-3 mt-8 px-1 text-xl font-black">Ask about {name}</h2>
      <div className="clay p-4 sm:p-5" data-elev="2" style={{ borderRadius: 'var(--radius-lg)' }}>
        <AskGuide code={code} name={name} />
      </div>
    </section>
  );
}
