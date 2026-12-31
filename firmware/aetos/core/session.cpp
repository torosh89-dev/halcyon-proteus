#include "session.hpp"
#include <algorithm>

namespace aetos {
using std::string; using std::to_string;

static string spell(Kind k, double n) {
  const long v = n; return k == Kind::Distance ? to_string(v) + " metre" : k == Kind::Strokes ? to_string(v) + " stroke" : v % 60 ? sayTime(n) : to_string(v / 60) + " minute";
}
string Pieces::request(Workout x) {
  w = x; i = 0; phase = Phase::Pending; count = w.standing ? 1 : 3; const bool many = w.reps > 1;
  return (many ? to_string(w.reps) + " times " : "") + spell(w.kind, w.amount) + (many ? "" : " piece") + (w.rate ? " at " + to_string((int)w.rate) : "") + ". " + (w.standing ? "Starting on your first stroke." : "Starting in three strokes.");
}
string Pieces::begin(const State& s) { phase = Phase::Active; t0 = s.t; d0 = s.dist; n0 = s.n; said.clear(); return "Go!"; }
double Pieces::remaining(const State& s) const {
  if (phase == Phase::Rest) return restEnd - s.t;
  if (!active()) return w.amount;
  return w.amount - (w.kind == Kind::Distance ? s.dist - d0 : w.kind == Kind::Time ? s.t - t0 : s.n - n0);
}
string Pieces::onCatch(const State& s) {
  if (phase != Phase::Pending) return "";
  if (--count > 0) return count == 2 ? "Two." : "One.";
  return begin(s);
}
string Pieces::once(const string& k, const string& text) { return said.insert(k).second ? text : ""; }
Pieces::Out Pieces::tick(const State& s) {
  if (phase == Phase::Rest) {
    const double r = remaining(s);
    if (r <= 0) { i++; return {begin(s), {}}; }
    for (int m : {30, 10, 3, 2, 1}) if (r <= m && w.rest > m && r > m - 1) return {once("r" + to_string(m), to_string(m) + (m > 9 ? " seconds." : ".")), {}};
    return {};
  }
  if (!active()) return {};
  const double rem = remaining(s), amount = w.amount;
  if (rem <= 0) return {"", finish(s)};
  if (w.kind == Kind::Distance) {
    static const int GO[] = {1500, 1000, 500, 250, 100};
    for (int m : GO) if (rem <= m && m < amount && rem > m - 40) { auto c = once(to_string(m), m == 100 ? "Last hundred. Everything now!" : to_string(m) + " to go."); if (!c.empty()) return {c, {}}; }
    if (rem <= amount / 2 && amount >= 400 && std::find(std::begin(GO), std::end(GO), amount / 2) == std::end(GO)) return {once("half", "Halfway. Hold it."), {}};
  } else if (w.kind == Kind::Time) {
    for (auto [m, c] : {std::pair{60, "One minute to go."}, {30, "Thirty seconds."}, {10, "Ten seconds. Go!"}}) if (rem <= m && m < amount && rem > m - 5) { auto x = once(to_string(m), c); if (!x.empty()) return {x, {}}; }
    if (rem <= amount / 2 && amount >= 120) return {once("half", "Halfway. Hold it."), {}};
  } else {
    if (rem <= 10 && amount > 10) { auto c = once("ten", "Last ten."); if (!c.empty()) return {c, {}}; }
    if (rem <= 3) return {once("s" + to_string((int)rem), to_string((int)rem) + "."), {}};
  }
  return {};
}
Result Pieces::finish(const State& s, bool stopped) {
  const double d = s.dist - d0, t = s.t - t0; Result r{i + 1, w.reps, w.kind, w.amount, d, t, d > 5 ? t / d * 500 : kNaN, kNaN, n0, stopped};
  results.push_back(r);
  if (!stopped && i + 1 < w.reps) { phase = Phase::Rest; restEnd = s.t + w.rest; said.clear(); } else phase = Phase::Idle;
  return r;
}
std::optional<Result> Pieces::stop(const State& s) { std::optional<Result> r; if (active()) r = finish(s, true); phase = Phase::Idle; return r; }

Session::Session(double t0, Config c, OnTalk a, OnStroke b) : cfg(std::move(c)), t0(t0), now(t0), gps(cfg.window), rate(cfg.rate), split(cfg.split), onTalk(std::move(a)), onStroke(std::move(b)) {
  cues.level = cfg.chat; if (!cfg.course.buoys.empty()) nav.emplace(cfg.course, cfg.turnAt, cfg.cox); strokes.reserve(512);
}
void Session::useCourse(const Course& c) { cfg.course = c; if (c.buoys.empty()) nav.reset(); else { nav.emplace(c, cfg.turnAt, cfg.cox); if (gps.last) nav->fix(*gps.last); } }
void Session::pause() { if (!pausedAt) pausedAt = now; }
void Session::resume() { if (pausedAt) { pausedFor += now - *pausedAt; pausedAt.reset(); } }

void Session::imu(double t, Vec3 a) {
  if (!det) {                                           // measure the real sample rate first
    probe.push_back(t); if (probe.size() < 40) return;
    const double fs = (probe.size() - 1) / (probe.back() - probe.front()); det.emplace(std::min(std::max(std::isfinite(fs) ? fs : 60.0, 20.0), 250.0)); detSince = t;
  }
  const auto events = det->update(t, a);
  if (paused()) { lastCatchSeen = det->lastCatch; return; }
  if (det->lastCatch != lastCatchSeen) {
    lastCatchSeen = det->lastCatch;
    if (t - *lastCatchSeen < 2) { State s = state(); s.n += events.size(); say(pieces.onCatch(s), Say::Call); }
  }
  for (auto& e : events) stroke(e);
  // Moving but no catches found: the axis was probably picked while the unit was being handled.
  if (gps.speed > 1.8 && t - std::max(det->lastCatch.value_or(0), detSince) > 18) { const double fs = det->fs; det.emplace(fs); detSince = t; }
}
void Session::fix(const Fix& f) { gps.update(f, !paused()); if (nav) nav->fix(f); }
bool Session::mark(bool finish) {
  if (!gps.last || now - gps.last->t > 6) { say("GPS is weak. Trust your eyes.", Say::Answer); return false; }
  Mark m; m.lat = gps.last->lat; m.lon = gps.last->lon; m.finish = finish; if (finish) cfg.course.finish = m; else cfg.course.buoys.push_back(m);
  say(finish ? "Finish marked." : "Buoy marked.", Say::Answer); return true;
}

void Session::stroke(const Stroke& e) {
  const double v = gps.speedAt(e.t);
  const Rec r{(int)strokes.size() + 1, e.t, e.t - t0 - pausedFor, e.rate, splitOf(v), shown, v * e.period, e.drive, e.recovery, e.ratio, e.peak, e.check};
  strokes.push_back(r); lastStrokeT = e.t; if (onStroke) onStroke(r);
  findings = evaluate({tail(20), rate, split, pieces.active(), focus});
  if (pieces.active() || (nav && nav->running())) deep.clear();       // no long explanations in a race
  const bool busy = now < speakingUntil;
  if (!deep.empty()) { if (!resting() && r.n % 2 == 0 && !busy && !pieces.active()) { const string s = deep.front(); deep.pop_front(); say(s, Say::Explain, e.drive); } return; }
  if (busy || pieces.phase == Pieces::Phase::Pending || (nav && !nav->done && (nav->count < 4 || (nav->view && nav->view->dist < 60)))) return;      // near a buoy, only the course talks
  if (auto c = cues.onStroke(e.t, r.n, findings)) return say(c->text, c->praise ? Say::Praise : Say::Cue, e.drive);
  if (cfg.callEvery && !nav && !pieces.active() && r.n - lastCall >= cfg.callEvery && std::isfinite(r.split)) { lastCall = r.n; say(numbers(), Say::Call, e.drive); }
}
string Session::numbers() const {
  std::vector<double> s, r; for (auto& x : tail(6)) { s.push_back(x.split); r.push_back(x.rate); }
  return saySplit(median(s)) + ", rate " + to_string(rnd(median(r))) + "." + (bpm_ ? " Heart rate " + to_string(bpm_) + "." : "");
}
/** Once a second: the average for the piece, and a word if it stays over the limit for 5 seconds. Reminds every minute at most, and stays quiet near a buoy. */
void Session::watchHeart() {
  if (now < nextBeat) return;
  nextBeat = now + 1; if (!bpm_) { overSince = -1; return; }
  if (pieces.active()) { beats++; beatSum += bpm_; }
  if (!cfg.heartLimit) return;
  if (bpm_ <= cfg.heartLimit) overSince = -1; else if (overSince < 0) overSince = now;
  if (now < speakingUntil || pieces.phase == Pieces::Phase::Pending || (nav && !nav->done && (nav->count < 4 || (nav->view && nav->view->dist < 60)))) return;
  if (overSince >= 0 && now - overSince >= 5 && now - limitSaid >= 60) { over = true; limitSaid = now; say("Your heart rate is over your limit. Ease off.", Say::Call); }
  else if (over && bpm_ <= cfg.heartLimit - 3) { over = false; say("Back under your limit.", Say::Call); }
}

void Session::tick(double t) {
  now = t; if (paused()) return;
  shown = std::max(shown, gps.distanceAt(t));
  if (nav) {
    std::vector<double> d; for (auto& x : tail(4)) d.push_back(x.dps); const double m = median(d); const auto n = nav->tick(t, std::isnan(m) ? 0 : m);
    if (!n.say.empty()) say(n.say, Say::Call);
    if (n.ran) { auto& run = nav->runs.back(); say("Finished. " + sayTime(std::floor(run.time)) + ".", Say::Call); std::vector<double> r; for (auto& x : strokes) if (x.t >= now - run.time) r.push_back(x.rate); run.rate = mean(r); }
  }
  auto p = pieces.tick(state()); if (!p.call.empty()) say(p.call, Say::Call); if (p.result) pieceDone(*p.result);
  watchHeart();
  std::vector<Later> all = std::move(later), wait; later.clear();
  for (auto& l : all) { if (l.at > t || (l.kind == Say::Explain && t < speakingUntil)) wait.push_back(l); else if (t >= speakingUntil) emit(l.text, l.kind); }      // a cue waiting for the recovery is dropped if something else has come up
  later.insert(later.begin(), wait.begin(), wait.end());
  if (resting() && !pieces.active() && t >= speakingUntil + 0.4) {
    if (!deep.empty()) { const string s = deep.front(); deep.pop_front(); emit(s, Say::Explain); }
    else if (cfg.autoExplain && strokes.size() > 20 && pieces.phase == Pieces::Phase::Idle)
      for (auto& f : findings) { auto s = cues.find(f.key); if (!s || s->times < 2 || f.area == "rate" || f.area == "split") continue; auto x = explained.find(f.key); if (x == explained.end() || t - x->second > 300) { explained[f.key] = t; const Lines l = explain(f, true); deep.assign(l.begin(), l.end()); } break; }
  }
}
void Session::pieceDone(Result r) {
  const std::vector<Rec> s(strokes.begin() + std::min((size_t)r.n0, strokes.size()), strokes.end()); std::vector<double> v; for (auto& x : s) v.push_back(x.rate);
  r.rate = mean(v); pieces.results.back().rate = r.rate; review = pieceReview(s);
  say(string(r.stopped ? "Piece stopped." : "Piece done.") + " " + to_string(rnd(r.dist)) + " metres in " + sayTime(r.time) + ". Average " + saySplit(r.split) + (s.empty() ? "" : ", rate " + to_string(rnd(r.rate))) + "." + (beats > 5 ? " Average heart rate " + to_string(rnd(beatSum / beats)) + "." : ""), Say::Call); beats = 0; beatSum = 0;
  deep.assign(review.begin(), review.end());
}
Lap Session::lap() {
  const Lap p = laps.empty() ? Lap{0, 0, 0, 0, 0} : laps.back(); Lap l{elapsed(), shown, elapsed() - p.el, shown - p.dist, kNaN}; if (l.len > 5) l.split = l.time / l.len * 500;
  laps.push_back(l); say("Lap " + to_string(laps.size()) + ". " + sayTime(l.time) + ".", Say::Call); return l;
}

void Session::say(const string& text, Say k, double delay) { if (text.empty()) return; if (delay > 0) later.push_back({now + delay, text, k}); else emit(text, k); }
void Session::emit(const string& text, Say k) {
  int words = 1; for (char c : text) words += c == ' ';
  lastLine = text; speakingUntil = now + 0.5 + words * 0.36; if (k == Say::Call || k == Say::Answer) cues.note(now, strokes.size());
  if (onTalk) onTalk(text, k);
}
void Session::deepen(Lines l) { if (l.empty()) return; const string first = l[0]; deep.assign(l.begin() + 1, l.end()); say(first, Say::Explain); }
void Session::start(const Workout& w) { if (w.rate) rate = w.rate; if (w.split) split = w.split; deep.clear(); say(pieces.request(w), Say::Answer); }
void Session::setRate(int n) { rate = n; say("Target rate " + to_string(n) + ".", Say::Answer); }
void Session::setSplit(double s) { split = s; say("Target split " + saySplit(s) + ".", Say::Answer); }
void Session::focusOn(const string& a) { focus = a; say("Okay, we'll work on your " + a + ".", Say::Answer); }
void Session::askAbout(const string& t) { deepen(answer(t, strokes, findings, resting())); }

void Session::ask(Ask a) {
  const auto r = tail(6); auto reply = [&](const string& s) { say(s, Say::Answer); }; const Finding* f = findings.empty() ? nullptr : &findings[0];
  for (auto& x : findings) if (x.key == cues.on) { f = &x; break; }
  std::vector<double> sp, ra; for (auto& x : r) { sp.push_back(x.split); ra.push_back(x.rate); }
  switch (a) {
    case Ask::Split: { double s = median(sp); if (std::isnan(s)) s = splitOf(speed()); reply(std::isfinite(s) ? saySplit(s) + "." : "No GPS split yet."); break; }
    case Ask::Rate: reply(r.empty() ? "No strokes yet." : "Rate " + to_string(rnd(median(ra))) + "."); break;
    case Ask::Distance: reply(commas(rnd(shown)) + " metres."); break;
    case Ask::Time: reply(sayTime(elapsed()) + "."); break;
    case Ask::Summary: reply(r.empty() ? "No strokes yet." : commas(rnd(shown)) + " metres in " + sayTime(elapsed()) + ". " + numbers()); break;
    case Ask::Technique: deepen(report(strokes, findings)); break;
    case Ask::Explain: f ? deepen(explain(*f, resting())) : reply("Nothing to explain right now. Your stroke looks good."); break;
    case Ask::Drill: { auto t = f ? topic(f->key) : nullptr; reply(t && !t->drill.empty() ? t->drill : "Paddle at light pressure and focus on a long, relaxed stroke."); break; }
    case Ask::Review: review.empty() ? reply("No finished piece to review yet.") : deepen(review); break;
    case Ask::Motivate: say(motivate(strokes, pieces.active() ? pieces.w.kind : Kind::None, pieces.remaining(state()), split, shown), Say::Call); break;
    case Ask::Stop: if (auto p = pieces.stop(state())) pieceDone(*p); else reply("Easy there. Nice work."); break;
    case Ask::Less: cues.level = Chat::Quiet; reply("Okay, fewer cues."); break;
    case Ask::More: cues.level = Chat::Chatty; reply("Okay, more coaching."); break;
    case Ask::WhereMark: {
      if (!nav) { reply("No course marked yet."); break; }
      if (!nav->view || !(nav->view->dist > 0)) { reply("GPS is weak. Trust your eyes."); break; }
      const string s = nav->spoken(nav->view->rel); reply(nav->metres(nav->view->dist) + (s.empty() ? "" : " " + s)); break;
    }
    case Ask::MarkBuoy: mark(false); break;
    case Ask::MarkFinish: mark(true); break;
    case Ask::GoAgain: if (nav) { nav->reset(); reply("Course ready. Go when you're ready."); } else reply("No course marked yet."); break;
    case Ask::Heart: reply(bpm_ ? "Heart rate " + to_string(bpm_) + "." : cfg.heartChosen ? "No heart rate yet." : "No heart monitor chosen."); break;
    case Ask::Repeat: reply(lastLine.empty() ? "I haven't said anything yet." : lastLine); break;
  }
}
}  // namespace aetos
