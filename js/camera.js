// Films the rower, finds their body in each frame on this phone, and saves the film with the row. Nothing is uploaded.
import { readPose, upInView } from "./body.js";
import { addFilm } from "./store.js";

const DIR = new URL("../pose/1.5.0/", import.meta.url).href, FPS = 13, LIMIT = 40 * 60;
let model = null;
/** The body finder: about 20 MB, fetched once and kept for offline use. */
const loadModel = () => model ??= (async () => {
  const { FilesetResolver, PoseLandmarker } = await import(`${DIR}vision.js`), files = await FilesetResolver.forVisionTasks(DIR.replace(/\/$/, ""));
  return PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${DIR}pose_lite.task`, delegate: "CPU" }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
})().catch(e => { model = null; throw e; });

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
export const camera = {
  video: null, stream: null, state: "off", seen: false, gravity: null, reading: null, onframe: null, front: true,
  /** Turn the camera on. Throws with a plain message when it can't. Call from a tap. */
  async on(lens = "user") {
    if (this.stream) { if (lens === (this.front ? "user" : "environment")) return; this.off(); }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the camera."); this.state = "starting";
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: lens, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } }); }
    catch (e) { this.state = "off"; throw new Error(e.name === "NotAllowedError" ? "Camera access is off. Allow Camera for this site, then try again." : "The camera isn't available."); }
    this.front = lens === "user"; this.stream = s; const v = this.video = document.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.srcObject = s; await v.play().catch(() => {});
    s.getVideoTracks()[0].onended = () => { if (this.stream === s) { this.off(); this.state = "lost"; } };
    this.state = "loading"; loadModel().then(m => { if (this.stream === s) { this.state = "on"; this.m = m; this.next(); } }, () => { if (this.stream === s) this.state = "nomodel"; });
  },
  next() {
    clearTimeout(this.timer); if (!this.stream) return; const t0 = performance.now(), v = this.video;
    if (v.readyState >= 2 && document.visibilityState === "visible") try {
      const r = this.m.detectForVideo(v, t0), g = this.gravity, up = g ? upInView(g, this.front, screen.orientation?.angle ?? window.orientation ?? 0) : undefined;
      this.points = r.landmarks[0] ?? null; this.reading = readPose(r.worldLandmarks[0], up); this.seen = !!this.reading && !this.reading.part; this.part = !!this.reading?.part; this.ms = performance.now() - t0; this.onframe?.(this.reading, t0);
    } catch { /* one bad frame */ }
    this.timer = setTimeout(() => this.next(), Math.max(12, 1000 / FPS - (performance.now() - t0)));
  },
  /** Draw the picture and the body lines, mirrored for the front camera, filling the canvas. */
  paint(c) {
    const v = this.video; if (!v?.videoWidth) return; const d = Math.min(devicePixelRatio, 2), W = c.clientWidth * d, H = c.clientHeight * d; if (!W || !H) return; if (c.width !== Math.round(W) || c.height !== Math.round(H)) { c.width = W; c.height = H; }
    const x = c.getContext("2d"), k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); x.translate((W - w) / 2, (H - h) / 2); if (this.front) { x.translate(w, 0); x.scale(-1, 1); } x.drawImage(v, 0, 0, w, h);
    const p = this.points; if (!p) return; x.lineCap = "round";
    for (const [col, lw] of [["#1a100c", 9], [this.seen ? "#fff" : "#f0a030", 5]]) { x.strokeStyle = col; x.lineWidth = lw * d; x.beginPath(); for (const [a, b] of BONES) if ((p[a].visibility ?? 1) > 0.5 && (p[b].visibility ?? 1) > 0.5) { x.moveTo(p[a].x * w, p[a].y * h); x.lineTo(p[b].x * w, p[b].y * h); } x.stroke(); }
  },
  /** Film from now on, saving every few seconds under this session's id. */
  film(id, onstop) {
    if (!this.stream || !window.MediaRecorder) return false; const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)); let n = 0, wait = Promise.resolve();
    let r; try { r = new MediaRecorder(this.stream, { ...(type && { mimeType: type }), videoBitsPerSecond: 1.5e6 }); } catch { return false; }
    r.ondataavailable = e => { if (e.data.size) { const k = n++; wait = wait.then(() => addFilm(id, k, e.data)).catch(() => { if (r.state !== "inactive") { r.stop(); onstop?.("This phone's storage is full, so filming stopped."); } }); } };
    const over = new Promise(ok => { r.onstop = () => ok(); }); r.start(4000); const cap = setTimeout(() => { if (r.state !== "inactive") { r.stop(); onstop?.("Filming stopped at 40 minutes to save space."); } }, LIMIT * 1000);
    this.rec = { r, done: async () => { clearTimeout(cap); if (r.state !== "inactive") r.stop(); await over; await wait; return n; } }; return true;
  },
  async endFilm() { const n = await this.rec?.done().catch(() => 0); this.rec = null; return n ?? 0; },
  off() { clearTimeout(this.timer); this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.video = this.points = this.reading = null; this.seen = false; this.state = "off"; },
};
