// Halcyon Aëtos: starts the hardware, then feeds everything to aetos::Unit from one place.
#include <cstdio>
#include "board.hpp"
#include "driver/rtc_io.h"
#include "drivers.hpp"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "unit.hpp"
using namespace aetos;

#if CONFIG_AETOS_BENCH
struct Bench : Platform {
  double t = 0; void speak(const Lines& p, const std::string& s, bool) override { printf("[%6.1f] Hal: %s\n", t, s.c_str()); } void hush() override {} void volume(int) override {} bool save(const std::string&, const std::string&) override { return true; } bool append(const std::string&, const std::string&) override { return true; }
  std::string load(const std::string&) override { return ""; } std::string stamp() override { return "bench"; } void powerOff() override {}
};
extern "C" void app_main() {
  printf("Halcyon Aetos bench check\n"); static Bench b; static Unit u(b); static Canvas c;
  for (int i = 0; i < 4; i++) u.press(Key::Lap);
  u.press(Key::Start); const double from = seconds(); int64_t slowest = 0, drawn = 0; int n = 0;
  for (; n < 2600 && !u.session()->nav->done; n++) { const int64_t a = esp_timer_get_time(); u.tick(b.t = 1 + n * 0.1); const int64_t m = esp_timer_get_time(); if (n % 2 == 0) { u.draw(c); drawn = std::max(drawn, esp_timer_get_time() - m); } slowest = std::max(slowest, m - a); vTaskDelay(1); }
  const bool done = u.session()->nav->done; const int strokes = u.session()->strokes.size(); printf("%d strokes, %.0f m, %.1f s of rowing in %.1f s\n", strokes, u.session()->distance(), n * 0.1, seconds() - from);
  printf("Slowest 0.1 s of rowing took %d ms to work out, slowest screen %d ms. Free memory %u bytes, least stack left %u\n", (int)(slowest / 1000), (int)(drawn / 1000), (unsigned)esp_get_free_heap_size(), (unsigned)uxTaskGetStackHighWaterMark(nullptr));
  u.press(Key::Start); u.press(Key::Start, true); printf("%s\n", done && strokes > 50 ? "BENCH PASS" : "BENCH FAIL"); for (;;) vTaskDelay(1000);
}
#else

struct Event { enum Kind : uint8_t { Motion, Gps, Press } kind; Key key; bool held; double t; float v[6]; };      // small, so three seconds of them fit in the queue
static QueueHandle_t events; static GpsReading reading; static portMUX_TYPE readingLock = portMUX_INITIALIZER_UNLOCKED;

struct Hardware : Platform {
  std::string clock;                                    // UTC from the GPS, once it knows
  void speak(const Lines& p, const std::string&, bool urgent) override { ::speak(p, urgent); }
  void hush() override { hushVoice(); }
  void volume(int v) override { setVolume(v); }
  bool save(const std::string& n, const std::string& t) override { return saveFile(n, t); }
  bool append(const std::string& n, const std::string& t) override { return appendFile(n, t); }
  std::string load(const std::string& n) override { return loadFile(n); }
  std::string stamp() override { if (!clock.empty()) return clock; char b[16]; for (int i = 1; i < 9999; i++) { snprintf(b, sizeof b, "row-%04d", i); if (!exists(std::string("rows/") + b)) break; } return b; }
  void heartSearch(bool on) override { searchHeart(on); }
  void heartUse(const HeartDevice& d) override { useHeart(d); }
  void powerOff() override {
    stopHeart(); stopVoice(); blankDisplay(); while (!gpio_get_level(pin::START)) { esp_task_wdt_reset(); vTaskDelay(20); }         // wait for the key to come up, or it would wake straight away
    vTaskDelay(100); gpio_set_level(pin::POWER, 0); gpio_hold_en(pin::POWER); gpio_deep_sleep_hold_en();
    rtc_gpio_pullup_en(pin::START); rtc_gpio_pulldown_dis(pin::START); esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON); esp_sleep_enable_ext0_wakeup(pin::START, 0); esp_deep_sleep_start();
  }
};

/** Presses on release if it was short, or as soon as it's been down for 0.8 s. Splashes and bounces shorter than 30 ms don't count. */
static void keysTask(void*) {
  static const gpio_num_t P[] = {pin::START, pin::LAP, pin::TALK}; double down[3] = {}; bool sent[3] = {}; for (int i = 0; i < 3; i++) sent[i] = true;        // ignore a key that was down at switch-on
  for (;;) {
    const double t = seconds();
    for (int i = 0; i < 3; i++) {
      const bool on = !gpio_get_level(P[i]); Event e = {}; e.kind = Event::Press; e.key = (Key)i; e.t = t;
      if (on && !down[i]) down[i] = t; else if (on && !sent[i] && t - down[i] > 0.8) { e.held = sent[i] = true; xQueueSend(events, &e, 0); }
      else if (!on) { if (down[i] && !sent[i] && t - down[i] > 0.03) xQueueSend(events, &e, 0); down[i] = 0; sent[i] = false; }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

extern "C" void app_main() {
  gpio_deep_sleep_hold_dis(); gpio_hold_dis(pin::POWER); gpio_set_direction(pin::POWER, GPIO_MODE_OUTPUT); gpio_set_level(pin::POWER, 1); rtc_gpio_deinit(pin::START);
  gpio_config_t k = {}; k.pin_bit_mask = 1ull << pin::START | 1ull << pin::LAP | 1ull << pin::TALK; k.mode = GPIO_MODE_INPUT; k.pull_up_en = GPIO_PULLUP_ENABLE; ESP_ERROR_CHECK(gpio_config(&k));
  events = xQueueCreate(400, sizeof(Event)); vTaskDelay(pdMS_TO_TICKS(50));
  startDisplay(); static Canvas canvas; canvas.clear(); canvas.text(TITLE, 200, 92, "Halcyon A\xeb" "tos", false, Align::Centre); show(canvas);
  startCard(); startVoice(); static Hardware hw; static Unit unit(hw); unit.status.bluetooth = startHeart();
  unit.status.sensor = startMotion([](const MotionSample& s) { Event e = {}; e.kind = Event::Motion; e.t = s.t; e.v[0] = s.accel.x; e.v[1] = s.accel.y; e.v[2] = s.accel.z; e.v[3] = s.gyro.x; e.v[4] = s.gyro.y; e.v[5] = s.gyro.z; xQueueSend(events, &e, 0); });
  startGps([](const GpsReading& r) { portENTER_CRITICAL(&readingLock); reading = r; portEXIT_CRITICAL(&readingLock); Event e = {}; e.kind = Event::Gps; xQueueSend(events, &e, 0); });
  xTaskCreatePinnedToCore(keysTask, "keys", 3072, nullptr, 9, nullptr, 0); ESP_ERROR_CHECK(esp_task_wdt_add(nullptr));

  double nextTick = 0, nextDraw = 0, nextSlow = 0;
  for (;;) {
    Event e; esp_task_wdt_reset();
    if (xQueueReceive(events, &e, pdMS_TO_TICKS(10))) {
      if (e.kind == Event::Motion) unit.imu(e.t, {e.v[0], e.v[1], e.v[2]}, {e.v[3], e.v[4], e.v[5]});
      else if (e.kind == Event::Press) { unit.press(e.key, e.held); nextDraw = 0; }
      else {
        portENTER_CRITICAL(&readingLock); const GpsReading r = reading; portEXIT_CRITICAL(&readingLock); if (r.valid) unit.fix(r.fix);
        if (r.timeKnown) { char b[40]; snprintf(b, sizeof b, "%04d%02d%02d-%02d%02d%02d", r.year, r.month, r.day, r.hour, r.minute, r.second); hw.clock = b; }
      }
    }
    const double t = seconds();
    if (t >= nextTick) { nextTick = t + 0.1; unit.heart(heartNow()); unit.tick(t); }
    if (t >= nextDraw) { nextDraw = t + 0.1; unit.draw(canvas); show(canvas); }
    if (t >= nextSlow) { nextSlow = t + 5; unit.status.battery = batteryLevel(); unit.status.card = cardOk();
      // A card put in or put right later: start afresh, so the settings, course and voice all come from it.
      if (!cardOk() && unit.page == Unit::Page::Home && (cardMounted() || startCard())) esp_restart();
    }
  }
}
#endif
