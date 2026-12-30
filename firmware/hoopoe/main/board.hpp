// Which wire goes where, for an ESP32-C3 SuperMini. The same table as in Hoopoe's Build it pages.
#pragma once
#include "driver/gpio.h"

namespace pin {
constexpr gpio_num_t START = GPIO_NUM_0;                                        // to GND. Also wakes the chip, which only pins 0 to 5 can
constexpr int KEYS_CH = 1;                                                      // GPIO1: 10k up to 3V3. MODE joins it to GND, LAP joins it to GND through 10k
constexpr gpio_num_t GPS_POWER = GPIO_NUM_2;                                    // low switches the GPS on, through a PNP transistor
constexpr int BATTERY_CH = 3;                                                   // GPIO3: the three cells through two equal resistors
constexpr gpio_num_t LCD_CLK = GPIO_NUM_4, LCD_A0 = GPIO_NUM_5, LCD_DATA = GPIO_NUM_6, LCD_CS = GPIO_NUM_7, LCD_RESET = GPIO_NUM_10;
constexpr gpio_num_t SDA = GPIO_NUM_8, SCL = GPIO_NUM_9;                        // LIS3DH
constexpr gpio_num_t GPS_TX = GPIO_NUM_21, GPS_RX = GPIO_NUM_20;                // to the GPS's RX, from its TX
}
