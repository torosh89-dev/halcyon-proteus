#!/usr/bin/env python3
"""Hal's ears for the Proteus unit: waits for "Hey Hal", turns the question into text, all on the unit with no signal.

It also serves the app, so open http://127.0.0.1:5190 in the unit's browser.
The app decides when the microphone is on. While Hal talks it is off: sound is thrown away, not just ignored.
Only this computer can connect. No sound is saved or sent anywhere.
"""
import argparse, json, mimetypes, queue, re, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import numpy as np

RATE, CHUNK = 16000, 1600                       # 0.1 s at a time
APP = Path(__file__).resolve().parent.parent


class HighPass:
    """Takes out the low rumble of wind and hull. Two gentle filters in a row, computed block by block."""
    def __init__(self, hz=140):
        n = 401; t = np.arange(n) - n // 2; h = -2 * hz / RATE * np.sinc(2 * hz / RATE * t) * np.hamming(n); h[n // 2] += 1
        self.h, self.tail = h.astype(np.float32), np.zeros(n - 1, np.float32)
    def __call__(self, x):
        y = np.concatenate([self.tail, x]); self.tail = y[-len(self.tail):]; return np.convolve(y, self.h, "valid").astype(np.float32)


# What "Hey Hal" sounds like to the recogniser over wind and water. The name isn't in its everyday vocabulary, so it often writes a near miss.
NAME = re.compile(r"^\W*(?:(?:hey|hay|he|pay|say|day|they|okay|ok|k|a)[\s,.!-]+(?:hal+|hall?e?|haul|how|howl|howell|how'll|hell|held|hel|health|hull|hound|hail|pal|al)|hayhal|heyhal|k-?h(?:al+|ole|ow|ound))\b[\s,.!?-]*", re.I)

# A worse mishearing, such as "be how give me a drill". Passed on as a maybe: the app only acts if the rest is a command it knows.
MAYBE = re.compile(r"^\W*[a-z'-]{1,7}[\s,.!-]+(?=(?:hal+|hall?|how|howl|hell|hill|help|halp)\b[\s,.!?-]*\w)", re.I)


class Listener:
    """Give it sound with feed(). Modes: "off" hears nothing, "wake" only acts on "Hey Hal", "listen" takes one question."""
    SETTLE = 0.2                                # thrown away after the microphone opens: it may still hold the end of Hal's voice
    def __init__(self, models, emit, threads=2):
        import sherpa_onnx as so
        m = Path(models); a = m / "speech"
        self.asr = so.OfflineRecognizer.from_whisper(encoder=str(a / "encoder.onnx"), decoder=str(a / "decoder.onnx"), tokens=str(a / "tokens.txt"), language="en", task="transcribe", num_threads=threads)
        c = so.VadModelConfig(); c.silero_vad.model = str(m / "vad.onnx"); c.silero_vad.threshold = 0.6; c.silero_vad.min_silence_duration = 0.25; c.silero_vad.min_speech_duration = 0.15; c.sample_rate = RATE
        self.vad = so.VoiceActivityDetector(c, buffer_size_in_seconds=20); self.emit, self.lock, self.mode, self.took, self.gen = emit, threading.Lock(), "off", 0.0, 0; self.reset(True)

    def reset(self, settle=False):
        self.buf, self.spoke, self.silent = [], False, 0.0; self.vad.reset()
        if settle: self.hp, self.skip = HighPass(), int(self.SETTLE * RATE)

    def set_mode(self, mode):
        """Takes effect at once, even while a sentence is being worked out: that sentence is then dropped."""
        with self.lock:
            if mode != self.mode: self.mode = mode; self.gen += 1; self.reset(True)

    def feed(self, x, gen=None):
        """gen: the value of self.gen when this sound was recorded, so sound from before a change is never used after it."""
        with self.lock:
            if self.mode == "off" or (gen is not None and gen != self.gen): return
            if self.skip: n = min(self.skip, len(x)); self.skip -= n; x = x[n:]
            if not len(x): return
            x = self.hp(x); self.buf.append(x); self.vad.accept_waveform(x)
            if self.vad.is_speech_detected():
                if not self.spoke and self.mode == "listen": self.emit({"type": "hearing"})
                self.spoke, self.silent = True, 0.0
            else: self.silent += len(x) / RATE
            if not self.spoke: self.buf = self.buf[-8:]; return      # keep 0.8 s from before the first word
            if self.silent < 0.5 and sum(map(len, self.buf)) < 8 * RATE: return
            sound, mode, gen = np.concatenate(self.buf), self.mode, self.gen; self.reset()
        text = self.words(sound)
        with self.lock:
            if gen != self.gen or not re.search(r"\w", text) or re.match(r"^\W*[\[(]", text): return      # "[wind blowing]" is not a question
            if re.search(r"(\b\S+\b)(?:\W+\1\b){4}", text, re.I): return      # "hey hey hey hey hey" is the recogniser losing its way
            named = NAME.match(text)
            if mode == "wake" and not named:
                if MAYBE.match(text): self.emit({"type": "text", "text": MAYBE.sub("hey ", text), "wake": True, "maybe": True})
                return
            rest = re.search(r"\w", text[named.end():]) if named else True
            self.mode = "off" if rest else "listen"; self.gen += 1; self.reset(True)
            self.emit({"type": "text", "text": text, "wake": mode == "wake"} if rest else {"type": "wake"})

    def words(self, sound):
        t = time.time(); s = self.asr.create_stream(); s.set_option("max_tokens_per_second", "20"); s.accept_waveform(RATE, sound * min(8.0, 0.5 / (np.abs(sound).max() + 1e-6))); self.asr.decode_stream(s); self.took = time.time() - t
        return s.result.text.strip()


class Hub:
    def __init__(self): self.clients, self.lock = [], threading.Lock()
    def send(self, msg):
        with self.lock:
            for q in self.clients: q.put(msg)


def server(listener, hub, port):
    ok_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
    class Web(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        def log_message(self, *a): pass
        def reply(self, code, body=b"", kind="application/json"):
            self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(body)
        def local(self):                        # other websites open in the browser can't turn the microphone on
            o = self.headers.get("Origin"); return self.headers.get("Host") in ok_hosts and (o is None or o.removeprefix("http://") in ok_hosts)
        def do_GET(self):
            if not self.local(): return self.reply(403)
            path = self.path.split("?")[0]
            if path == "/unit/hello": return self.reply(200, b'{"name":"hal-ear"}')
            if path == "/unit/events": return self.events()
            f = (APP / path.lstrip("/")).resolve(); f = f / "index.html" if f.is_dir() else f
            if not f.is_file() or APP not in f.parents or any(p.startswith(".") for p in f.relative_to(APP).parts): return self.reply(404)
            self.reply(200, f.read_bytes(), {".js": "text/javascript", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm"}.get(f.suffix) or mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            if not self.local() or self.path != "/unit/mic" or n > 200 or self.headers.get("Content-Type") != "application/json": self.close_connection = True; return self.reply(403)
            try: mode = json.loads(self.rfile.read(n))["mode"]; assert mode in ("off", "wake", "listen")
            except Exception: return self.reply(400)
            listener.set_mode(mode); self.reply(200, b"{}")
        def events(self):
            q = queue.Queue(); hub.clients.append(q); self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-store"); self.send_header("Connection", "close"); self.end_headers(); self.close_connection = True
            try:
                self.wfile.write(b": hello\n\n"); self.wfile.flush()
                while True:
                    try: m = f"data: {json.dumps(q.get(timeout=5))}\n\n"
                    except queue.Empty: m = ": still here\n\n"
                    self.wfile.write(m.encode()); self.wfile.flush()
            except OSError: pass
            finally:
                with hub.lock: hub.clients.remove(q)
                if not hub.clients: listener.set_mode("off")      # nobody to talk to
    s = ThreadingHTTPServer(("127.0.0.1", port), Web); s.daemon_threads = True; return s


def main():
    p = argparse.ArgumentParser(description=__doc__); p.add_argument("--models", default=str(Path(__file__).with_name("models"))); p.add_argument("--mic", default="default", help="microphone name from: arecord -L"); p.add_argument("--port", type=int, default=5190); p.add_argument("--threads", type=int, default=2); p.add_argument("--raw", help="read sound from this file instead of the microphone, for testing (16 kHz, 16-bit, mono)")
    a = p.parse_args(); hub = Hub(); ear = Listener(a.models, hub.send, a.threads); web = server(ear, hub, a.port); threading.Thread(target=web.serve_forever, daemon=True).start(); print(f"Hal is ready at http://127.0.0.1:{a.port}", flush=True)
    sound = queue.Queue(maxsize=100)
    def work():
        while True: ear.feed(*sound.get())
    threading.Thread(target=work, daemon=True).start()
    while True:
        mic = None
        src = open(a.raw, "rb") if a.raw else (mic := subprocess.Popen(["arecord", "-q", "-D", a.mic, "-t", "raw", "-f", "S16_LE", "-r", str(RATE), "-c", "1"], stdout=subprocess.PIPE)).stdout
        while len(b := src.read(CHUNK * 2)) == CHUNK * 2:
            x = np.frombuffer(b, np.int16).astype(np.float32) / 32768
            try: sound.put_nowait((x, ear.gen))
            except queue.Full: pass
            if a.raw: time.sleep(CHUNK / RATE)
        if mic: mic.wait(); print("The microphone stopped. Trying again.", flush=True)
        time.sleep(2)


if __name__ == "__main__": main()
