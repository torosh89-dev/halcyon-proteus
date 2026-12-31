// Sharp LS027B7DH01, 400 x 240. Sends only the lines that changed. The screen needs its polarity flipped about once a second,
// or the picture slowly damages it, so call show() at least that often.
#include <cstring>
#include "board.hpp"
#include "drivers.hpp"
#include "esp_heap_caps.h"
using namespace aetos;
static spi_device_handle_t lcd; static uint8_t* buf; static Canvas* shown; static bool vcom, fresh = true;
static uint8_t mirror(uint8_t b) { b = b >> 4 | b << 4; b = (b & 0xCC) >> 2 | (b & 0x33) << 2; return (b & 0xAA) >> 1 | (b & 0x55) << 1; }
static void send(size_t n) { spi_transaction_t t = {}; t.length = n * 8; t.tx_buffer = buf; spi_device_transmit(lcd, &t); }
void startDisplay() {
  constexpr size_t MOST = 2 + Canvas::H * (Canvas::STRIDE + 2); buf = (uint8_t*)heap_caps_malloc(MOST, MALLOC_CAP_DMA); shown = new Canvas;
  spi_bus_config_t b = {}; b.sclk_io_num = pin::LCD_CLK; b.mosi_io_num = pin::LCD_DATA; b.miso_io_num = -1; b.quadwp_io_num = -1; b.quadhd_io_num = -1; b.max_transfer_sz = MOST; ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST, &b, SPI_DMA_CH_AUTO));
  spi_device_interface_config_t d = {}; d.clock_speed_hz = 2000000; d.mode = 0; d.spics_io_num = pin::LCD_CS; d.queue_size = 1; d.flags = SPI_DEVICE_POSITIVE_CS | SPI_DEVICE_HALFDUPLEX; d.cs_ena_pretrans = 12; d.cs_ena_posttrans = 8; ESP_ERROR_CHECK(spi_bus_add_device(SPI2_HOST, &d, &lcd));
  blankDisplay();
}
static uint8_t mode(uint8_t m) { vcom = !vcom; return m | (vcom ? 0x40 : 0); }
void blankDisplay() { buf[0] = mode(0x20); buf[1] = 0; send(2); fresh = true; }
void show(const Canvas& c) {
  size_t n = 0; buf[n++] = mode(0x80);
  for (int y = 0; y < Canvas::H; y++) if (fresh || memcmp(c.px[y], shown->px[y], Canvas::STRIDE)) { buf[n++] = mirror(y + 1); memcpy(buf + n, c.px[y], Canvas::STRIDE); n += Canvas::STRIDE; buf[n++] = 0; }
  if (n == 1) buf[0] &= 0x40;                           // nothing changed: just flip the polarity
  buf[n++] = 0; send(n); *shown = c; fresh = false;
}
