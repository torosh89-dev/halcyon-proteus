// One row on Hoopoe: strokes, split, distance and the workout. The sums come from Aëtos's core, so the family agrees on every number.
// It keeps running totals rather than every stroke, because this chip has a tenth of Aëtos's memory. The strokes go straight to storage.
#pragma once
#include <functional>
#include "session.hpp"

namespace hoopoe {
using aetos::Fix; using aetos::Kind; using aetos::Lap; using aetos::Pieces; using aetos::Rec; using aetos::Result; using aetos::State; using aetos::Stroke; using aetos::Vec3; using aetos::Workout;
class Outing {
 public:
  using OnTalk = std::function<void(const std::string&)>; using OnStroke = std::function<void(const Rec&)>;
  Outing(double t0, double window, OnTalk talk, OnStroke stroke) : t0(t0), now(t0), gps(window), onTalk(std::move(talk)), onStroke(std::move(stroke)) {}
  void imu(double t, Vec3 a); void fix(const Fix& f) { gps.update(f, !paused()); } void tick(double t);
  void pause() { if (!pausedAt) pausedAt = now; } void resume(); Lap lap(); void start(const Workout& w) { say(pieces.request(w)); } void stopPiece();
  bool paused() const { return pausedAt.has_value(); }
  double elapsed() const { return pausedAt.value_or(now) - t0 - pausedFor; }
  double distance() const { return shown; }
  double speed() const { return gps.last && now - gps.last->t < 5 ? gps.speed : aetos::kNaN; }
  double rate() const { return strokes && now - last.t < 6 ? last.rate : aetos::kNaN; }
  double perStroke() const { return strokes && now - last.t < 6 ? last.dps : aetos::kNaN; }
  double averageRate() const { return strokes ? rateSum / strokes : aetos::kNaN; }
  double averageSplit() const { return shown > 20 ? elapsed() / shown * 500 : aetos::kNaN; }
  State state() const { return {elapsed(), shown, strokes}; }
  int strokes = 0; std::vector<Lap> laps; std::vector<double> fives; Pieces pieces;            // fives: the time for each 500 m
 private:
  void stroke(const Stroke& e); void say(const std::string& s) { if (!s.empty() && onTalk) onTalk(s); }
  void pieceDone(Result r);
  double t0, now, pausedFor = 0; std::optional<double> pausedAt; std::optional<aetos::StrokeDetector> det; std::vector<double> probe; double detSince = 0; std::optional<double> lastCatch;
  aetos::SplitTracker gps; Rec last{}; double rateSum = 0, pieceRate = 0, shown = 0, fiveAt = 0; int pieceStrokes = 0; OnTalk onTalk; OnStroke onStroke;
};
}  // namespace hoopoe
