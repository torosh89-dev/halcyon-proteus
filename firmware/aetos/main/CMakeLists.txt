idf_component_register(
  SRCS "main.cpp" "sensors.cpp" "display.cpp" "audio.cpp" "card.cpp" "heart.cpp"
       "../core/signal.cpp" "../core/course.cpp" "../core/hal.cpp" "../core/session.cpp" "../core/canvas.cpp" "../core/voice.cpp" "../core/unit.cpp"
  INCLUDE_DIRS "." "../core"
  REQUIRES esp_driver_uart esp_driver_i2c esp_driver_spi esp_driver_i2s esp_driver_gpio esp_driver_sdspi sdmmc fatfs esp_adc esp_timer esp_psram bt nvs_flash)
target_compile_options(${COMPONENT_LIB} PRIVATE -std=gnu++17 -O2 -Wno-misleading-indentation -Wno-format-truncation)
