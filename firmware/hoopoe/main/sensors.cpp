// Motion (LIS3DH), GPS (ATGM336H), the two keys that share a pin and the battery level.
#include <atomic>
#include "board.hpp"
#include "clock.hpp"
#include "drivers.hpp"
#include "driver/i2c_master.h"
#include "driver/uart.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
using namespace hoopoe;
static const char* TAG = "sensors";

// ---------------------------------------------------------------- motion: 100 samples a second, 4 g full scale. The sensor holds the last 32 itself, so saving a file doesn't lose any.

static i2c_master_dev_handle_t imu; static std::function<void(double, Vec3)> onMotion; static std::atomic<bool> motionOn{false};
static bool put(uint8_t reg, uint8_t v) { const uint8_t b[] = {reg, v}; return i2c_master_transmit(imu, b, 2, 50) == ESP_OK; }
static bool get(uint8_t reg, uint8_t* to, size_t n) { if (n > 1) reg |= 0x80; return i2c_master_transmit_receive(imu, &reg, 1, to, n, 50) == ESP_OK; }
static bool configure() {
  uint8_t who = 0; if (!get(0x0F, &who, 1) || who != 0x33) return false;
  return put(0x20, 0x57) && put(0x21, 0x00) && put(0x23, 0x98) && put(0x24, 0x40) && put(0x2E, 0x00) && put(0x2E, 0x80);       // 100 Hz, no filter, whole readings at 4 g in fine mode, store on, emptied, then streaming
}
static void motionTask(void*) {
  SampleClock clock(100); int misses = 0;
  for (;; vTaskDelay(pdMS_TO_TICKS(50))) {
    if (!motionOn) continue;
    uint8_t st = 0, b[6]; if (!get(0x2F, &st, 1)) { if (++misses > 20) { ESP_LOGW(TAG, "Motion sensor stopped answering. Restarting it"); configure(); misses = 0; } continue; }
    misses = 0; const int n = (st & 0x1F) + (st & 0x40 ? 1 : 0); clock.read(n, seconds());
    for (int i = 0; i < n && get(0x28, b, 6); i++) { auto v = [&](int k) { return (int16_t)(b[k * 2] | b[k * 2 + 1] << 8) / 16 * 0.002 * 9.80665; }; onMotion(clock.each(i), {v(0), v(1), v(2)}); }
  }
}
bool startMotion(std::function<void(double, Vec3)> on) {
  onMotion = std::move(on); i2c_master_bus_config_t bus = {}; bus.i2c_port = I2C_NUM_0; bus.sda_io_num = pin::SDA; bus.scl_io_num = pin::SCL; bus.clk_source = I2C_CLK_SRC_DEFAULT; bus.glitch_ignore_cnt = 7; bus.flags.enable_internal_pullup = true;
  i2c_master_bus_handle_t h; ESP_ERROR_CHECK(i2c_new_master_bus(&bus, &h));
  for (uint16_t addr : {0x18, 0x19}) {
    i2c_device_config_t dev = {}; dev.dev_addr_length = I2C_ADDR_BIT_LEN_7; dev.device_address = addr; dev.scl_speed_hz = 400000;
    ESP_ERROR_CHECK(i2c_master_bus_add_device(h, &dev, &imu)); if (configure()) { motionOn = true; xTaskCreate(motionTask, "motion", 3584, nullptr, 12, nullptr); return true; } i2c_master_bus_rm_device(imu);
  }
  ESP_LOGE(TAG, "No LIS3DH on SDA %d, SCL %d", pin::SDA, pin::SCL); return false;
}
void stopMotion() { if (motionOn.exchange(false)) { vTaskDelay(pdMS_TO_TICKS(60)); put(0x20, 0x00); } }

// ---------------------------------------------------------------- GPS

static std::function<void(const Reading&)> onGps;
void gpsPower(bool on) { gpio_set_level(pin::GPS_POWER, !on); }
static void gpsTask(void*) {
  constexpr uart_port_t U = UART_NUM_1; NmeaParser p; uint8_t b[128]; bool fast = true;
  auto write = [&](const std::string& s) { uart_write_bytes(U, s.data(), s.size()); uart_wait_tx_done(U, pdMS_TO_TICKS(300)); vTaskDelay(pdMS_TO_TICKS(120)); };
  // It wakes at 9600. If it doesn't take the faster speed, stay at 9600.
  auto setup = [&] { uart_set_baudrate(U, 9600); if (fast) { write(NmeaParser::faster()); uart_set_baudrate(U, NmeaParser::FAST); vTaskDelay(pdMS_TO_TICKS(50)); } write(NmeaParser::setup()); uart_flush_input(U); };
  vTaskDelay(pdMS_TO_TICKS(800)); setup(); double heard = seconds();
  for (;;) {
    const int n = uart_read_bytes(U, b, 1, pdMS_TO_TICKS(200)); int more = 0; if (n > 0) { size_t have = 0; uart_get_buffered_data_len(U, &have); more = uart_read_bytes(U, b + 1, std::min(have, sizeof b - 1), 0); }
    const double t = seconds(); for (int i = 0; i < n + std::max(more, 0); i++) if (auto r = p.feed(b[i], t)) { heard = t; onGps(*r); }
    if (t - heard > 5) { ESP_LOGW(TAG, "Nothing from the GPS. Setting it up again"); fast = !fast; setup(); heard = seconds(); }
  }
}
void startGps(std::function<void(const Reading&)> on) {
  onGps = std::move(on); uart_config_t c = {}; c.baud_rate = 9600; c.data_bits = UART_DATA_8_BITS; c.parity = UART_PARITY_DISABLE; c.stop_bits = UART_STOP_BITS_1; c.flow_ctrl = UART_HW_FLOWCTRL_DISABLE; c.source_clk = UART_SCLK_DEFAULT;
  ESP_ERROR_CHECK(uart_driver_install(UART_NUM_1, 1024, 0, 0, nullptr, 0)); ESP_ERROR_CHECK(uart_param_config(UART_NUM_1, &c)); ESP_ERROR_CHECK(uart_set_pin(UART_NUM_1, pin::GPS_TX, pin::GPS_RX, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE));
  xTaskCreate(gpsTask, "gps", 4096, nullptr, 10, nullptr);
}

// ---------------------------------------------------------------- the shared key pin, and the battery

static adc_oneshot_unit_handle_t adc; static adc_cali_handle_t cal[2]; static bool adcOk = false;
void startAnalogue() {
  adc_oneshot_unit_init_cfg_t u = {}; u.unit_id = ADC_UNIT_1; adc_oneshot_chan_cfg_t c = {}; c.atten = ADC_ATTEN_DB_12; c.bitwidth = ADC_BITWIDTH_DEFAULT; adcOk = adc_oneshot_new_unit(&u, &adc) == ESP_OK; int i = 0;
  for (int ch : {pin::KEYS_CH, pin::BATTERY_CH}) { adc_cali_curve_fitting_config_t f = {}; f.unit_id = ADC_UNIT_1; f.chan = (adc_channel_t)ch; f.atten = ADC_ATTEN_DB_12; f.bitwidth = ADC_BITWIDTH_DEFAULT; adcOk = adcOk && adc_oneshot_config_channel(adc, (adc_channel_t)ch, &c) == ESP_OK && adc_cali_create_scheme_curve_fitting(&f, &cal[i++]) == ESP_OK; }
  if (!adcOk) ESP_LOGE(TAG, "Can't read the Lap and Mode keys");
}
static int millivolts(int ch, int which, int times) { int sum = 0, r = 0, mv = 0; for (int i = 0; i < times; i++) { if (adc_oneshot_read(adc, (adc_channel_t)ch, &r) != ESP_OK) return -1; sum += r; } return adc_cali_raw_to_voltage(cal[which], sum / times, &mv) == ESP_OK ? mv : -1; }
/** About 3.3 V with neither key down, 1.65 V with Lap, 0 V with Mode. */
int analogueKey() { const int mv = adcOk ? millivolts(pin::KEYS_CH, 0, 2) : -1; return mv < 0 || mv > 2150 ? 0 : mv > 900 ? 1 : 2; }
double batteryVolts() {
  static double smooth = aetos::kNaN; const int mv = adcOk ? millivolts(pin::BATTERY_CH, 1, 16) : -1; const double v = mv * 2 / 1000.0; if (mv < 0 || v < 1.5) return smooth = aetos::kNaN;        // nothing connected
  return smooth = std::isnan(smooth) ? v : smooth + 0.2 * (v - smooth);
}
