// The motion sensor collects samples while the program is busy saving, so their times are worked out from its own steady beat.
#pragma once
#include <cmath>
namespace hoopoe {
class SampleClock {
 public:
  explicit SampleClock(double hz) : step(1 / hz), from(1 / hz) {}
  /** n samples have just been read at time now. each(i) gives the time of the i-th. */
  void read(int n, double now) {
    if (n <= 0) return; const double end = last + n * step;
    if (last < 0 || std::fabs(now - end) > 0.4) { first = now - (n - 1) * step; last = now; return; }        // just started, or some were lost
    const double err = now - end; step += err * 0.002; if (step < from * 0.8) step = from * 0.8; if (step > from * 1.2) step = from * 1.2;
    first = last + step + err * 0.05; last = first + (n - 1) * step;
  }
  double each(int i) const { return first + i * step; }
  double step;
 private:
  double from, first = 0, last = -1;
};
}  // namespace hoopoe
