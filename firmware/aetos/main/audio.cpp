// Hal's voice: the app's recordings from the card, decoded and joined up, out to an I2S amplifier.
#include <atomic>
#include <cstdio>
#include <mutex>
#include "board.hpp"
#include "driver/i2s_std.h"
#include "drivers.hpp"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "voice.hpp"
using namespace aetos;
static i2s_chan_handle_t out; static VoiceIndex index_; static FILE* clips[2];        // Hal's main recordings, then the heart rate ones
static std::deque<Lines> waiting; static std::mutex lock; static SemaphoreHandle_t work; static std::atomic<int> turn{0}, level{4}; static std::atomic<bool> loaded{false};
struct Kept { std::string phrase; std::vector<int16_t> pcm; }; static std::vector<Kept> kept;          // the calls that can't be late are held ready to play

static bool fetch(const std::string& phrase, std::vector<int16_t>& pcm) {
  const auto* c = index_.find(phrase); if (!c || !clips[c->pack] || c->len > 200000) return false; FILE* f = clips[c->pack];
  std::vector<uint8_t> raw(c->len); std::vector<int16_t> all; if (fseek(f, c->at, SEEK_SET) || fread(raw.data(), 1, raw.size(), f) != raw.size() || !decodeClip(raw.data(), raw.size(), all)) return false;
  const Trim t = trimSilence(all.data(), all.size(), 24000); pcm.assign(all.begin() + t.from, all.begin() + t.to); return !pcm.empty();
}
static void play(const int16_t* pcm, size_t n, int mine) {
  static int16_t b[480]; const int gain = level * level * 256 / 25;
  for (size_t i = 0; i < n && turn == mine;) { size_t k = 0; for (; k < 480 && i < n; k++, i++) b[k] = pcm ? pcm[i] * gain / 256 : 0; size_t w; i2s_channel_write(out, b, k * 2, &w, 1000); }
}
static void load() {
  static const char* const FILES[2][2] = {{"/sd/hal.json", "/sd/hal.bin"}, {"/sd/heart.json", "/sd/heart.bin"}}; static char b[1024];
  for (int i = 0; i < 2; i++) { if (!(clips[i] = fopen(FILES[i][1], "rb"))) continue; if (FILE* f = fopen(FILES[i][0], "r")) { size_t n; while ((n = fread(b, 1, sizeof b, f))) index_.feed(b, n, i); fclose(f); } }
  if (!clips[1]) ESP_LOGW("voice", "Copy heart.json and heart.bin to the card to hear Hal talk about heart rate");
  if (!index_.done() || !clips[0]) { ESP_LOGE("voice", "Copy hal.json and hal.bin from the app's voice folder to the card. Hal is silent without them"); return; }
  for (const char* p : {"three.", "two.", "one.", "turn.", "go!"}) { Kept k; k.phrase = p; if (fetch(p, k.pcm)) kept.push_back(std::move(k)); }
  loaded = true; ESP_LOGI("voice", "%u phrases ready", (unsigned)index_.size());
}
static void voiceTask(void*) {
  load(); std::vector<int16_t> pcm;
  for (;;) {
    xSemaphoreTake(work, portMAX_DELAY); Lines line; int mine; { std::lock_guard<std::mutex> g(lock); if (waiting.empty()) continue; line = std::move(waiting.front()); waiting.pop_front(); mine = turn; }
    if (!loaded || !level) continue;
    gpio_set_level(pin::AMP_ON, 1); i2s_channel_enable(out); play(nullptr, 240, mine);       // 10 ms for the amplifier to wake
    for (size_t i = 0; i < line.size() && turn == mine; i++) {
      const std::vector<int16_t>* p = nullptr; for (auto& k : kept) if (k.phrase == line[i]) p = &k.pcm;
      if (!p) { if (!fetch(line[i], pcm)) { ESP_LOGW("voice", "No recording for: %s", line[i].c_str()); continue; } p = &pcm; }
      play(p->data(), p->size(), mine); play(nullptr, pauseAfter(line[i], i + 1 == line.size()) * 24, mine);
    }
    i2s_channel_disable(out); gpio_set_level(pin::AMP_ON, 0);
  }
}
void startVoice() {
  gpio_set_direction(pin::AMP_ON, GPIO_MODE_OUTPUT); gpio_set_level(pin::AMP_ON, 0); work = xSemaphoreCreateCounting(20, 0);
  i2s_chan_config_t c = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER); c.auto_clear = true; ESP_ERROR_CHECK(i2s_new_channel(&c, &out, nullptr));
  i2s_std_config_t s = {}; s.clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(24000); s.slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO); s.slot_cfg.slot_mask = I2S_STD_SLOT_BOTH;
  s.gpio_cfg.mclk = I2S_GPIO_UNUSED; s.gpio_cfg.bclk = pin::AMP_BCLK; s.gpio_cfg.ws = pin::AMP_LRC; s.gpio_cfg.dout = pin::AMP_DATA; s.gpio_cfg.din = I2S_GPIO_UNUSED; ESP_ERROR_CHECK(i2s_channel_init_std_mode(out, &s));
  xTaskCreatePinnedToCore(voiceTask, "voice", 32768, nullptr, 8, nullptr, 1);
}
void hushVoice() { std::lock_guard<std::mutex> g(lock); turn++; waiting.clear(); }
void speak(const Lines& l, bool urgent) { std::lock_guard<std::mutex> g(lock); if (urgent) { turn++; waiting.clear(); } if (waiting.size() < 4) { waiting.push_back(l); xSemaphoreGive(work); } }
void setVolume(int v) { level = v; }
void stopVoice() { hushVoice(); vTaskDelay(pdMS_TO_TICKS(60)); gpio_set_level(pin::AMP_ON, 0); }
