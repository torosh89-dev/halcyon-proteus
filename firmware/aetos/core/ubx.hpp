// Talks to a u-blox M10 GPS in its own binary language: where, how fast and which way, five times a second.
#pragma once
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include "signal.hpp"

namespace aetos {
struct GpsReading { Fix fix; bool valid = false; bool timeKnown = false; int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0; };
class UbxParser {
 public:
  /** One byte in. Returns a reading when a whole position message has arrived intact. t: seconds, now. */
  std::optional<GpsReading> feed(uint8_t b, double t) {
    switch (st) {
      case 0: st = b == 0xB5; return {};
      case 1: st = b == 0x62 ? 2 : b == 0xB5; n = 0; a = c = 0; return {};
      case 2: head[n++] = b; sum(b); if (n == 4) { len = head[2] | head[3] << 8; n = 0; st = len > sizeof body ? 0 : len ? 3 : 4; } return {};
      case 3: body[n++] = b; sum(b); if (n == len) st = 4; return {};
      case 4: st = b == a ? 5 : 0; return {};
      default: st = 0; if (b != c || head[0] != 1 || head[1] != 7 || len != 92) return {}; return pvt(t);
    }
  }
  static std::vector<uint8_t> frame(uint8_t cls, uint8_t id, const std::vector<uint8_t>& body) {
    std::vector<uint8_t> o{0xB5, 0x62, cls, id, (uint8_t)body.size(), (uint8_t)(body.size() >> 8)}; o.insert(o.end(), body.begin(), body.end());
    uint8_t a = 0, b = 0; for (size_t i = 2; i < o.size(); i++) { a += o[i]; b += a; } o.push_back(a); o.push_back(b); return o;
  }
  /** Position messages only, at 5 a second, over a faster line. Kept in the GPS's battery-backed memory if it has any. */
  static std::vector<uint8_t> setup(uint32_t baud) {
    std::vector<uint8_t> v{0, 3, 0, 0}; auto put = [&](uint32_t key, uint32_t val, int size) { for (int i = 0; i < 4; i++) v.push_back(key >> (8 * i)); for (int i = 0; i < size; i++) v.push_back(val >> (8 * i)); };
    put(0x10740001, 1, 1); put(0x10740002, 0, 1);       // UBX out, no NMEA
    put(0x20910007, 1, 1);                              // NAV-PVT, every fix
    put(0x30210001, 200, 2);                            // every 200 ms
    put(0x20110021, 3, 1);                              // slow-moving model: rowing speeds, small accelerations
    put(0x40520001, baud, 4); return frame(0x06, 0x8A, v);
  }
 private:
  void sum(uint8_t b) { a += b; c += a; }
  template <class T> T get(int at) const { T v; memcpy(&v, body + at, sizeof v); return v; }
  GpsReading pvt(double t) const {
    GpsReading r; r.fix.t = t; r.fix.lat = get<int32_t>(28) * 1e-7; r.fix.lon = get<int32_t>(24) * 1e-7; r.fix.speed = get<int32_t>(60) / 1000.0; r.fix.acc = get<uint32_t>(40) / 1000.0; r.fix.lag = 0.15;
    if (get<uint32_t>(72) < 2000000) r.fix.heading = get<int32_t>(64) * 1e-5;          // only if it's sure to within 20 degrees
    const uint8_t type = body[20]; r.valid = (body[21] & 1) && (type == 2 || type == 3 || type == 4); r.timeKnown = (body[11] & 3) == 3;
    r.year = get<uint16_t>(4); r.month = body[6]; r.day = body[7]; r.hour = body[8]; r.minute = body[9]; r.second = body[10]; return r;
  }
  int st = 0; size_t n = 0, len = 0; uint8_t a = 0, c = 0, head[4], body[256];
};
}  // namespace aetos
