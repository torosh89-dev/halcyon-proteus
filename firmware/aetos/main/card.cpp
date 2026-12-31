// The memory card. A file is written beside the old one and then swapped in, so a flat battery can't leave half a file.
#include <sys/stat.h>
#include <unistd.h>
#include <cstdio>
#include "board.hpp"
#include "driver/sdspi_host.h"
#include "drivers.hpp"
#include "esp_log.h"
#include "esp_vfs_fat.h"
static bool mounted, good, bus; static sdmmc_card_t* card;
bool cardMounted() { return mounted; }
bool cardOk() { return mounted && good; }
bool startCard() {
  if (!bus) { spi_bus_config_t b = {}; b.sclk_io_num = pin::SD_CLK; b.mosi_io_num = pin::SD_MOSI; b.miso_io_num = pin::SD_MISO; b.quadwp_io_num = -1; b.quadhd_io_num = -1; b.max_transfer_sz = 16384; gpio_set_pull_mode(pin::SD_MISO, GPIO_PULLUP_ONLY); if (spi_bus_initialize(SPI3_HOST, &b, SPI_DMA_CH_AUTO) != ESP_OK) return false; bus = true; }
  sdmmc_host_t host = SDSPI_HOST_DEFAULT(); host.slot = SPI3_HOST; sdspi_device_config_t dev = SDSPI_DEVICE_CONFIG_DEFAULT(); dev.host_id = SPI3_HOST; dev.gpio_cs = pin::SD_CS;
  esp_vfs_fat_sdmmc_mount_config_t m = {}; m.max_files = 6; m.format_if_mount_failed = false; m.allocation_unit_size = 0;
  const esp_err_t e = esp_vfs_fat_sdspi_mount("/sd", &host, &dev, &m, &card); mounted = good = e == ESP_OK; if (!mounted) ESP_LOGE("card", "No usable card (%s). It must be FAT32", esp_err_to_name(e)); return mounted;
}
static void folders(const std::string& path) { for (size_t i = path.find('/', 4); i != std::string::npos; i = path.find('/', i + 1)) mkdir(path.substr(0, i).c_str(), 0777); }
static bool write(const std::string& path, const std::string& text, const char* how) {
  if (!mounted) return false;
  folders(path); FILE* f = fopen(path.c_str(), how); if (!f) return good = false;
  bool ok = fwrite(text.data(), 1, text.size(), f) == text.size(); ok = !fflush(f) && !fsync(fileno(f)) && ok; ok = !fclose(f) && ok; return good = ok;
}
bool appendFile(const std::string& name, const std::string& text) { return write(ROOT + name, text, "a"); }
bool saveFile(const std::string& name, const std::string& text) {
  const std::string to = ROOT + name, part = to + ".new"; if (!write(part, text, "w")) return false;
  unlink(to.c_str()); return good = !rename(part.c_str(), to.c_str());
}
bool exists(const std::string& name) { struct stat s; return mounted && !stat((ROOT + name).c_str(), &s); }
std::string loadFile(const std::string& name) {
  if (!mounted) return "";
  FILE* f = fopen((ROOT + name).c_str(), "r"); if (!f) f = fopen((ROOT + name + ".new").c_str(), "r"); if (!f) return "";          // power went between the two steps of a save
  std::string o; char b[256]; size_t n; while ((n = fread(b, 1, sizeof b, f)) && o.size() < 20000) o.append(b, n); fclose(f); return o;
}
