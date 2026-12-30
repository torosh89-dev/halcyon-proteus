// Hoopoe makes its own small Wi-Fi network. A phone joins it to take rows off or put new software on. It never joins anyone else's.
#include <atomic>
#include <mutex>
#include "board.hpp"
#include "drivers.hpp"
#include "esp_app_desc.h"
#include "esp_app_format.h"
#include "esp_event.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_netif.h"
#include "esp_ota_ops.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "log.hpp"
using namespace hoopoe;
static const char* TAG = "wifi"; static std::mutex lock; static WifiNow now;
extern const char PAGE[] asm("_binary_index_html_start"), PAGE_END[] asm("_binary_index_html_end"), FONT[] asm("_binary_fredoka_woff2_start"), FONT_END[] asm("_binary_fredoka_woff2_end");
WifiNow wifiNow() { std::lock_guard<std::mutex> g(lock); WifiNow n = now; wifi_sta_list_t l; if (n.on && esp_wifi_ap_get_sta_list(&l) == ESP_OK) n.phones = l.num; return n; }
static void news(const std::string& s) { std::lock_guard<std::mutex> g(lock); now.news = s; }

/** The row a request names, or nothing if it isn't one we have. */
static std::string asked(httpd_req_t* q) { char u[96], v[40]; if (httpd_req_get_url_query_str(q, u, sizeof u) != ESP_OK || httpd_query_key_value(u, "row", v, sizeof v) != ESP_OK) return ""; for (auto& r : savedRows()) if (r == v) return r; return ""; }
/** Only our own page can send this, so another site open on the phone can't delete or replace anything. */
static bool ours(httpd_req_t* q) { char v[4]; if (httpd_req_get_hdr_value_str(q, "X-Hoopoe", v, sizeof v) == ESP_OK) return true; httpd_resp_send_err(q, HTTPD_403_FORBIDDEN, "Use Hoopoe's own page"); return false; }

static esp_err_t page(httpd_req_t* q) { httpd_resp_set_type(q, "text/html; charset=utf-8"); httpd_resp_set_hdr(q, "Cache-Control", "no-store"); return httpd_resp_send(q, PAGE, PAGE_END - PAGE); }
static esp_err_t font(httpd_req_t* q) { httpd_resp_set_type(q, "font/woff2"); httpd_resp_set_hdr(q, "Cache-Control", "max-age=86400"); return httpd_resp_send(q, FONT, FONT_END - FONT); }
static esp_err_t list(httpd_req_t* q) {
  httpd_resp_set_type(q, "application/json"); char b[220]; snprintf(b, sizeof b, "{\"version\":\"%s\",\"room\":%.2f,\"rows\":[", esp_app_get_description()->version, roomLeft()); httpd_resp_sendstr_chunk(q, b); bool first = true;
  for (auto& r : savedRows()) { const Summary s = Summary::read(loadFile(summaryFile(r))); snprintf(b, sizeof b, "%s{\"id\":\"%s\",\"dist\":%.0f,\"time\":%.0f,\"rate\":%.1f,\"strokes\":%d,\"heart\":%d}", first ? "" : ",", r.c_str(), s.dist, s.time, std::isfinite(s.rate) ? s.rate : 0, s.strokes, s.heart); first = false; if (httpd_resp_sendstr_chunk(q, b) != ESP_OK) return ESP_FAIL; }
  httpd_resp_sendstr_chunk(q, "]}"); return httpd_resp_sendstr_chunk(q, nullptr);
}
static esp_err_t strokes(httpd_req_t* q) {
  const std::string r = asked(q); FILE* f = r.empty() ? nullptr : fopen((ROOT + strokesFile(r)).c_str(), "r"); if (!f) return httpd_resp_send_err(q, HTTPD_404_NOT_FOUND, "No strokes in that row");
  const std::string as = "attachment; filename=\"strokes-" + r + ".csv\""; httpd_resp_set_type(q, "text/csv"); httpd_resp_set_hdr(q, "Content-Disposition", as.c_str()); std::string out = kCsvHead; uint8_t b[kPacked]; int n = 0; esp_err_t e = ESP_OK;
  while (e == ESP_OK && fread(b, 1, sizeof b, f) == sizeof b) { out += unpack(b, ++n); if (out.size() > 1400) { e = httpd_resp_send_chunk(q, out.data(), out.size()); out.clear(); } }
  fclose(f); if (e == ESP_OK && !out.empty()) e = httpd_resp_send_chunk(q, out.data(), out.size()); return e == ESP_OK ? httpd_resp_send_chunk(q, nullptr, 0) : ESP_FAIL;
}
static esp_err_t summary(httpd_req_t* q) { const std::string r = asked(q); if (r.empty()) return httpd_resp_send_err(q, HTTPD_404_NOT_FOUND, "No such row"); httpd_resp_set_type(q, "text/plain; charset=utf-8"); const std::string t = loadFile(summaryFile(r)); return httpd_resp_send(q, t.data(), t.size()); }
static esp_err_t erase(httpd_req_t* q) { if (!ours(q)) return ESP_OK; const std::string r = asked(q); if (r.empty()) return httpd_resp_send_err(q, HTTPD_404_NOT_FOUND, "No such row"); removeFile(strokesFile(r)); removeFile(summaryFile(r)); return httpd_resp_sendstr(q, "Deleted"); }
/** Takes a hoopoe.bin. It goes beside the running program, which stays in use unless the new one arrives whole, is for this unit, and then starts. */
static esp_err_t update(httpd_req_t* q) {
  if (!ours(q)) return ESP_OK;
  auto fail = [&](const char* why) { ESP_LOGE(TAG, "Update refused: %s", why); news(""); httpd_resp_set_status(q, "400 Bad Request"); httpd_resp_set_hdr(q, "Connection", "close"); httpd_resp_sendstr(q, why); return ESP_FAIL; };
  const double v = batteryVolts(); if (std::isfinite(v) && v < 3.3) return fail("The batteries are too low. Put fresh ones in first.");
  const esp_partition_t* to = esp_ota_get_next_update_partition(nullptr); if (!to || !q->content_len || q->content_len > to->size) return fail("That file isn't Hoopoe software.");
  static char b[2048]; size_t got = 0; esp_ota_handle_t h = 0; bool begun = false; news("Updating. Keep it on"); int quiet = 0;
  while (got < q->content_len) {
    size_t have = 0; while (have < sizeof b && got + have < q->content_len) { const int n = httpd_req_recv(q, b + have, std::min(sizeof b - have, q->content_len - got - have)); if (n == HTTPD_SOCK_ERR_TIMEOUT && ++quiet < 6) continue; if (n <= 0) { if (begun) esp_ota_abort(h); return fail("The phone stopped sending. Try again."); } quiet = 0; have += n; }
    if (!begun) {
      esp_app_desc_t d; constexpr size_t AT = sizeof(esp_image_header_t) + sizeof(esp_image_segment_header_t); if (have < AT + sizeof d) return fail("That file isn't Hoopoe software."); memcpy(&d, b + AT, sizeof d);
      if ((uint8_t)b[0] != ESP_IMAGE_HEADER_MAGIC || d.magic_word != ESP_APP_DESC_MAGIC_WORD || strncmp(d.project_name, "hoopoe", sizeof d.project_name)) return fail("That file isn't Hoopoe software.");
      if (esp_ota_begin(to, OTA_WITH_SEQUENTIAL_WRITES, &h) != ESP_OK) return fail("Couldn't get ready to update. Try again."); begun = true;
    }
    if (esp_ota_write(h, b, have) != ESP_OK) { esp_ota_abort(h); return fail("Couldn't store the update. Try again."); } got += have;
  }
  if (esp_ota_end(h) != ESP_OK || esp_ota_set_boot_partition(to) != ESP_OK) return fail("The file arrived damaged. Try again.");
  news("Updated. Starting again"); httpd_resp_sendstr(q, "Updated"); xTaskCreate([](void*) { vTaskDelay(pdMS_TO_TICKS(1500)); esp_restart(); }, "restart", 2048, nullptr, 5, nullptr); return ESP_OK;
}

void startWifi() {
  // The password is made once, while Bluetooth or Wi-Fi feeds the random number generator, and kept.
  std::string pass = loadFile("wifi.txt"); ESP_ERROR_CHECK(esp_netif_init()); ESP_ERROR_CHECK(esp_event_loop_create_default()); esp_netif_create_default_wifi_ap();
  wifi_init_config_t c = WIFI_INIT_CONFIG_DEFAULT(); esp_err_t e = esp_wifi_init(&c); if (e == ESP_OK) e = esp_wifi_set_mode(WIFI_MODE_AP); if (e == ESP_OK && pass.size() != 8) { esp_wifi_start(); vTaskDelay(pdMS_TO_TICKS(50)); char b[12]; snprintf(b, sizeof b, "%08lu", (unsigned long)(esp_random() % 100000000)); pass = b; saveFile("wifi.txt", pass); esp_wifi_stop(); }
  uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP); char name[24]; snprintf(name, sizeof name, "Hoopoe-%02X%02X", mac[4], mac[5]);
  wifi_config_t w = {}; strcpy((char*)w.ap.ssid, name); w.ap.ssid_len = strlen(name); strcpy((char*)w.ap.password, pass.c_str()); w.ap.channel = 6; w.ap.max_connection = 2; w.ap.authmode = WIFI_AUTH_WPA2_PSK;
  if (e == ESP_OK) e = esp_wifi_set_config(WIFI_IF_AP, &w); if (e == ESP_OK) e = esp_wifi_start(); if (e == ESP_OK) esp_wifi_set_max_tx_power(44);           // 11 dBm: a phone beside it, and kinder to the batteries
  httpd_handle_t s = nullptr; httpd_config_t h = HTTPD_DEFAULT_CONFIG(); h.stack_size = 8192; h.lru_purge_enable = true; h.max_open_sockets = 4; h.recv_wait_timeout = 5; if (e == ESP_OK) e = httpd_start(&s, &h);
  if (e != ESP_OK) { ESP_LOGE(TAG, "Wi-Fi didn't start (%s)", esp_err_to_name(e)); news("Wi-Fi didn't start"); return; }
  const struct { const char* uri; httpd_method_t m; esp_err_t (*f)(httpd_req_t*); } R[] = {{"/", HTTP_GET, page}, {"/fredoka.woff2", HTTP_GET, font}, {"/rows", HTTP_GET, list}, {"/strokes.csv", HTTP_GET, strokes}, {"/summary.txt", HTTP_GET, summary}, {"/delete", HTTP_POST, erase}, {"/update", HTTP_POST, update}};
  for (auto& r : R) { httpd_uri_t u = {}; u.uri = r.uri; u.method = r.m; u.handler = r.f; httpd_register_uri_handler(s, &u); }
  std::lock_guard<std::mutex> g(lock); now = {true, name, pass, "192.168.4.1", 0, ""};
}
