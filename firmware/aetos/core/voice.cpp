#include "voice.hpp"
#include <algorithm>
#include <cstdlib>
#include <memory>
#define MINIMP3_IMPLEMENTATION
#define MINIMP3_ONLY_MP3
#define MINIMP3_NO_SIMD
#include "third_party/minimp3.h"

namespace aetos {
static uint64_t hashOf(const std::string& s) { uint64_t h = 14695981039346656037ull; for (unsigned char c : s) { h ^= c; h *= 1099511628211ull; } return h; }
void VoiceIndex::feed(const char* p, size_t n, int pack) {
  // States: 0 outside, 1 in a string, 2 after a string, 3 in the two numbers.
  for (const char* e = p + n; p < e; p++) {
    const char c = *p;
    if (st == 1) { if (esc) { key += c; esc = false; } else if (c == '\\') esc = true; else if (c == '"') st = 2; else key += c; }
    else if (st == 2) { if (c == '[') { st = 3; k = 0; num[0] = num[1] = 0; } else if (c == '"') { key.clear(); st = 1; } else if (c != ':' && c != ' ') st = 0; }
    else if (st == 3) { if (c >= '0' && c <= '9') num[k] = num[k] * 10 + (c - '0'); else if (c == ',') k = 1; else if (c == ']') { clips.push_back({hashOf(key), Clip(num[0], num[1], pack)}); st = 0; } }
    else if (c == '"') { key.clear(); st = 1; }
  }
}
bool VoiceIndex::done() { std::sort(clips.begin(), clips.end(), [](const E& a, const E& b) { return a.hash < b.hash; }); clips.shrink_to_fit(); return !clips.empty(); }
const VoiceIndex::Clip* VoiceIndex::find(const std::string& s) const {
  const uint64_t h = hashOf(s); auto i = std::lower_bound(clips.begin(), clips.end(), h, [](const E& a, uint64_t v) { return a.hash < v; });
  return i != clips.end() && i->hash == h ? &i->c : nullptr;
}
bool decodeClip(const uint8_t* mp3, size_t n, std::vector<int16_t>& pcm) {
  auto d = std::make_unique<mp3dec_t>(); mp3dec_init(d.get()); mp3dec_frame_info_t f; pcm.clear(); pcm.reserve(n * 24000 / 5000 + 2304);       // 40 kbit/s is 5,000 bytes a second
  while (n > 0) {
    const size_t at = pcm.size(); pcm.resize(at + MINIMP3_MAX_SAMPLES_PER_FRAME); const int got = mp3dec_decode_frame(d.get(), mp3, n, &pcm[at], &f);
    if (f.frame_bytes <= 0 || (got && (f.channels != 1 || f.hz != 24000))) { pcm.resize(at); break; }
    pcm.resize(at + got); mp3 += f.frame_bytes; n -= f.frame_bytes;
  }
  return !pcm.empty();
}
Trim trimSilence(const int16_t* p, size_t n, int rate) {
  const int loud = 0.012 * 32768; size_t a = 0, b = n; while (a < n && std::abs(p[a]) < loud) a++; while (b > a && std::abs(p[b - 1]) < loud) b--;
  const size_t lead = rate * 12 / 1000, tail = rate * 36 / 1000; return {a > lead ? a - lead : 0, std::min(n, b + tail)};
}
int pauseAfter(const std::string& s, bool last) { if (last || s.empty()) return 250; const char c = s.back(); return c == '.' || c == '!' || c == '?' ? 240 : c == ',' ? 70 : 20; }
}  // namespace aetos
