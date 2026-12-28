// Motion (LSM6DSOX), GPS (u-blox M10) and the battery level.
#include "board.hpp"
#include "driver/i2c_master.h"
#include "driver/uart.h"
#include "drivers.hpp"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
using namespace aetos;
static const char* TAG = "sensors";

// ---------------------------------------------------------------- motion: 104 samples a second, 4 g and 500 degrees a second full scale

static i2c_master_dev_handle_t imu; static SemaphoreHandle_t ready; static std::function<void(const MotionSample&)> onMotion;
static bool put(uint8_t reg, uint8_t v) { const uint8_t b[] = {reg, v}; return i2c_master_transmit(imu, b, 2, 50) == ESP_OK; }
static bool get(uint8_t reg, uint8_t* to, size_t n) { return i2c_master_transmit_receive(imu, &reg, 1, to, n, 50) == ESP_OK; }
static bool configure() {
  uint8_t who = 0; if (!get(0x0F, &who, 1) || who != 0x6C) return false;
  if (!put(0x12, 0x01)) return false;
  vTaskDelay(pdMS_TO_TICKS(20));
  return put(0x12, 0x44) && put(0x10, 0x48) && put(0x11, 0x44) && put(0x0D, 0x01);      // whole readings only; accelerometer; gyro; signal on INT1
}
static void IRAM_ATTR motionReady(void*) { BaseType_t woke = pdFALSE; xSemaphoreGiveFromISR(ready, &woke); portYIELD_FROM_ISR(woke); }
static void motionTask(void*) {
  int misses = 0;
  for (;;) {
    xSemaphoreTake(ready, pdMS_TO_TICKS(10));           // the timeout keeps it going even with INT1 not wired
    const double t = seconds(); uint8_t st = 0, b[12];
    if (!get(0x1E, &st, 1)) { if (++misses > 100) { ESP_LOGW(TAG, "Motion sensor stopped answering. Restarting it"); configure(); misses = 0; } continue; }
    misses = 0; if (!(st & 1) || !get(0x22, b, 12)) continue;
    auto v = [&](int i) { return (double)(int16_t)(b[i * 2] | b[i * 2 + 1] << 8); }; constexpr double G = 0.0175, A = 0.000122 * 9.80665;
    onMotion({t, {v(3) * A, v(4) * A, v(5) * A}, {v(0) * G, v(1) * G, v(2) * G}});
  }
}
bool startMotion(std::function<void(const MotionSample&)> on) {
  onMotion = std::move(on); ready = xSemaphoreCreateBinary();
  i2c_master_bus_config_t bus = {}; bus.i2c_port = I2C_NUM_0; bus.sda_io_num = pin::SDA; bus.scl_io_num = pin::SCL; bus.clk_source = I2C_CLK_SRC_DEFAULT; bus.glitch_ignore_cnt = 7; bus.flags.enable_internal_pullup = true;
  i2c_master_bus_handle_t h; ESP_ERROR_CHECK(i2c_new_master_bus(&bus, &h)); bool found = false;
  for (uint16_t addr : {0x6A, 0x6B}) {
    i2c_device_config_t dev = {}; dev.dev_addr_length = I2C_ADDR_BIT_LEN_7; dev.device_address = addr; dev.scl_speed_hz = 400000;
    ESP_ERROR_CHECK(i2c_master_bus_add_device(h, &dev, &imu)); if (configure()) { found = true; break; } i2c_master_bus_rm_device(imu);
  }
  if (!found) { ESP_LOGE(TAG, "No LSM6DSOX on SDA %d, SCL %d", pin::SDA, pin::SCL); return false; }
  gpio_config_t io = {}; io.pin_bit_mask = 1ull << pin::MOTION_INT; io.mode = GPIO_MODE_INPUT; io.pull_down_en = GPIO_PULLDOWN_ENABLE; io.intr_type = GPIO_INTR_POSEDGE; ESP_ERROR_CHECK(gpio_config(&io));
  gpio_install_isr_service(0); ESP_ERROR_CHECK(gpio_isr_handler_add(pin::MOTION_INT, motionReady, nullptr));
  xTaskCreatePinnedToCore(motionTask, "motion", 4096, nullptr, 12, nullptr, 0); return true;
}

// ---------------------------------------------------------------- GPS

static std::function<void(const GpsReading&)> onGps;
static void gpsTask(void*) {
  constexpr uart_port_t U = UART_NUM_1; constexpr int FAST = 115200; UbxParser p; double heard = 0; uint8_t b[256];
  auto setup = [&] {                                    // it may wake at any of these speeds, depending on its firmware and backup battery
    for (int baud : {9600, 38400, FAST}) { uart_set_baudrate(U, baud); const auto m = UbxParser::setup(FAST); uart_write_bytes(U, m.data(), m.size()); uart_wait_tx_done(U, pdMS_TO_TICKS(300)); vTaskDelay(pdMS_TO_TICKS(120)); }
    uart_flush_input(U); heard = seconds();
  };
  vTaskDelay(pdMS_TO_TICKS(500)); setup();
  for (;;) {
    const int n = uart_read_bytes(U, b, 1, pdMS_TO_TICKS(200)); int more = 0; if (n > 0) { size_t have = 0; uart_get_buffered_data_len(U, &have); more = uart_read_bytes(U, b + 1, std::min(have, sizeof b - 1), 0); }
    const double t = seconds(); for (int i = 0; i < n + std::max(more, 0); i++) if (auto r = p.feed(b[i], t)) { heard = t; onGps(*r); }
    if (t - heard > 5) { ESP_LOGW(TAG, "Nothing from the GPS. Setting it up again"); setup(); }
  }
}
void startGps(std::function<void(const GpsReading&)> on) {
  onGps = std::move(on); uart_config_t c = {}; c.baud_rate = 9600; c.data_bits = UART_DATA_8_BITS; c.parity = UART_PARITY_DISABLE; c.stop_bits = UART_STOP_BITS_1; c.flow_ctrl = UART_HW_FLOWCTRL_DISABLE; c.source_clk = UART_SCLK_DEFAULT;
  ESP_ERROR_CHECK(uart_driver_install(UART_NUM_1, 2048, 0, 0, nullptr, 0)); ESP_ERROR_CHECK(uart_param_config(UART_NUM_1, &c)); ESP_ERROR_CHECK(uart_set_pin(UART_NUM_1, pin::GPS_TX, pin::GPS_RX, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE));
  xTaskCreatePinnedToCore(gpsTask, "gps", 6144, nullptr, 10, nullptr, 0);
}

// ---------------------------------------------------------------- battery: one lithium cell, read through two equal resistors

double batteryLevel() {
  static adc_oneshot_unit_handle_t adc; static adc_cali_handle_t cal; static bool ok = false, tried = false; static double smooth = kNaN;
  if (!tried) {
    tried = true; adc_oneshot_unit_init_cfg_t u = {}; u.unit_id = ADC_UNIT_1; adc_oneshot_chan_cfg_t c = {}; c.atten = ADC_ATTEN_DB_12; c.bitwidth = ADC_BITWIDTH_DEFAULT; adc_cali_curve_fitting_config_t f = {}; f.unit_id = ADC_UNIT_1; f.chan = (adc_channel_t)pin::BATTERY_CH; f.atten = ADC_ATTEN_DB_12; f.bitwidth = ADC_BITWIDTH_DEFAULT;
    ok = adc_oneshot_new_unit(&u, &adc) == ESP_OK && adc_oneshot_config_channel(adc, (adc_channel_t)pin::BATTERY_CH, &c) == ESP_OK && adc_cali_create_scheme_curve_fitting(&f, &cal) == ESP_OK;
  }
  if (!ok) return kNaN;
  int sum = 0, mv = 0; for (int i = 0; i < 16; i++) { int r = 0; if (adc_oneshot_read(adc, (adc_channel_t)pin::BATTERY_CH, &r) != ESP_OK) return kNaN; sum += r; }
  if (adc_cali_raw_to_voltage(cal, sum / 16, &mv) != ESP_OK) return kNaN;
  const double v = mv * 2 / 1000.0; if (v < 2.5) { smooth = kNaN; return kNaN; }          // nothing connected
  smooth = std::isnan(smooth) ? v : smooth + 0.1 * (v - smooth);
  static const double CURVE[][2] = {{3.3, 0}, {3.6, 0.1}, {3.7, 0.3}, {3.8, 0.5}, {3.95, 0.75}, {4.15, 1}};        // typical resting voltages: a rough guide
  if (smooth <= 3.3) return 0; for (int i = 1; i < 6; i++) if (smooth < CURVE[i][0]) return CURVE[i - 1][1] + (smooth - CURVE[i - 1][0]) / (CURVE[i][0] - CURVE[i - 1][0]) * (CURVE[i][1] - CURVE[i - 1][1]); return 1;
}
