// Finds Hal's recordings on the memory card. hal.bin is the clips end to end as MP3; hal.json says where each phrase is.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace aetos {
class VoiceIndex {
 public:
  struct Clip { uint32_t at = 0, len = 0; };
  /** Feed hal.json in pieces of any size, then call done(). */
  void feed(const char* p, size_t n);
  bool done();                                          // true if there's a usable index
  const Clip* find(const std::string& phrase) const;
  size_t size() const { return clips.size(); }
 private:
  struct E { uint64_t hash; Clip c; };
  std::vector<E> clips; std::string key; uint32_t num[2] = {0, 0}; int st = 0, k = 0; bool esc = false;
};
/** Decodes one MP3 clip to 24 kHz mono. False if it isn't sound. */
bool decodeClip(const uint8_t* mp3, size_t n, std::vector<int16_t>& pcm);
/** Where the sound starts and stops in a decoded clip, so joined phrases don't have gaps. */
struct Trim { size_t from, to; };
Trim trimSilence(const int16_t* pcm, size_t n, int rate);
/** Milliseconds of quiet between one phrase and the next. */
int pauseAfter(const std::string& phrase, bool last);
}  // namespace aetos
