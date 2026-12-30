#include "outing.hpp"
#include <algorithm>

namespace hoopoe {
using namespace aetos; using std::to_string;
void Outing::resume() { if (pausedAt) { pausedFor += now - *pausedAt; pausedAt.reset(); } }
void Outing::imu(double t, Vec3 a) {
  if (!det) {                                           // measure the real sample rate first
    probe.push_back(t); if (probe.size() < 40) return;
    const double fs = (probe.size() - 1) / (probe.back() - probe.front()); det.emplace(std::min(std::max(std::isfinite(fs) ? fs : 100.0, 20.0), 250.0)); detSince = t; probe = {};
  }
  const auto events = det->update(t, a);
  if (paused()) { lastCatch = det->lastCatch; return; }
  if (det->lastCatch != lastCatch) {
    lastCatch = det->lastCatch;
    if (t - *lastCatch < 2) { State s = state(); s.n += events.size(); const auto was = pieces.phase; say(pieces.onCatch(s)); if (was != pieces.phase) { pieceRate = 0; pieceStrokes = 0; } }
  }
  for (auto& e : events) stroke(e);
  // Moving but no catches found: the axis was probably picked while the unit was being handled.
  if (gps.speed > 1.8 && t - std::max(det->lastCatch.value_or(0), detSince) > 18) { const double fs = det->fs; det.emplace(fs); detSince = t; }
}
void Outing::stroke(const Stroke& e) {
  const double v = gps.speedAt(e.t);
  last = {++strokes, e.t, e.t - t0 - pausedFor, e.rate, splitOf(v), shown, v * e.period, e.drive, e.recovery, e.ratio, e.peak, e.check};
  rateSum += e.rate; if (pieces.active()) { pieceRate += e.rate; pieceStrokes++; } if (onStroke) onStroke(last);
}
void Outing::tick(double t) {
  now = t; if (paused()) return;
  shown = std::max(shown, gps.distanceAt(t));
  while (shown >= 500.0 * (fives.size() + 1)) { fives.push_back(elapsed() - fiveAt); fiveAt = elapsed(); }
  const auto was = pieces.phase; const auto p = pieces.tick(state()); say(p.call); if (was != Pieces::Phase::Active && pieces.active()) { pieceRate = 0; pieceStrokes = 0; } if (p.result) pieceDone(*p.result);
}
void Outing::pieceDone(Result r) {
  pieces.results.back().rate = pieceStrokes ? pieceRate / pieceStrokes : kNaN;
  say(std::string(r.stopped ? "Stopped at " : "Piece done in ") + fmtTime(r.time) + ". Split " + fmtSplit(r.split));
}
void Outing::stopPiece() { if (auto r = pieces.stop(state())) pieceDone(*r); }
Lap Outing::lap() {
  const Lap p = laps.empty() ? Lap{0, 0, 0, 0, 0} : laps.back(); Lap l{elapsed(), shown, elapsed() - p.el, shown - p.dist, kNaN}; if (l.len > 5) l.split = l.time / l.len * 500;
  if (laps.size() < 200) laps.push_back(l); say("Lap " + to_string(laps.size()) + ". " + fmtTime(l.time) + (std::isfinite(l.split) ? ". Split " + fmtSplit(l.split) : "")); return l;
}
}  // namespace hoopoe
