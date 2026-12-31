// The radio link to the bow eye: a WebSocket that keeps trying. Sightings go to onmsg.
export const eyeURL = host => `ws://${String(host || "boweye.local").trim().replace(/^wss?:\/\//, "").replace(/\/.*$/, "")}`.replace(/^(ws:\/\/[^:]+)$/, "$1:8765");
/** Browsers won't let an https page talk to a plain device on the boat's own Wi-Fi, so only the Proteus unit (http://localhost) can. */
export const canLink = (loc = location) => loc.protocol !== "https:";
export class EyeLink {
  constructor(host, onmsg) { this.url = eyeURL(host); this.onmsg = onmsg; this.wait = 500; this.open(); }
  open() {
    if (this.done) return; let ws; try { ws = this.ws = new WebSocket(this.url); } catch { return this.again(); }
    ws.onopen = () => { this.wait = 500; }; ws.onclose = () => this.again(); ws.onerror = () => ws.close();
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.onmsg(m); };
  }
  again() { if (this.done) return; clearTimeout(this.t); this.t = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 1.6, 5000); }
  close() { this.done = true; clearTimeout(this.t); this.ws?.close(); }
}
