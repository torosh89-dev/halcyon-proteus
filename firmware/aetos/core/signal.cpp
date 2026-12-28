#include "signal.hpp"
#include <algorithm>

namespace aetos {
Biquad::Biquad(bool low, double fc, double fs) {
  const double w = 2 * M_PI * fc / fs, al = std::sin(w) / (2 * M_SQRT1_2), c = std::cos(w), a0 = 1 + al, s = low ? 1 - c : 1 + c;
  b0 = s / 2 / a0; b1 = (low ? s : -s) / a0; b2 = b0; a1 = -2 * c / a0; a2 = (1 - al) / a0;
}
double Biquad::run(double x) {
  const double y = b0 * x + z1;
  z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y;
  return y;
}

constexpr double MAX_RATE = 60, MIN_RATE = 10, THRESH_K = 1.2, SMOOTH = 0.5;
constexpr double MOVING_RMS = 0.25;                     // below this the boat is still, so don't calibrate on noise
constexpr double MIN_CHECK = 0.5;                       // shallowest dip that can be a catch
constexpr double CALIBRATE_S = 6;                       // seconds of rowing used to find the fore-aft axis and its sign

StrokeDetector::StrokeDetector(double fs) : fs(fs) {
  for (auto& f : hp) f = Biquad(false, 0.05, fs);
  for (auto& f : lp) f = Biquad(true, std::min(8.0, fs / 5), fs);
}

std::vector<Stroke> StrokeDetector::update(double t, Vec3 a) {
  const std::array<double, 3> raw{a.x, a.y, a.z};
  if (!bias) bias = raw;
  std::array<double, 3> f;
  for (int i = 0; i < 3; i++) f[i] = lp[i].run(hp[i].run(raw[i] - (*bias)[i]));
  if (++n < fs) return {};                              // filter start-up transient
  if (axis < 0) return calibrate(t, f);
  if (auto e = step(t, f[axis] * sign)) return {*e};
  return {};
}

std::vector<Stroke> StrokeDetector::calibrate(double t, const std::array<double, 3>& f) {
  for (int i = 0; i < 3; i++) power[i] += (f[i] * f[i] - power[i]) / (1.5 * fs);
  if (*std::max_element(power.begin(), power.end()) < MOVING_RMS * MOVING_RMS) { buf.clear(); return {}; }
  buf.push_back({t, f});
  if (t - buf.front().t < CALIBRATE_S) return {};
  std::array<double, 3> energy{};
  for (auto& h : buf) for (int i = 0; i < 3; i++) energy[i] += h.f[i] * h.f[i];
  axis = std::max_element(energy.begin(), energy.end()) - energy.begin();
  double hi = -kInf, lo = kInf;
  for (auto& h : buf) { hi = std::max(hi, h.f[axis]); lo = std::min(lo, h.f[axis]); }
  // The catch check is the sharpest peak in the stroke; choose the sign that makes it negative.
  sign = hi > -lo ? -1 : 1;
  rms = std::sqrt(energy[axis] / buf.size());
  std::vector<Stroke> out;
  for (auto& h : buf) if (auto e = step(h.t, h.f[axis] * sign)) out.push_back(*e);
  buf = {};
  return out;                                           // strokes taken while calibrating still count
}

std::optional<Stroke> StrokeDetector::step(double t, double v) {
  x = v;
  rms = std::sqrt(rms * rms + (v * v - rms * rms) / (2.4 * fs));
  double th = std::min(-THRESH_K * rms, -MIN_CHECK);
  if (typical) th = std::min(th, -0.45 * typical);
  double gap = 60 / MAX_RATE;
  if (lastPeriod) gap = std::max(gap, std::min(0.45 * lastPeriod, 1.2));
  if (lastCatch) {
    if (t - *lastCatch > 2 * 60 / MIN_RATE) typical = 0;  // long stop: allow a light restart
    peak = std::max(peak, v);
    if (v > 0.3 * rms) positive = true;
    else if (positive && !driveEnd && v < 0) driveEnd = t;
  }
  if (v < th && !(lastCatch && t - *lastCatch < gap)) {
    if (!cand || v < cand->x) cand = Dip{t, v};
    return {};
  }
  if (cand && v > th / 2) { const Dip c = *cand; cand.reset(); return onCatch(c.t, -c.x); }
  return {};
}

std::optional<Stroke> StrokeDetector::onCatch(double tc, double decel) {
  const auto prev = lastCatch, end = driveEnd; const double top = peak;
  lastCatch = tc; resetStroke();
  typical = typical ? 0.7 * typical + 0.3 * decel : decel;
  const double check = prevDecel; prevDecel = decel;
  if (!prev) return {};
  const double period = tc - *prev;
  if (period > 60 / MIN_RATE) { rate = kNaN; lastPeriod = 0; return {}; }
  lastPeriod = period;
  const double r = 60 / period;
  rate = std::isnan(rate) ? r : SMOOTH * r + (1 - SMOOTH) * rate;
  const double drive = std::min(std::max(end ? *end - *prev : period / 3, 0.25), period * 0.8);
  return Stroke{tc, *prev, period, rate, drive, period - drive, (period - drive) / drive, top, check};
}

double haversine(double a, double b, double c, double d) {
  const double p = std::sin((c - a) * kRad / 2), q = std::sin((d - b) * kRad / 2);
  return 2 * kEarth * std::asin(std::sqrt(p * p + std::cos(a * kRad) * std::cos(c * kRad) * q * q));
}

bool SplitTracker::update(const Fix& f, bool count) {
  if (f.acc > 30) return false;                         // too vague to measure a split from
  const double dt = last ? f.t - last->t : 0;
  if (last && dt <= 0) return false;
  const double geo = last ? haversine(last->lat, last->lon, f.lat, f.lon) : 0;
  double v = f.speed;                                   // Doppler speed: much steadier than positions
  if (std::isnan(v) || v < 0) v = last && dt < 10 ? geo / dt : 0;
  if (v > 9) return false;                              // faster than any crew: a glitch
  if (last && count) {
    if (dt <= 5) {
      const double step = 0.5 * (v + lastV) * dt;
      if (v >= kMinSpeed && geo < 3 * step + 2 + f.acc) distance += step;
    } else if (dt < 180 && geo / dt < 7 && geo > f.acc) distance += geo;  // signal gap, e.g. a bridge
  }
  last = f; lastV = v;
  buf.push_back({f.t, v});
  while (f.t - buf.front().t > window) buf.pop_front();
  speed = 0; for (auto& b : buf) speed += b.v; speed /= buf.size();
  if (count) { track.push_back({std::round(f.t * 100) / 100, std::round(speed * 1000) / 1000}); while (f.t - track.front().t > 40) track.pop_front(); }
  return true;
}
double SplitTracker::distanceAt(double t) const {
  if (!last) return distance;
  return distance + (speed >= kMinSpeed ? speed * std::min(std::max(t - last->t, 0.0), 1.2) : 0);
}
double SplitTracker::speedAt(double t) const {
  for (auto i = track.rbegin(); i != track.rend(); ++i) if (i->t <= t) return i->v;
  return speed;
}

double YawTracker::update(double t, Vec3 a, Vec3 g) {
  if (last < 0) { last = t; up = a; return yaw; }
  const double dt = std::min(t - last, 0.1), k = dt / 6; last = t;     // six seconds spans two or three strokes, so surge averages out
  up.x += k * (a.x - up.x); up.y += k * (a.y - up.y); up.z += k * (a.z - up.z);
  // The gyro's zero drifts with warmth. Learn it whenever the unit is truly still.
  const double q = dt / 0.5; mean.x += q * (g.x - mean.x); mean.y += q * (g.y - mean.y); mean.z += q * (g.z - mean.z);
  const double d = std::pow(g.x - mean.x, 2) + std::pow(g.y - mean.y, 2) + std::pow(g.z - mean.z, 2); var += q * (d - var);
  const double size = std::sqrt(mean.x * mean.x + mean.y * mean.y + mean.z * mean.z);
  still = var < 0.05 && size < 2 ? still + dt : 0;
  if (still > 2) { const double b = dt / 5; bias.x += b * (g.x - bias.x); bias.y += b * (g.y - bias.y); bias.z += b * (g.z - bias.z); }
  const double len = std::sqrt(up.x * up.x + up.y * up.y + up.z * up.z); if (len < 1) return yaw;
  const double turn = ((g.x - bias.x) * up.x + (g.y - bias.y) * up.y + (g.z - bias.z) * up.z) / len;   // anticlockwise from above
  yaw = wrap(yaw - turn * dt);
  return yaw;
}

double boatSurge(double p, double period, double drive) {
  double a = -5.5 * std::exp(-std::pow((p - 0.06) / 0.06, 2));
  if (p > 0.08 && p < drive) a += 3.2 * std::sin(M_PI * (p - 0.08) / (drive - 0.08));
  if (p >= drive) { const double r = (p - drive) / std::max(period - drive, 1e-3); a += 0.8 * std::sin(M_PI * std::min(r * 2, 1.0)) - r; }
  return a;
}
Simulator::Simulator(double fs, uint32_t seed) : fs(fs), s(seed) { newStroke(20, 2.2); }
double Simulator::rnd() { s = s * 1664525u + 1013904223u; return s / 4294967296.0; }
double Simulator::gauss(double sd) { const double a = std::sqrt(-2 * std::log(rnd() + 1e-12)); return sd * a * std::cos(2 * M_PI * rnd()); }
void Simulator::newStroke(double rate, double ratio) {
  period = 60 / (rate + gauss(0.3)); drive = period / (1 + ratio);
  double m = 0; for (int i = 0; i < 200; i++) m += boatSurge(period * i / 200, period, drive);
  mean = m / 200;
}
void Simulator::move(double dt, double turn) {
  head += turn; const double d = v * dt; lat += d * std::cos(head) / kEarth / kRad; lon += d * std::sin(head) / (kEarth * std::cos(lat * kRad)) / kRad;
}
Vec3 Simulator::sample(Plan p, double h) {
  double a = 0;
  if (p.rate) { a = boatSurge(phase, period, drive) - mean; phase += h; if (phase >= period) { phase = 0; newStroke(p.rate, p.ratio); n++; } } else phase = 0;
  v += ((p.rate ? p.speed : 0) - v) * h / (p.rate ? 5 : 9);
  Vec3 k; k.x = gauss(0.35); k.y = gauss(0.35) - a; k.z = gauss(0.35); t += h;
  return k;
}
Fix Simulator::fix() { Fix f; f.t = t; f.lat = lat; f.lon = lon; f.speed = std::max(0.0, v + gauss(0.03)); f.acc = 4; if (steering) f.heading = std::fmod(std::fmod(head / kRad, 360) + 360, 360); return f; }
}  // namespace aetos
