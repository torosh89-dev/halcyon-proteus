// A black and white picture, one bit a dot, 1 = white. 400 x 240 for the Sharp memory screen unless a model sets its own size.
#pragma once
#ifndef HALCYON_W
#define HALCYON_W 400
#define HALCYON_H 240
#define HALCYON_FONTS "fonts.inc"
#endif
#include <cstdint>
#include <string>
#include <vector>

namespace aetos {
struct Glyph { uint16_t code; uint32_t at; uint8_t w, h; int16_t x, y; uint8_t adv; };
struct Font { const uint8_t* bits; const Glyph* glyphs; int n, ascent, height; };
extern const Font SMALL, BODY, TITLE, NUM, HUGE;
enum class Align { Left, Centre, Right };

class Canvas {
 public:
  static constexpr int W = HALCYON_W, H = HALCYON_H, STRIDE = W / 8;
  uint8_t px[H][STRIDE];
  void clear(bool white = true);
  void dot(int x, int y, bool white) { if (x < 0 || y < 0 || x >= W || y >= H) return; const uint8_t m = 0x80 >> (x & 7); if (white) px[y][x >> 3] |= m; else px[y][x >> 3] &= ~m; }
  void box(int x, int y, int w, int h, bool white);
  void round(int x, int y, int w, int h, int r, bool white);
  void ring(int cx, int cy, int r, int thick, bool white);
  void line(double x0, double y0, double x1, double y1, double thick, bool white);
  void fill(const std::vector<std::pair<double, double>>& pts, bool white);
  void invert();
  static int width(const Font& f, const std::string& s);
  /** y is the top of the line. Returns the width drawn. */
  int text(const Font& f, int x, int y, const std::string& s, bool white = false, Align a = Align::Left);
  /** Breaks the words over lines no wider than w. Returns the height used. */
  int wrap(const Font& f, int x, int y, int w, const std::string& s, int maxLines, bool white = false, Align a = Align::Left);
  static std::vector<std::string> lines(const Font& f, int w, const std::string& s);
};
}  // namespace aetos
