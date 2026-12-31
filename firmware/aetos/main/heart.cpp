// Heart rate over Bluetooth: finds straps and watches, stays connected to the chosen one and reads its beats.
#include <atomic>
#include <mutex>
#include "drivers.hpp"
#include "board.hpp"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "nvs_flash.h"
#include "services/gap/ble_svc_gap.h"
#include "store/config/ble_store_config.h"
using namespace aetos;
extern "C" void ble_store_config_init(void);
static const char* TAG = "heart";
static constexpr uint16_t NONE = BLE_HS_CONN_HANDLE_NONE;
struct Seen { HeartDevice d; bool heart = false; double t = 0; };
static std::mutex lock;                                 // guards everything down to the blank line
static HeartNow live; static HeartDevice want, peer; static std::vector<Seen> seen; static bool searching = false;

static std::atomic<bool> up{false}, synced{false}, joining{false}, asked{false}; static std::atomic<uint16_t> conn{NONE}; static std::atomic<double> joinedAt{0};
static uint16_t first, last, value; static uint8_t me;   // only touched by the Bluetooth task

static std::string idOf(const ble_addr_t& a) { char b[16]; snprintf(b, sizeof b, "%d-%02x%02x%02x%02x%02x%02x", a.type & 1, a.val[5], a.val[4], a.val[3], a.val[2], a.val[1], a.val[0]); return b; }
static void drop() { const uint16_t c = conn; if (c != NONE) ble_gap_terminate(c, BLE_ERR_REM_USER_CONN_TERM); }

// Find the heart rate service, then its measurement, then the switch that turns its messages on.
static int onSwitchedOn(uint16_t c, const ble_gatt_error* e, ble_gatt_attr*, void*) {
  if (!e->status) return 0;
  const bool locked = e->status == BLE_HS_ATT_ERR(BLE_ATT_ERR_INSUFFICIENT_AUTHEN) || e->status == BLE_HS_ATT_ERR(BLE_ATT_ERR_INSUFFICIENT_ENC);
  if (locked && !asked.exchange(true)) { ESP_LOGI(TAG, "It wants to pair first"); if (!ble_gap_security_initiate(c)) return 0; }
  ESP_LOGE(TAG, "It refused to send heart rate (%d)", e->status); drop(); return 0;
}
static int onSwitch(uint16_t c, const ble_gatt_error* e, uint16_t, const ble_gatt_dsc* d, void*) {
  static uint16_t handle;
  if (!e->status) { if (!handle && ble_uuid_u16(&d->uuid.u) == BLE_GATT_DSC_CLT_CFG_UUID16) handle = d->handle; return 0; }
  const uint16_t h = handle; handle = 0; const uint8_t on[2] = {1, 0};
  if (e->status != BLE_HS_EDONE || !h || ble_gattc_write_flat(c, h, on, sizeof on, onSwitchedOn, nullptr)) drop();
  return 0;
}
static int onMeasurement(uint16_t c, const ble_gatt_error* e, const ble_gatt_chr* r, void*) {
  if (!e->status) { if (!value) value = r->val_handle; return 0; }
  if (e->status != BLE_HS_EDONE || !value || ble_gattc_disc_all_dscs(c, value, last, onSwitch, nullptr)) drop();
  return 0;
}
static int onService(uint16_t c, const ble_gatt_error* e, const ble_gatt_svc* s, void*) {
  if (!e->status) { if (!first) { first = s->start_handle; last = s->end_handle; } return 0; }
  static const ble_uuid16_t M = BLE_UUID16_INIT(0x2A37);
  if (e->status != BLE_HS_EDONE || !first || ble_gattc_disc_chrs_by_uuid(c, first, last, &M.u, onMeasurement, nullptr)) drop();
  return 0;
}
static void subscribe(uint16_t c) { static const ble_uuid16_t S = BLE_UUID16_INIT(0x180D); first = last = value = 0; if (ble_gattc_disc_svc_by_uuid(c, &S.u, onService, nullptr)) drop(); }

static int onEvent(ble_gap_event* e, void*);
/** The service and the name can come in separate messages, so gather them by address. */
static void onHeard(const ble_gap_disc_desc& d) {
  ble_hs_adv_fields f; if (ble_hs_adv_parse_fields(&f, d.data, d.length_data)) return;
  bool heart = false; for (int i = 0; i < f.num_uuids16; i++) heart |= ble_uuid_u16(&f.uuids16[i].u) == 0x180D;
  const std::string id = idOf(d.addr), name = f.name ? heartName((const char*)f.name, f.name_len) : ""; const double t = seconds(); bool join = false;
  {
    std::lock_guard<std::mutex> g(lock); Seen* s = nullptr; for (auto& x : seen) if (x.d.id == id) s = &x;
    if (!s) {
      if (!heart && name.empty()) return;
      if (seen.size() >= 40) { size_t old = 0; for (size_t i = 1; i < seen.size(); i++) if (seen[i].t < seen[old].t) old = i; seen.erase(seen.begin() + old); }
      seen.push_back({{id, ""}, false, t}); s = &seen.back();
    }
    s->t = t; s->heart |= heart; if (!name.empty()) s->d.name = name;
    if (s->heart && conn == NONE && !joining && sameHeart(want, s->d)) { join = joining = true; peer = s->d; }
  }
  if (!join) return;
  ble_gap_disc_cancel(); if (const int r = ble_gap_connect(me, &d.addr, 8000, nullptr, onEvent, nullptr)) { ESP_LOGW(TAG, "Couldn't start connecting (%d)", r); joining = false; }
}
static int onEvent(ble_gap_event* e, void*) {
  switch (e->type) {
    case BLE_GAP_EVENT_DISC: onHeard(e->disc); break;
    case BLE_GAP_EVENT_CONNECT: if (!e->connect.status) { joinedAt = seconds(); asked = false; conn = e->connect.conn_handle; subscribe(conn); } joining = false; break;
    case BLE_GAP_EVENT_DISCONNECT: { conn = NONE; std::lock_guard<std::mutex> g(lock); live.linked = false; ESP_LOGI(TAG, "Disconnected (%d)", e->disconnect.reason); break; }
    case BLE_GAP_EVENT_ENC_CHANGE: if (!e->enc_change.status) subscribe(e->enc_change.conn_handle); else drop(); break;
    case BLE_GAP_EVENT_REPEAT_PAIRING: { ble_gap_conn_desc d; if (!ble_gap_conn_find(e->repeat_pairing.conn_handle, &d)) ble_store_util_delete_peer(&d.peer_id_addr); return BLE_GAP_REPEAT_PAIRING_RETRY; }        // the watch forgot us
    case BLE_GAP_EVENT_NOTIFY_RX: {
      uint8_t b[20]; uint16_t n = 0; if (e->notify_rx.attr_handle != value || ble_hs_mbuf_to_flat(e->notify_rx.om, b, sizeof b, &n)) break;
      const int v = parseHeart(b, n); std::lock_guard<std::mutex> g(lock); live.linked = true; joinedAt = seconds(); if (v) { live.bpm = v; live.at = seconds(); } break;
    }
    default: break;
  }
  return 0;
}
/** Once a second: search if there's something to find, stop if there isn't, and give up on a link that has gone quiet. */
static void heartTask(void*) {
  for (;; vTaskDelay(pdMS_TO_TICKS(1000))) {
    if (!synced) continue;
    bool look, wrong;
    { std::lock_guard<std::mutex> g(lock); look = searching || (!want.id.empty() && conn == NONE); wrong = conn != NONE && !sameHeart(want, peer); }
    if (conn != NONE && (wrong || seconds() - joinedAt > 15)) drop();
    if (joining) continue;
    if (!look) { if (ble_gap_disc_active()) ble_gap_disc_cancel(); continue; }
    if (!ble_gap_disc_active()) { ble_gap_disc_params p = {}; p.itvl = 160; p.window = 80; const int r = ble_gap_disc(me, BLE_HS_FOREVER, &p, onEvent, nullptr); if (r) ESP_LOGW(TAG, "Couldn't search (%d)", r); }
  }
}
bool startHeart() {
  esp_err_t e = nvs_flash_init(); if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) { nvs_flash_erase(); e = nvs_flash_init(); }
  if (e == ESP_OK) e = nimble_port_init();
  if (e != ESP_OK) { ESP_LOGE(TAG, "Bluetooth didn't start (%s)", esp_err_to_name(e)); return false; }
  ble_hs_cfg.sync_cb = [] { if (!ble_hs_util_ensure_addr(0) && !ble_hs_id_infer_auto(0, &me)) synced = true; }; ble_hs_cfg.reset_cb = [](int) { synced = joining = false; conn = NONE; };
  ble_hs_cfg.store_status_cb = ble_store_util_status_rr; ble_hs_cfg.sm_io_cap = BLE_SM_IO_CAP_NO_IO; ble_hs_cfg.sm_bonding = 1; ble_hs_cfg.sm_sc = 1;
  ble_hs_cfg.sm_our_key_dist = ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
  ble_svc_gap_device_name_set("Halcyon Aetos"); ble_store_config_init(); up = true;
  nimble_port_freertos_init([](void*) { nimble_port_run(); nimble_port_freertos_deinit(); }); xTaskCreatePinnedToCore(heartTask, "heart", 4096, nullptr, 3, nullptr, 0); return true;
}
void stopHeart() { if (!up.exchange(false)) return; synced = false; if (!nimble_port_stop()) nimble_port_deinit(); }
void searchHeart(bool on) { std::lock_guard<std::mutex> g(lock); if (on && !searching) seen.clear(); searching = on; }
void useHeart(const HeartDevice& d) { std::lock_guard<std::mutex> g(lock); if (d.id != want.id) { live.at = -1e9; live.bpm = 0; } want = d; }
HeartNow heartNow() { std::lock_guard<std::mutex> g(lock); HeartNow n = live; n.found.clear(); const double t = seconds(); if (searching) for (auto& s : seen) if (s.heart && t - s.t < 20) n.found.push_back(s.d); return n; }
