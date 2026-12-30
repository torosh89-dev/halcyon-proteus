#include "canvas.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace aetos {
#include HALCYON_FONTS
void Canvas::clear(bool white) { memset(px, white ? 0xff : 0, sizeof px); }
void Canvas::invert() { for (auto& row : px) for (auto& b : row) b = ~b; }
void Canvas::box(int x, int y, int w, int h, bool white) { for (int j = y; j < y + h; j++) for (int i = x; i < x + w; i++) dot(i, j, white); }
void Canvas::round(int x, int y, int w, int h, int r, bool white) {
  for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) {
    const int dx = std::max({r - i, i - (w - 1 - r), 0}), dy = std::max({r - j, j - (h - 1 - r), 0});
    if (dx * dx + dy * dy <= r * r) dot(x + i, y + j, white);
  }
}
void Canvas::ring(int cx, int cy, int r, int thick, bool white) {
  for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) { const int d = x * x + y * y; if (d <= r * r && d >= (r - thick) * (r - thick)) dot(cx + x, cy + y, white); }
}
void Canvas::line(double x0, double y0, double x1, double y1, double k, bool white) {
  const double l = std::hypot(x1 - x0, y1 - y0); if (l < 0.5) return; const double nx = -(y1 - y0) / l * k / 2, ny = (x1 - x0) / l * k / 2;
  fill({{x0 + nx, y0 + ny}, {x1 + nx, y1 + ny}, {x1 - nx, y1 - ny}, {x0 - nx, y0 - ny}}, white);
}
void Canvas::fill(const std::vector<std::pair<double, double>>& p, bool white) {
  double lo = 1e9, hi = -1e9; for (auto& q : p) { lo = std::min(lo, q.second); hi = std::max(hi, q.second); }
  for (int y = std::max(0, (int)std::floor(lo)); y <= std::min(H - 1, (int)std::ceil(hi)); y++) {
    std::vector<double> xs; const double c = y + 0.5;
    for (size_t i = 0; i < p.size(); i++) { const auto &a = p[i], &b = p[(i + 1) % p.size()]; if ((a.second <= c) != (b.second <= c)) xs.push_back(a.first + (c - a.second) / (b.second - a.second) * (b.first - a.first)); }
    std::sort(xs.begin(), xs.end());
    for (size_t i = 0; i + 1 < xs.size(); i += 2) for (int x = std::ceil(xs[i] - 0.5); x < xs[i + 1] - 0.5; x++) dot(x, y, white);
  }
}
static const Glyph* glyph(const Font& f, char c) { for (int i = 0; i < f.n; i++) if (f.glyphs[i].code == (uint8_t)c) return &f.glyphs[i]; return nullptr; }
int Canvas::width(const Font& f, const std::string& s) { int w = 0; for (char c : s) if (auto g = glyph(f, c)) w += g->adv; return w; }
int Canvas::text(const Font& f, int x, int y, const std::string& s, bool white, Align a) {
  const int w = width(f, s); if (a == Align::Centre) x -= w / 2; if (a == Align::Right) x -= w;
  for (char c : s) if (auto g = glyph(f, c)) {
    const uint8_t* b = f.bits + g->at; const int stride = (g->w + 7) / 8;
    for (int j = 0; j < g->h; j++) for (int i = 0; i < g->w; i++) if (b[j * stride + (i >> 3)] & (0x80 >> (i & 7))) dot(x + g->x + i, y + g->y + j, white);
    x += g->adv;
  }
  return w;
}
std::vector<std::string> Canvas::lines(const Font& f, int w, const std::string& s) {
  std::vector<std::string> out; std::string cur; size_t i = 0;
  while (i < s.size()) {
    size_t e = s.find(' ', i); if (e == std::string::npos) e = s.size(); const std::string word = s.substr(i, e - i), next = cur.empty() ? word : cur + " " + word; i = e + 1;
    if (width(f, next) <= w || cur.empty()) cur = next; else { out.push_back(cur); cur = word; }
  }
  if (!cur.empty()) out.push_back(cur); return out;
}
int Canvas::wrap(const Font& f, int x, int y, int w, const std::string& s, int most, bool white, Align a) {
  auto l = lines(f, w, s); if ((int)l.size() > most) { l.resize(most); while (!l.back().empty() && width(f, l.back() + "...") > w) l.back().pop_back(); l.back() += "..."; }
  for (auto& t : l) { text(f, x, y, t, white, a); y += f.height; }
  return l.size() * f.height;
}
}  // namespace aetos
