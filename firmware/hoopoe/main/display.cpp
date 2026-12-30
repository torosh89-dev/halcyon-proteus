// EA DOGL128-6, 128 x 64, with an ST7565R inside. The start-up commands are the ones the open source u8g2 library uses for this maker's
// 128 x 64 DOG screens on 3.3 V. The maker's datasheet couldn't be opened while writing this, so check them against it.
#include <algorithm>
#include <cstring>
#include "board.hpp"
#include "drivers.hpp"
#include "driver/spi_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
using namespace aetos;
static spi_device_handle_t lcd; static uint8_t shown[8][128]; static bool fresh = true, turned = false;
static void send(const uint8_t* b, size_t n, bool picture) { gpio_set_level(pin::LCD_A0, picture); spi_transaction_t t = {}; t.length = n * 8; t.tx_buffer = b; ESP_ERROR_CHECK(spi_device_polling_transmit(lcd, &t)); }
static void command(std::initializer_list<uint8_t> c) { uint8_t b[24]; std::copy(c.begin(), c.end(), b); send(b, c.size(), false); }
void startDisplay() {
  gpio_config_t io = {}; io.pin_bit_mask = 1ull << pin::LCD_A0 | 1ull << pin::LCD_RESET; io.mode = GPIO_MODE_OUTPUT; ESP_ERROR_CHECK(gpio_config(&io));
  spi_bus_config_t b = {}; b.sclk_io_num = pin::LCD_CLK; b.mosi_io_num = pin::LCD_DATA; b.miso_io_num = -1; b.quadwp_io_num = -1; b.quadhd_io_num = -1; b.max_transfer_sz = 256; ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST, &b, SPI_DMA_CH_AUTO));
  spi_device_interface_config_t d = {}; d.clock_speed_hz = 4000000; d.mode = 3; d.spics_io_num = pin::LCD_CS; d.queue_size = 1; ESP_ERROR_CHECK(spi_bus_add_device(SPI2_HOST, &d, &lcd));
  gpio_set_level(pin::LCD_RESET, 0); vTaskDelay(pdMS_TO_TICKS(5)); gpio_set_level(pin::LCD_RESET, 1); vTaskDelay(pdMS_TO_TICKS(5));
  // Top line 0, normal picture, 1/9 bias, booster and regulator on, 4x boost, resistor ratio 7, contrast, no static indicator
  command({0x40, 0xA1, 0xC0, 0xA6, 0xA2, 0x2F, 0xF8, 0x00, 0x27, 0x81, 0x16, 0xAC, 0x00}); vTaskDelay(pdMS_TO_TICKS(50)); fresh = true;
}
void setScreen(int contrast, bool flip) { command({0x81, (uint8_t)(6 + contrast * 3), (uint8_t)(flip ? 0xA0 : 0xA1), (uint8_t)(flip ? 0xC8 : 0xC0)}); if (flip != turned) fresh = true; turned = flip; }
/** The screen takes eight rows at a time, one byte a column with the top row lowest. Sends only what changed. */
void show(const Canvas& c) {
  for (int page = 0; page < 8; page++) {
    uint8_t row[128]; for (int x = 0; x < 128; x++) { uint8_t v = 0; for (int y = 0; y < 8; y++) if (!(c.px[page * 8 + y][x >> 3] & (0x80 >> (x & 7)))) v |= 1 << y; row[x] = v; }
    if (!fresh && !memcmp(row, shown[page], 128)) continue;
    memcpy(shown[page], row, 128); const int from = turned ? 4 : 0;       // the chip has 132 columns and the glass 128
    command({(uint8_t)(0xB0 | page), (uint8_t)(0x10 | from >> 4), (uint8_t)(from & 15)}); send(row, 128, true);
  }
  if (fresh) command({0xA4, 0xAF}); fresh = false;
}
void sleepDisplay() { command({0xAC, 0x00, 0xAE, 0xA5}); }                      // all points on with the display off is its low power state
