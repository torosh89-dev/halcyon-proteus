# The sums and the heart rate radio come from Aëtos, so the two models can't drift apart.
set(A "../../aetos")
idf_component_register(
  SRCS "main.cpp" "sensors.cpp" "display.cpp" "store.cpp" "wifi.cpp" "../core/unit.cpp" "../core/outing.cpp" "../core/bird.cpp"
       "${A}/main/heart.cpp" "${A}/core/signal.cpp" "${A}/core/course.cpp" "${A}/core/hal.cpp" "${A}/core/session.cpp" "${A}/core/canvas.cpp"
  INCLUDE_DIRS "." "../core" "${A}/core" "${A}/main"
  EMBED_FILES "../web/index.html" "../../../media/fredoka.woff2"
  REQUIRES esp_driver_uart esp_driver_i2c esp_driver_spi esp_driver_gpio esp_adc esp_timer spiffs bt nvs_flash esp_wifi esp_netif esp_event esp_http_server app_update esp_app_format)
target_compile_definitions(${COMPONENT_LIB} PRIVATE HALCYON_W=128 HALCYON_H=64 HALCYON_FONTS="../../hoopoe/core/fonts.inc" HALCYON_NAME="Halcyon Hoopoe")
target_compile_options(${COMPONENT_LIB} PRIVATE -std=gnu++17 -Wno-misleading-indentation -Wno-format-truncation -Wno-missing-field-initializers)
