// How a row is kept. Strokes are packed to 24 bytes each because the chip's own memory is the only storage, and come out as the same strokes.csv as Aëtos.
#pragma once
#include <cstring>
#include <string>
#include "hal.hpp"

namespace hoopoe {
constexpr size_t kPacked = 24;
constexpr const char* kCsvHead = "number,elapsed_s,rate_spm,split_s,distance_m,distance_per_stroke,drive_s,recovery_s,ratio,peak_accel,catch_check,heart_rate\n";
inline std::string pack(const aetos::Rec& r, int bpm) {
  uint8_t b[kPacked] = {}; auto put = [&](int at, double v, double k, int size) { const double most = size == 4 ? 4294967294.0 : 65534.0; const uint32_t x = std::isfinite(v) ? (uint32_t)std::min(std::max(v * k + 0.5, 0.0), most) : 0xFFFFFFFF; memcpy(b + at, &x, size); };
  put(0, r.el, 100, 4); put(4, r.dist, 10, 4); put(8, r.rate, 100, 2); put(10, r.split, 100, 2); put(12, r.dps, 1000, 2); put(14, r.drive, 1000, 2); put(16, r.rec, 1000, 2); put(18, r.peak, 1000, 2); put(20, std::fabs(r.check), 1000, 2); b[22] = bpm; b[23] = (r.check < 0) | 0xA0;
  return std::string((char*)b, kPacked);
}
/** One line of strokes.csv, or nothing if the record is damaged. */
inline std::string unpack(const uint8_t* b, int n) {
  if ((b[23] & 0xFE) != 0xA0) return "";
  auto get = [&](int at, double k, int size) { uint32_t x = 0; memcpy(&x, b + at, size); return x == (size == 4 ? 0xFFFFFFFFu : 0xFFFFu) ? aetos::kNaN : x / k; };
  auto cell = [](double v, int places) { if (!std::isfinite(v)) return std::string(); char c[32]; snprintf(c, sizeof c, "%.*f", places, v); return std::string(c); };
  const double drive = get(14, 1000, 2), rec = get(16, 1000, 2); std::string o = std::to_string(n) + "," + cell(get(0, 100, 4), 2) + "," + cell(get(8, 100, 2), 2) + "," + cell(get(10, 100, 2), 2) + "," + cell(get(4, 10, 4), 1) + "," + cell(get(12, 1000, 2), 2);
  return o + "," + cell(drive, 3) + "," + cell(rec, 3) + "," + cell(rec / drive, 3) + "," + cell(get(18, 1000, 2), 3) + "," + cell(get(20, 1000, 2) * (b[23] & 1 ? -1 : 1), 3) + "," + (b[22] ? std::to_string(b[22]) : "") + "\n";
}
}  // namespace hoopoe
