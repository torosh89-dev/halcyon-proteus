// Reads the ATGM336H GPS, which talks in NMEA sentences, and writes the few commands it needs.
#pragma once
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include "signal.hpp"

namespace hoopoe {
struct Reading { aetos::Fix fix; bool valid = false, timeKnown = false; int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0; };
class NmeaParser {
 public:
  /** One byte in. Returns a reading at the end of each intact RMC sentence, using the accuracy from the last GGA. t: seconds, now. */
  std::optional<Reading> feed(char c, double t) {
    if (c == '$') { line.clear(); on = true; return {}; }
    if (!on) return {};
    if (c == '\r' || c == '\n') { on = false; return parse(t); }
    if (line.size() >= 100) { on = false; return {}; }  // no real sentence is this long
    line += c; return {};
  }
  static std::string command(const std::string& body) { uint8_t x = 0; for (char c : body) x ^= c; char b[8]; snprintf(b, sizeof b, "*%02X\r\n", x); return "$" + body + b; }
  static constexpr int FAST = 115200;
  /** Position sentences only, five times a second. They only just fit at the 9600 it wakes at, so the line is made faster first. */
  static std::string faster() { return command("PCAS01,5"); }
  static std::string setup() { return command("PCAS03,1,0,0,0,1,0,0,0,0,0,,,0,0") + command("PCAS02,200"); }
 private:
  std::optional<Reading> parse(double t) {
    const auto star = line.rfind('*'); if (star == std::string::npos || star + 3 > line.size()) return {};
    uint8_t x = 0; for (size_t i = 0; i < star; i++) x ^= line[i]; if (x != strtoul(line.substr(star + 1, 2).c_str(), nullptr, 16)) return {};
    std::vector<std::string> f{""}; for (size_t i = 0; i < star; i++) if (line[i] == ',') f.push_back(""); else f.back() += line[i];
    if (f[0].size() != 5) return {};
    const std::string kind = f[0].substr(2);
    if (kind == "GGA" && f.size() > 8) { const int q = atoi(f[6].c_str()); hdop = q && !f[8].empty() ? atof(f[8].c_str()) : 99; ggaAt = t; return {}; }
    if (kind != "RMC" || f.size() < 10) return {};
    Reading r; r.fix.t = t; r.fix.lag = 0.15; r.fix.lat = degrees(f[3], f[4] == "S"); r.fix.lon = degrees(f[5], f[6] == "W");
    r.valid = f[2] == "A" && !f[3].empty() && !f[5].empty() && std::fabs(r.fix.lat) <= 90 && std::fabs(r.fix.lon) <= 180;
    if (!f[7].empty()) r.fix.speed = atof(f[7].c_str()) * 1852 / 3600;
    if (!f[8].empty() && r.fix.speed > 1) r.fix.heading = atof(f[8].c_str());
    r.fix.acc = t - ggaAt < 3 ? hdop * 4 : 99;          // dilution of precision times a typical 4 m error
    if (f[1].size() >= 6 && f[9].size() == 6) {
      auto two = [](const std::string& s, int i) { return (s[i] - '0') * 10 + s[i + 1] - '0'; };
      r.hour = two(f[1], 0); r.minute = two(f[1], 2); r.second = two(f[1], 4); r.day = two(f[9], 0); r.month = two(f[9], 2); r.year = 2000 + two(f[9], 4);
      r.timeKnown = r.valid && r.year >= 2025 && r.month >= 1 && r.month <= 12 && r.day >= 1 && r.day <= 31 && r.hour < 24 && r.minute < 60 && r.second < 61;
    }
    return r;
  }
  static double degrees(const std::string& s, bool minus) { const double v = atof(s.c_str()), d = std::floor(v / 100), x = d + (v - d * 100) / 60; return minus ? -x : x; }
  std::string line; bool on = false; double hdop = 99, ggaAt = -1e9;
};
}  // namespace hoopoe
