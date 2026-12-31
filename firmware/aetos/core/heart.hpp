// Heart rate straps and watches that use the standard Bluetooth heart rate service. The radio itself is in main/heart.cpp.
#pragma once
#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>

namespace aetos {
struct HeartDevice { std::string id, name; };           // id: address kind, a dash, then the address, e.g. "1-c0ffee123456"
/** What the radio knows now. bpm is 0 until something sends a beat. */
struct HeartNow { double at = -1e9; int bpm = 0; bool linked = false; std::vector<HeartDevice> found; };

/** Beats a minute from a Heart Rate Measurement (0x2A37), or 0 if it's damaged, impossible or not touching skin. */
inline int parseHeart(const uint8_t* d, size_t n) {
  if (n < 2) return 0;
  const bool wide = d[0] & 1, knowsTouch = d[0] & 4, touching = d[0] & 2;
  if ((wide && n < 3) || (knowsTouch && !touching)) return 0;
  const int v = wide ? d[1] | d[2] << 8 : d[1]; return v >= 30 && v <= 240 ? v : 0;
}
/** Watches often change their address to protect privacy. Straps and fixed addresses don't. */
inline bool changesAddress(const std::string& id) { return id.size() == 14 && id[0] == '1' && (strtol(id.substr(2, 2).c_str(), nullptr, 16) & 0xC0) != 0xC0; }
/** The saved device again: by address, or by name only where the address is one that changes, so a clubmate's strap isn't picked up. */
inline bool sameHeart(const HeartDevice& saved, const HeartDevice& seen) { return !saved.id.empty() && (saved.id == seen.id || (changesAddress(saved.id) && changesAddress(seen.id) && !saved.name.empty() && saved.name == seen.name)); }
/** A name safe to show and to keep in settings.txt. */
inline std::string heartName(const char* s, size_t n) { std::string o; for (size_t i = 0; i < n && o.size() < 22; i++) if (s[i] >= 32 && s[i] < 127) o += s[i]; return o; }
}  // namespace aetos
