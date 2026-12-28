// Sensors to strokes, speed and distance. No hardware here: the same code runs on the unit and in the tests.
// Ported from the phone app's js/signal.js, which came from the Proteus unit. Units: seconds, metres, m/s², degrees.
#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <deque>
#include <limits>
#include <optional>
#include <vector>

namespace aetos {
constexpr double kNaN = std::numeric_limits<double>::quiet_NaN(), kInf = std::numeric_limits<double>::infinity();
constexpr double kEarth = 6371008.8, kRad = M_PI / 180;
constexpr double kMinSpeed = 0.5;                       // slower than this isn't rowing, so there's no split
inline double wrap(double a) { return std::fmod(std::fmod(a + 540, 360) + 360, 360) - 180; }
inline double splitOf(double v) { return v >= kMinSpeed ? 500 / v : kNaN; }
double haversine(double lat1, double lon1, double lat2, double lon2);

struct Vec3 { double x, y, z; };
struct Stroke { double t, start, period, rate, drive, recovery, ratio, peak, check; };
/** One GPS reading. speed and heading are NaN when unknown. lag: how old it was when it arrived. */
struct Fix { double t = 0, lat = 0, lon = 0, speed = kNaN, acc = 99, heading = kNaN, lag = 0; };

class Biquad {
 public:
  Biquad() = default;
  Biquad(bool low, double fc, double fs);
  double run(double x);
 private:
  double b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z1 = 0, z2 = 0;
};

class StrokeDetector {
 public:
  explicit StrokeDetector(double fs);
  /** Feed one accelerometer sample. Usually returns nothing; several strokes when calibration completes. */
  std::vector<Stroke> update(double t, Vec3 a);
  bool calibrated() const { return axis >= 0; }
  double fs, x = 0, rate = kNaN;
  std::optional<double> lastCatch;
 private:
  std::vector<Stroke> calibrate(double t, const std::array<double, 3>& f);
  std::optional<Stroke> step(double t, double v);
  std::optional<Stroke> onCatch(double tc, double decel);
  void resetStroke() { driveEnd.reset(); peak = 0; positive = false; }
  std::array<Biquad, 3> hp, lp;
  std::optional<std::array<double, 3>> bias;
  struct Held { double t; std::array<double, 3> f; };
  std::vector<Held> buf;
  std::array<double, 3> power{};
  int n = 0, axis = -1; double sign = 0, rms = 0;
  std::optional<double> driveEnd; double peak = 0; bool positive = false;
  double prevDecel = 0, typical = 0, lastPeriod = 0;
  struct Dip { double t, x; }; std::optional<Dip> cand;
};

class SplitTracker {
 public:
  explicit SplitTracker(double window = 3) : window(window) {}
  /** count is false while paused: position only. Returns false if the fix was too poor to use. */
  bool update(const Fix& f, bool count = true);
  double distanceAt(double t) const;                    // carried forward between fixes, so the display runs smoothly
  double speedAt(double t) const;
  std::optional<Fix> last;
  double distance = 0, speed = 0;
 private:
  double window, lastV = 0;
  struct P { double t, v; };
  std::deque<P> buf, track;
};

/** Turns gyro readings into a yaw angle about the vertical, whichever way up the unit is mounted. */
class YawTracker {
 public:
  /** gyro in degrees a second. Returns yaw in degrees, clockwise from above. */
  double update(double t, Vec3 accel, Vec3 gyro);
  double yaw = 0;
 private:
  Vec3 up{0, 0, 0}, bias{0, 0, 0}, mean{0, 0, 0};
  double last = -1, still = 0, var = 0;
};

/** A simulated outing, for the desk and the tests. Same signal model as the app's simulator. */
double boatSurge(double p, double period, double drive);
class Simulator {
 public:
  explicit Simulator(double fs = 60, uint32_t seed = 7);
  struct Plan { double rate, ratio, speed; };
  /** Moves on by dt. Calls onImu(t, accel, yaw) and onFix(fix). want: heading to steer in radians, or NaN for a gentle river. */
  template <class S, class I, class F> void run(double dt, Plan p, S want, I onImu, F onFix) {
    for (goal += dt; t < goal;) {
      const double h = 1 / fs; Vec3 k = sample(p, h);
      const double w = want(*this); steering = !std::isnan(w);
      if (steering) { double e = std::atan2(std::sin(w - head), std::cos(w - head)); move(h, std::max(-0.45 * h, std::min(0.45 * h, e))); }
      onImu(t, k, head / kRad);
      if (t >= nextFix) { nextFix += 1; if (!steering) move(1, 0.004 * std::sin(t / 95) + 0.0016); onFix(fix()); }
    }
  }
  double t = 0, lat = 51.4693, lon = -0.2168, head = 4.9, v = 0; int n = 0;
 private:
  Vec3 sample(Plan p, double h);
  void newStroke(double rate, double ratio);
  void move(double dt, double turn);
  Fix fix();
  double rnd(), gauss(double sd);
  double fs, goal = 0, nextFix = 0, phase = 0, period = 1, drive = 0.3, mean = 0; uint32_t s; bool steering = false;
};
}  // namespace aetos
