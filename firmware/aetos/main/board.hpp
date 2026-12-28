// Which wire goes where, for an ESP32-S3-DevKitC-1 N16R8. The memory chip uses 26 to 37, so nothing here does.
#pragma once
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_timer.h"

namespace pin {
constexpr gpio_num_t START = GPIO_NUM_16, LAP = GPIO_NUM_2, TALK = GPIO_NUM_42;               // each key joins its pin to GND
constexpr gpio_num_t SDA = GPIO_NUM_8, SCL = GPIO_NUM_9, MOTION_INT = GPIO_NUM_7;             // LSM6DSOX
constexpr gpio_num_t GPS_TX = GPIO_NUM_17, GPS_RX = GPIO_NUM_18;                              // to the GPS's RX, from its TX
constexpr gpio_num_t LCD_CLK = GPIO_NUM_12, LCD_DATA = GPIO_NUM_11, LCD_CS = GPIO_NUM_10;     // Sharp memory screen
constexpr gpio_num_t SD_CLK = GPIO_NUM_13, SD_MOSI = GPIO_NUM_14, SD_MISO = GPIO_NUM_21, SD_CS = GPIO_NUM_47;
constexpr gpio_num_t AMP_BCLK = GPIO_NUM_4, AMP_LRC = GPIO_NUM_5, AMP_DATA = GPIO_NUM_6, AMP_ON = GPIO_NUM_15;       // MAX98357A
constexpr gpio_num_t POWER = GPIO_NUM_38;               // high while running: switches the screen, sensors, card and amplifier on
constexpr int BATTERY_CH = 0;                           // GPIO1: the battery through two equal resistors
}
inline double seconds() { return esp_timer_get_time() / 1e6; }
