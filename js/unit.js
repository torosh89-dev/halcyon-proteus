// The Proteus unit's own ears: unit/hal_ear.py listens for "Hey Hal" and turns speech into text on the unit, with no signal needed.
// Only looked for when the app is being served by the unit itself.
export async function findUnit(on) {
  if (!["127.0.0.1", "localhost"].includes(location.hostname)) return null;
  try { const r = await fetch("/unit/hello", { cache: "no-store" }); if (!r.ok || (await r.json()).name !== "hal-ear") return null; } catch { return null; }
  let mode = null, last = Promise.resolve(); const events = new EventSource("/unit/events"); events.onmessage = e => { const m = JSON.parse(e.data); on(m); }; events.onopen = () => { mode = null; };
  return {
    /** "wake": wait for Hey Hal. "listen": take a question. "off": hear nothing. Resolves when the unit confirms. */
    mic(m) {
      if (m === mode) return last; mode = m;      // one at a time, so "off" can't overtake "listen"
      const sent = last = last.then(() => fetch("/unit/mic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: m }) })).catch(() => { mode = null; });
      return Promise.race([sent, new Promise(r => setTimeout(r, 250))]);
    },
  };
}
