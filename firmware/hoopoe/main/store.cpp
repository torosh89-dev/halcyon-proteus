// Rows and settings, in the part of the chip's own memory that the program doesn't use.
#include <dirent.h>
#include <sys/stat.h>
#include <unistd.h>
#include <algorithm>
#include <cstdio>
#include "drivers.hpp"
#include "esp_log.h"
#include "esp_spiffs.h"
static bool mounted;
bool startStore() {
  esp_vfs_spiffs_conf_t c = {}; c.base_path = "/rows"; c.partition_label = "rows"; c.max_files = 4; c.format_if_mount_failed = true;
  const esp_err_t e = esp_vfs_spiffs_register(&c); mounted = e == ESP_OK; if (!mounted) ESP_LOGE("store", "No storage (%s)", esp_err_to_name(e)); return mounted;
}
static bool write(const std::string& path, const std::string& text, const char* how) {
  if (!mounted) return false;
  FILE* f = fopen(path.c_str(), how); if (!f) return false;
  bool ok = fwrite(text.data(), 1, text.size(), f) == text.size(); ok = !fflush(f) && !fsync(fileno(f)) && ok; return !fclose(f) && ok;
}
bool appendFile(const std::string& n, const std::string& t) { return write(ROOT + n, t, "a"); }
/** Written beside the old one and then swapped in, so flat batteries can't leave half a file. */
bool saveFile(const std::string& n, const std::string& t) { const std::string to = ROOT + n, part = to + "~"; if (!write(part, t, "w")) return false; unlink(to.c_str()); return !rename(part.c_str(), to.c_str()); }
std::string loadFile(const std::string& n) {
  if (!mounted) return "";
  FILE* f = fopen((ROOT + n).c_str(), "r"); if (!f) f = fopen((ROOT + n + "~").c_str(), "r"); if (!f) return "";          // power went between the two steps of a save
  std::string o; char b[256]; size_t k; while ((k = fread(b, 1, sizeof b, f)) && o.size() < 16000) o.append(b, k); fclose(f); return o;
}
void removeFile(const std::string& n) { if (mounted) { unlink((ROOT + n).c_str()); unlink((ROOT + n + "~").c_str()); } }
/** Every row with strokes or a summary, newest first. One cut short by flat batteries has strokes only. */
std::vector<std::string> savedRows() {
  std::vector<std::string> v; DIR* d = mounted ? opendir("/rows") : nullptr; if (!d) return v;
  while (dirent* e = readdir(d)) { const std::string n = e->d_name; const auto dot = n.rfind('.'); if (n.size() < 6 || n[0] != 'r' || dot == std::string::npos || (n.compare(dot, 4, ".bin") && n.compare(dot, 4, ".txt"))) continue; const std::string r = n.substr(1, dot - 1); if (std::find(v.begin(), v.end(), r) == v.end()) v.push_back(r); }
  closedir(d); std::sort(v.rbegin(), v.rend()); return v;
}
double roomLeft() { size_t all = 0, used = 0; if (!mounted || esp_spiffs_info("rows", &all, &used) != ESP_OK || !all) return 0; return used >= all ? 0 : 1 - (double)used / all; }
