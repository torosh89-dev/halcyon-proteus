// Halcyon Hoopoe: starts the hardware, then feeds everything to hoopoe::Unit from one place.
#include <cstdio>
#include "board.hpp"
#include "drivers.hpp"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
using namespace hoopoe;

#if CONFIG_HOOPOE_BENCH
// Rows on the bare chip with made-up sensors, saving to its real storage.
struct Bench : Platform {
  bool save(const std::string& n, const std::string& t) override { return saveFile(n, t); } bool append(const std::string& n, const std::string& t) override { const int64_t a = esp_timer_get_time(); const bool ok = appendFile(n, t); slow = std::max(slow, esp_timer_get_time() - a); return ok; } std::string load(const std::string& n) override { return loadFile(n); } void remove(const std::string& n) override { removeFile(n); }
  std::vector<std::string> rows() override { return savedRows(); } double room() override { return roomLeft(); } std::string stamp() override { return "20261228-071502"; } void screen(int, bool) override {} void powerOff() override {} int64_t slow = 0;
};
extern "C" void app_main() {
  printf("Halcyon Hoopoe bench check\n"); const bool stored = startStore(); static Bench b; for (auto& r : savedRows()) { removeFile(strokesFile(r)); removeFile(summaryFile(r)); } static Unit u(b); static aetos::Canvas c; aetos::Simulator boat(100, 9); double t = 1; int64_t slowest = 0, drawn = 0; u.tick(t);
  u.press(Key::Lap); u.press(Key::Start); u.press(Key::Start); const double from = seconds(); int n = 0;
  for (; n < 4000 && (n < 100 || u.outing()->pieces.phase != Pieces::Phase::Idle); n++) {
    const int64_t a = esp_timer_get_time(); t += 0.1; boat.run(0.1, {26, 1.8, 4.2}, [](const aetos::Simulator&) { return aetos::kNaN; }, [&](double x, Vec3 v, double) { u.imu(x + 1, v); }, [&](Fix f) { f.t += 1; f.acc = 4; u.fix(f); }); u.tick(t); const int64_t m = esp_timer_get_time(); u.draw(c); drawn = std::max(drawn, esp_timer_get_time() - m); slowest = std::max(slowest, m - a); if (n % 20 == 0) vTaskDelay(1);
  }
  const int strokes = u.outing()->strokes, pieces = u.outing()->pieces.results.size(); printf("%d strokes, %.0f m and %d piece in %.1f s, rowed in %.1f s\n", strokes, u.outing()->distance(), pieces, n * 0.1, seconds() - from); if (pieces) printf("500 m in %.1f s\n", u.outing()->pieces.results[0].time);
  u.press(Key::Start); u.press(Key::Start, true); const auto rows = savedRows(); const size_t kept = rows.empty() ? 0 : loadFile(strokesFile(rows[0])).size(); const Summary s = rows.empty() ? Summary{} : Summary::read(loadFile(summaryFile(rows[0]))); printf("Saved %u bytes of strokes and %d lines of summary. Storage %.0f%% free\n", (unsigned)kept, (int)s.lines.size(), roomLeft() * 100);
  printf("Slowest 0.1 s of rowing took %d ms to work out, slowest screen %d ms, slowest save %d ms. Free memory %u bytes, least stack left %u\n", (int)(slowest / 1000), (int)(drawn / 1000), (int)(b.slow / 1000), (unsigned)esp_get_free_heap_size(), (unsigned)uxTaskGetStackHighWaterMark(nullptr));
  printf("%s\n", stored && pieces == 1 && strokes > 40 && kept == strokes * kPacked && s.strokes == strokes ? "BENCH PASS" : "BENCH FAIL"); for (;;) vTaskDelay(1000);
}
#else

struct Event { enum Kind : uint8_t { Motion, Gps, Press } kind; Key key; bool held; double t; float v[3]; };      // small, so three seconds of them fit in the queue
static QueueHandle_t events; static Reading reading; static portMUX_TYPE readingLock = portMUX_INITIALIZER_UNLOCKED; static bool heartOn = false;

static void sleepNow() {
  while (!gpio_get_level(pin::START)) vTaskDelay(pdMS_TO_TICKS(20));             // wait for the key to come up, or it would wake straight away
  vTaskDelay(pdMS_TO_TICKS(100)); for (gpio_num_t p : {pin::GPS_POWER, pin::GPS_TX, pin::GPS_RX}) { gpio_reset_pin(p); gpio_pullup_dis(p); }        // let go of the GPS: its switch opens by itself
  esp_deep_sleep_enable_gpio_wakeup(1ull << pin::START, ESP_GPIO_WAKEUP_GPIO_LOW); esp_deep_sleep_start();
}
/** New software that has started properly is kept. Otherwise the next start goes back to the old one. */
static void keepSoftware() { esp_ota_mark_app_valid_cancel_rollback(); }
struct Hardware : Platform {
  std::string clock;                                    // UTC from the GPS, once it knows
  bool save(const std::string& n, const std::string& t) override { return saveFile(n, t); } bool append(const std::string& n, const std::string& t) override { return appendFile(n, t); }
  std::string load(const std::string& n) override { return loadFile(n); } void remove(const std::string& n) override { removeFile(n); } std::vector<std::string> rows() override { return savedRows(); } double room() override { return roomLeft(); }
  std::string stamp() override { if (!clock.empty()) return clock; int most = 0; for (auto& r : savedRows()) if (r.rfind("no-gps-", 0) == 0) most = std::max(most, atoi(r.c_str() + 7)); char b[24]; snprintf(b, sizeof b, "no-gps-%04d", most + 1); return b; }
  void screen(int contrast, bool flip) override { setScreen(contrast, flip); }
  void heartSearch(bool on) override { searchHeart(on); } void heartUse(const HeartDevice& d) override { useHeart(d); }
  /** Bluetooth makes way for Wi-Fi: together they don't leave much memory. Starting afresh afterwards brings it back. */
  void wifi(bool on) override { if (!on) { keepSoftware(); esp_restart(); } if (heartOn) stopHeart(); startWifi(); }
  void powerOff() override { keepSoftware(); if (heartOn) stopHeart(); stopMotion(); sleepDisplay(); sleepNow(); }
};

/** Presses on release if it was short, or as soon as it's been down for 0.8 s. Splashes and bounces shorter than 30 ms don't count. */
static void keysTask(void*) {
  double down[3] = {}; bool sent[3] = {true, true, true};                        // ignore a key that was down at switch-on
  for (;; vTaskDelay(pdMS_TO_TICKS(10))) {
    const double t = seconds(); static int was = 0; const int a = analogueKey(), pair = a == was ? a : 0; was = a;          // the same twice, so a half-made contact isn't read as the other key
    for (int i = 0; i < 3; i++) {
      const bool on = i ? pair == i : !gpio_get_level(pin::START); Event e = {}; e.kind = Event::Press; e.key = (Key)i; e.t = t;
      if (on && !down[i]) down[i] = t; else if (on && !sent[i] && t - down[i] > 0.8) { e.held = sent[i] = true; xQueueSend(events, &e, 0); }
      else if (!on) { if (down[i] && !sent[i] && t - down[i] > 0.03) xQueueSend(events, &e, 0); down[i] = 0; sent[i] = false; }
    }
  }
}

extern "C" void app_main() {
  gpio_config_t k = {}; k.pin_bit_mask = 1ull << pin::START; k.mode = GPIO_MODE_INPUT; k.pull_up_en = GPIO_PULLUP_ENABLE; ESP_ERROR_CHECK(gpio_config(&k));
  // Switching on takes a held key, so a knock in a bag doesn't do it.
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_GPIO) for (int i = 0; i < 30; i++) { vTaskDelay(pdMS_TO_TICKS(20)); if (gpio_get_level(pin::START)) sleepNow(); }
  gpio_set_level(pin::GPS_POWER, 0); gpio_config_t g = {}; g.pin_bit_mask = 1ull << pin::GPS_POWER; g.mode = GPIO_MODE_OUTPUT; ESP_ERROR_CHECK(gpio_config(&g)); gpsPower(true);
  events = xQueueCreate(300, sizeof(Event)); startAnalogue(); startDisplay(); static aetos::Canvas canvas; canvas.clear(); canvas.text(aetos::BODY, 64, 22, "Hoopoe", false, aetos::Align::Centre); show(canvas);
  startStore(); static Hardware hw; static Unit unit(hw); unit.draw(canvas); show(canvas); unit.status.battery = batteryVolts(); heartOn = unit.status.bluetooth = startHeart();
  unit.status.sensor = startMotion([](double t, Vec3 a) { Event e = {}; e.kind = Event::Motion; e.t = t; e.v[0] = a.x; e.v[1] = a.y; e.v[2] = a.z; xQueueSend(events, &e, 0); });
  startGps([](const Reading& r) { portENTER_CRITICAL(&readingLock); reading = r; portEXIT_CRITICAL(&readingLock); Event e = {}; e.kind = Event::Gps; xQueueSend(events, &e, 0); });
  vTaskDelay(pdMS_TO_TICKS(1200)); xTaskCreate(keysTask, "keys", 3072, nullptr, 9, nullptr); ESP_ERROR_CHECK(esp_task_wdt_add(nullptr));

  double nextTick = 0, nextDraw = 0, nextSlow = 0; const double began = seconds(); bool proved = false;
  for (;;) {
    Event e; esp_task_wdt_reset();
    if (xQueueReceive(events, &e, pdMS_TO_TICKS(10))) {
      if (e.kind == Event::Motion) unit.imu(e.t, {e.v[0], e.v[1], e.v[2]});
      else if (e.kind == Event::Press) { unit.press(e.key, e.held); nextDraw = 0; }
      else {
        portENTER_CRITICAL(&readingLock); const Reading r = reading; portEXIT_CRITICAL(&readingLock); if (r.valid) unit.fix(r.fix);
        if (r.timeKnown) { char b[40]; snprintf(b, sizeof b, "%04d%02d%02d-%02d%02d%02d", r.year, r.month, r.day, r.hour, r.minute, r.second); hw.clock = b; }
      }
    }
    const double t = seconds();
    if (t >= nextTick) { nextTick = t + 0.1; unit.heart(heartNow()); if (unit.usesRadio()) unit.status.wifi = wifiNow(); unit.tick(t); }
    if (t >= nextDraw) { nextDraw = t + 0.2; unit.draw(canvas); show(canvas); }
    if (t >= nextSlow) { nextSlow = t + 2; unit.status.battery = batteryVolts(); }
    if (!proved && t - began > 10) { proved = true; keepSoftware(); }
  }
}
#endif
