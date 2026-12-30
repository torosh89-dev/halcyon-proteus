#include "unit.hpp"
#include <algorithm>
#include <cstdio>
#include <sstream>

namespace hoopoe {
using namespace aetos; using std::string; using std::to_string;
extern const uint8_t BIRD[]; extern const int BIRD_W, BIRD_H;
static const Workout WORKOUTS[] = {{Kind::Distance, 500}, {Kind::Distance, 1000}, {Kind::Distance, 2000}, {Kind::Distance, 5000}, {Kind::Distance, 500, 4, 120}, {Kind::Distance, 250, 8, 60}, {Kind::Time, 240, 4, 120}, {Kind::Time, 1200}, {Kind::Strokes, 20, 5, 60, 0, 0, true}};
static string amount(Kind k, double n) { return k == Kind::Distance ? to_string(rnd(n)) + " m" : k == Kind::Time ? to_string(rnd(n / 60)) + " min" : to_string(rnd(n)) + " strokes"; }
static string label(const Workout& w) { return (w.reps > 1 ? to_string(w.reps) + " x " : "") + amount(w.kind, w.amount) + (w.reps > 1 ? ", " + fmtTime(w.rest) : ""); }
static const int HEART_AT = 1;                          // where Heart rate sits in Settings

string Settings::write() const {
  char b[260]; snprintf(b, sizeof b, "window=%d\ncontrast=%d\nview=%d\nnimh=%d\nflip=%d\nheart=%.20s\nheart_name=%.22s\n", window, contrast, view, nimh, flip, heart.id.c_str(), heart.name.c_str()); return b;
}
void Settings::read(const string& text) {
  std::istringstream in(text); string l; auto in_ = [](int v, int a, int b) { return std::min(std::max(v, a), b); };
  while (std::getline(in, l)) {
    const auto e = l.find('='); if (e == string::npos) continue; const string k = l.substr(0, e), x = l.substr(e + 1); const int v = atoi(x.c_str());
    if (k == "window") window = in_(v, 1, 8); if (k == "contrast") contrast = in_(v, 0, 10); if (k == "view") view = in_(v, 0, 3); if (k == "nimh") nimh = v; if (k == "flip") flip = v;
    if (k == "heart") heart.id = x.size() >= 14 && x[1] == '-' ? x.substr(0, 14) : ""; if (k == "heart_name") heart.name = heartName(x.data(), x.size());
  }
}
string Summary::write() const {
  char b[260]; snprintf(b, sizeof b, "distance_m=%.1f\ntime_s=%.1f\nstrokes=%d\naverage_rate=%s\naverage_split=%s\n", dist, time, strokes, std::isfinite(rate) ? fixed1(rate).c_str() : "", fmtSplit(split).c_str()); string o = b;
  if (heart) o += "average_heart_rate=" + to_string(heart) + "\nhighest_heart_rate=" + to_string(heartMax) + "\n";
  for (auto& l : lines) o += l + "\n"; return o;
}
Summary Summary::read(const string& text) {
  Summary s; std::istringstream in(text); string l;
  while (std::getline(in, l)) {
    const auto e = l.find('='); if (e == string::npos) continue; const string k = l.substr(0, e); const char* v = l.c_str() + e + 1;
    if (k == "distance_m") s.dist = atof(v); else if (k == "time_s") s.time = atof(v); else if (k == "strokes") s.strokes = atoi(v); else if (k == "average_rate") { if (*v) s.rate = atof(v); }
    else if (k == "average_heart_rate") s.heart = atoi(v); else if (k == "highest_heart_rate") s.heartMax = atoi(v); else if (k != "average_split" && s.lines.size() < 200) s.lines.push_back(l);
  }
  if (s.dist > 20) s.split = s.time / s.dist * 500; return s;
}
string strokesFile(const string& r) { return "r" + r + ".bin"; }
string summaryFile(const string& r) { return "r" + r + ".txt"; }
/** "20261228-071502" becomes "28 Dec 07:15". GPS time is UTC. */
string rowTitle(const string& r) {
  static const char* M[] = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"}; int m = 0, d = 0, h = 0, n = 0;
  if (r.size() == 15 && r[8] == '-' && sscanf(r.c_str() + 4, "%2d%2d-%2d%2d", &m, &d, &h, &n) == 4 && m >= 1 && m <= 12) { char b[40]; snprintf(b, sizeof b, "%d %s %02d:%02d", d, M[m - 1], h, n); return b; }
  return "Row " + (r.rfind("no-gps-", 0) == 0 ? to_string(atoi(r.c_str() + 7)) : r);
}

Unit::Unit(Platform& p) : hw(p) { set.read(hw.load("settings.txt")); hw.screen(set.contrast, set.flip); hw.heartUse(set.heart); }
void Unit::saveSettings() { if (!hw.save("settings.txt", set.write())) tell("Couldn't save that"); hw.screen(set.contrast, set.flip); }
void Unit::go(Page p, int to) { if ((p == Page::Heart) != (page == Page::Heart)) hw.heartSearch(p == Page::Heart); if ((p == Page::Wifi) != (page == Page::Wifi)) hw.wifi(p == Page::Wifi); page = p; at = to; if (p == Page::Rows) rows = hw.rows(); }
void Unit::turnOff() { page = Page::Off; hw.powerOff(); }

// ---------------------------------------------------------------- sensors and time

void Unit::imu(double t, Vec3 a) { if (s && !sim) s->imu(t, a); }
void Unit::fix(const Fix& f) { lastFix = f; haveFix = true; if (f.speed > 1.2) movedAt = now; if (s && !sim) s->fix(f); }
/** Devices keep their place in the list while you're choosing, so the one under the cursor never changes. */
void Unit::heart(const HeartNow& h) {
  auto old = std::move(beat.found); beat = h; if (page != Page::Heart) return;
  for (auto& d : beat.found) { bool have = false; for (auto& o : old) if (o.id == d.id) { have = true; if (!d.name.empty()) o.name = d.name; } if (!have && old.size() < 12) old.push_back(d); }
  beat.found = std::move(old);
}
double Unit::charge() const {                           // rough: cells under load, alkaline or rechargeable
  if (!std::isfinite(status.battery)) return kNaN;
  const double v = status.battery / 3, empty = set.nimh ? 1.1 : 1.0, full = set.nimh ? 1.32 : 1.5; return std::min(std::max((v - empty) / (full - empty), 0.0), 1.0);
}
void Unit::tick(double t) {
  const double dt = now ? std::min(t - now, 0.5) : 0.1; if (!now) touched = movedAt = t; now = t; const double idle = now - std::max(touched, movedAt);
  if (!s) { if (page != Page::Off && page != Page::Wifi && idle > 600) turnOff(); else if (page == Page::Wifi && now - touched > 1800) turnOff(); return; }
  if (sim) {
    const auto rest = s->pieces.phase == Pieces::Phase::Rest;
    sim->run(dt, rest ? Simulator::Plan{0, 2, 0} : Simulator::Plan{std::fmod(sim->t, 200) < 100 ? 20.0 : 27.0, 1.8, 4}, [](const Simulator&) { return kNaN; }, [&](double x, Vec3 a, double) { s->imu(x, a); }, [&](const Fix& f) { s->fix(f); });
    s->tick(sim->t);
  } else s->tick(t);
  if (!s->paused() && now >= nextBeat) { nextBeat = now + 1; if (const int b = bpm()) { beatSum += b; beats++; beatMax = std::max(beatMax, b); } }
  if (unsaved >= 20) flush();
  // Forgotten on the rack: keep the row, then save the batteries.
  if (idle > 1800 || (std::isfinite(status.battery) && status.battery < 2.7 && !sim)) { finishRow(); turnOff(); }
}

// ---------------------------------------------------------------- a row, from start to saved

void Unit::flush() { if (pending.empty() || sim) { pending.clear(); unsaved = 0; return; } if (hw.append(strokesFile(row), pending)) pending.clear(); else { saved = false; if (pending.size() > 12000) pending.clear(); } unsaved = 0; }
void Unit::beginRow(bool practice, const Workout* w) {
  s.reset(); sim.reset(); saved = true; pending.clear(); unsaved = 0; caption.clear(); beatSum = nextBeat = 0; beats = beatMax = 0; if (practice) sim = std::make_unique<Simulator>(60, 11);
  s = std::make_unique<Outing>(practice ? 0 : now, set.window, [this](const string& t) { caption = t; captionT = now; }, [this](const Rec& r) { movedAt = now; if (sim) return; pending += pack(r, bpm()); unsaved++; });
  if (haveFix && !practice) s->fix(lastFix);
  if (!practice) { row = hw.stamp(); if (hw.room() < 0.04) { saved = false; caption = "Storage is full. Delete some rows"; captionT = now + 6; } }
  if (w) { s->start(*w); caption = label(*w) + ". " + (w->standing ? "Starts on your first stroke" : "Starts in three strokes"); }
  go(Page::Row);
}
void Unit::finishRow() {
  s->stopPiece(); sum = {}; sum.dist = s->distance(); sum.time = s->elapsed(); sum.strokes = s->strokes; sum.rate = s->averageRate(); sum.split = s->averageSplit(); if (beats) { sum.heart = rnd(beatSum / beats); sum.heartMax = beatMax; }
  char b[96]; int i = 0;
  for (auto& p : s->pieces.results) { snprintf(b, sizeof b, "piece=%d %ld m %s %s r%s%s", ++i, rnd(p.dist), fmtTime(p.time).c_str(), fmtSplit(p.split).c_str(), std::isfinite(p.rate) ? to_string(rnd(p.rate)).c_str() : "--", p.stopped ? " stopped" : ""); sum.lines.push_back(b); }
  i = 0; for (auto& l : s->laps) { snprintf(b, sizeof b, "lap=%d %ld m %s %s", ++i, rnd(l.len), fmtTime(l.time).c_str(), fmtSplit(l.split).c_str()); sum.lines.push_back(b); }
  i = 0; for (double f : s->fives) { snprintf(b, sizeof b, "500m=%d %s", (++i) * 500, fmtSplit(f).c_str()); sum.lines.push_back(b); }
  flush(); fresh = true;
  if (!sim) saved = hw.save(summaryFile(row), sum.write()) && saved;
  const bool practice = !!sim; s.reset(); sim.reset(); if (practice) row.clear(); go(Page::Review);
}

// ---------------------------------------------------------------- keys

std::vector<string> Unit::items() const {
  std::vector<string> v;
  switch (page) {
    case Page::Home: return {"Row", "Workout", "Practice row", "Past rows", "Settings"};
    case Page::Workout: for (auto& w : WORKOUTS) v.push_back(label(w)); return v;
    case Page::Rows: v.push_back("Send to a phone"); for (auto& r : rows) v.push_back(rowTitle(r)); return v;
    case Page::Settings: return {"Send to a phone", "Heart: " + (set.heart.id.empty() ? string("none") : set.heart.name.empty() ? "chosen" : set.heart.name), "Smoothing: " + to_string(set.window) + " s", "Contrast: " + to_string(set.contrast), string("Cells: ") + (set.nimh ? "NiMH" : "alkaline"), string("Screen: ") + (set.flip ? "turned" : "normal")};
    case Page::Heart: for (auto& d : beat.found) v.push_back(d.name.empty() ? "Unnamed " + d.id.substr(10) : d.name); v.push_back(set.heart.id.empty() ? "Back" : "Forget it"); return v;
    default: return v;
  }
}
void Unit::choose() {
  switch (page) {
    case Page::Home: if (at == 0) beginRow(false, nullptr); else if (at == 1) go(Page::Workout); else if (at == 2) beginRow(true, nullptr); else go(at == 3 ? Page::Rows : Page::Settings); break;
    case Page::Workout: beginRow(false, &WORKOUTS[at]); break;
    case Page::Rows: if (!at) { go(Page::Wifi); break; } row = rows.at(at - 1); sum = Summary::read(hw.load(summaryFile(row))); fresh = false; saved = true; go(Page::Review); break;
    case Page::Settings:
      if (at == 0) { go(Page::Wifi); break; } if (at == HEART_AT) { go(Page::Heart); break; }
      if (at == 2) set.window = set.window >= 8 ? 1 : set.window == 1 ? 3 : set.window == 3 ? 5 : 8; if (at == 3) set.contrast = (set.contrast + 1) % 11; if (at == 4) set.nimh = !set.nimh; if (at == 5) set.flip = !set.flip;
      saveSettings(); break;
    case Page::Heart: {
      const bool picked = at < (int)beat.found.size(); if (!picked && set.heart.id.empty()) { go(Page::Settings, HEART_AT); break; }
      set.heart = picked ? beat.found[at] : HeartDevice{}; saveSettings(); hw.heartUse(set.heart); go(Page::Settings, HEART_AT); tell(picked ? "Connecting" : "Forgotten"); break;
    }
    default: break;
  }
}
int Unit::reviewPages() const { return 1 + (sum.heart ? 1 : 0) + (sum.lines.size() + 3) / 4; }
void Unit::press(Key k, bool held) {
  if (page == Page::Off) return;
  touched = now;
  if (page == Page::Row) {
    if (k == Key::Start) { if (held) { if (s->paused()) finishRow(); } else if (s->paused()) s->resume(); else s->pause(); return; }
    if (k == Key::Lap) { if (!held && !s->paused()) s->lap(); return; }
    if (held) { if (s->pieces.phase != Pieces::Phase::Idle) { const bool on = s->pieces.active(); s->stopPiece(); if (!on) { caption = "Workout stopped"; captionT = now; } } } else { captionT = -1e9; set.view = (set.view + 1) % 4; if (!sim) hw.save("settings.txt", set.write()); }
    return;
  }
  if (k == Key::Start && held && page == Page::Home) { turnOff(); return; }
  if (page == Page::Review) {
    if (k == Key::Lap) { if (!held) at = (at + 1) % reviewPages(); else if (!row.empty()) go(Page::Delete); } else if (!held) { if (fresh) go(Page::Home); else go(Page::Rows); }
    return;
  }
  if (held) return;
  if (page == Page::Delete) { if (k == Key::Start) { hw.remove(strokesFile(row)); hw.remove(summaryFile(row)); go(Page::Rows); tell("Deleted"); } else go(Page::Review); return; }
  if (page == Page::Wifi) { if (k == Key::Mode) go(Page::Home); return; }
  if (k == Key::Lap) at = (at + 1) % items().size(); else if (k == Key::Start) choose(); else if (page == Page::Heart) go(Page::Settings, HEART_AT); else if (page != Page::Home) go(Page::Home);
}

// ---------------------------------------------------------------- screens, 128 x 64

/** Nine dots wide. */
void Unit::drawHeart(Canvas& c, int x, int y) const { static const uint16_t H[] = {0x0C6, 0x1EF, 0x1FF, 0x1FF, 0x0FE, 0x07C, 0x038, 0x010}; for (int j = 0; j < 8; j++) for (int i = 0; i < 9; i++) if (H[j] >> (8 - i) & 1) c.dot(x + i, y + j, false); }
void Unit::drawBar(Canvas& c, const string& left, bool plain) const {
  if (plain) { c.text(SMALL, 1, -2, left); c.box(0, 10, 128, 1, false); return; }
  int x = 127; const double q = charge();
  if (std::isfinite(q)) { x -= 12; c.box(x, 1, 11, 7, false); c.box(x + 1, 2, 9, 5, true); c.box(x + 2, 3, rnd(7 * q), 3, false); c.box(x + 11, 3, 1, 3, false); x -= 3; }
  x -= c.text(SMALL, x, -2, sim ? "Practice" : gpsGood() ? "GPS" : "No GPS", false, Align::Right) + 3;
  string l = left; while (l.size() > 1 && Canvas::width(SMALL, l) > x - 1) l.pop_back(); c.text(SMALL, 1, -2, l); c.box(0, 10, 128, 1, false);
}
void Unit::drawList(Canvas& c, const string& title) const {
  drawBar(c, now - noteT < 2.5 && !note.empty() ? note : title); const auto v = items(); const int show = 4, n = v.size(), top = n <= show ? 0 : std::min(std::max(at - 1, 0), n - show);
  for (int i = 0; i < std::min(show, n); i++) {
    const int y = 12 + i * 13; const bool on = top + i == at; if (on) c.round(0, y, n > show ? 124 : 128, 13, 3, false);
    string t = v[top + i]; while (t.size() > 1 && Canvas::width(BODY, t) > 116) t.pop_back(); c.text(BODY, 4, y - 2, t, on);
  }
  if (n > show) { const int h = std::max(6, 50 * show / n); c.box(126, 12 + (50 - h) * top / (n - show), 2, h, false); }
}
/** What's just happened, along the bottom in white on ink: big if it's short. */
void Unit::drawBanner(Canvas& c, const string& text) const {
  c.box(0, 33, 128, 31, false); if (Canvas::width(TITLE, text) <= 124) { c.text(TITLE, 64, 34, text, true, Align::Centre); return; }
  const auto l = Canvas::lines(SMALL, 122, text); const int n = std::min((int)l.size(), 2); for (int i = 0; i < n; i++) c.text(SMALL, 64, 49 - n * 6 + i * 12 - 1, l[i], true, Align::Centre);
}
void Unit::drawRow(Canvas& c) const {
  const auto& p = s->pieces; const auto st = s->state(); const bool resting = p.phase == Pieces::Phase::Rest, piece = p.phase != Pieces::Phase::Idle;
  const string split = fmtSplit(splitOf(s->speed())), rate = std::isfinite(s->rate()) ? to_string(rnd(s->rate())) : "--"; const double q = charge();
  // Trouble takes the place of the label under the split, so it's seen without hiding a number.
  const bool blink = std::fmod(now, 4) < 2; string warn = !gpsGood() ? "No GPS" : !status.sensor ? "No rate sensor" : !saved ? "Not saving" : std::isfinite(q) && q < 0.12 ? "Low battery" : ""; if (!blink) warn.clear();
  string big, what; if (piece) {
    const double r = std::max(0.0, p.remaining(st)); const bool timed = p.w.kind == Kind::Time || resting; big = p.phase == Pieces::Phase::Pending ? "Ready" : timed ? fmtTime(std::ceil(r)) : to_string(rnd(r));
    what = p.phase == Pieces::Phase::Pending ? "go to start" : resting ? "rest" : p.w.kind == Kind::Distance ? "m to go" : p.w.kind == Kind::Time ? "to go" : "strokes to go"; if (p.w.reps > 1) what += "  " + to_string(p.i + 1 + (resting ? 1 : 0)) + "/" + to_string(p.w.reps);
  }
  if (set.view == 0) {
    c.text(NUM, 0, -9, split); c.text(SMALL, 1, 20, warn.empty() ? "/500 m" : warn); c.text(NUM, 127, -9, rate, false, Align::Right); c.text(SMALL, 127, 20, "rate", false, Align::Right); c.box(0, 33, 128, 1, false);
    const string left = piece ? big : to_string(rnd(s->distance())), time = fmtTime(s->elapsed()); const bool tight = Canvas::width(TITLE, left) + Canvas::width(TITLE, time) > 120;
    c.text(TITLE, 0, 28, left); c.text(SMALL, 1, 51, piece ? what : "metres"); if (tight) c.text(BODY, 127, 37, time, false, Align::Right); else c.text(TITLE, 127, 28, time, false, Align::Right);
    if (const int b = bpm()) { const string t = to_string(b); const int w = Canvas::width(SMALL, t); c.text(SMALL, 127, 51, t, false, Align::Right); drawHeart(c, 127 - w - 11, 55); } else c.text(SMALL, 127, 51, "time", false, Align::Right);
  } else if (set.view == 1 || set.view == 2) {          // one number, as big as it goes
    const bool sp = set.view == 1; c.text(HUGE, 64, -10, sp ? split : rate, false, Align::Centre); c.text(SMALL, 64, 32, !warn.empty() ? warn : sp ? "split /500 m" : "strokes a minute", false, Align::Centre); c.box(0, 45, 128, 1, false);
    c.text(BODY, 1, 46, sp ? rate + " rate" : split); c.text(BODY, 127, 46, piece ? big + (p.phase == Pieces::Phase::Pending ? "" : resting ? " rest" : p.w.kind == Kind::Distance ? " m" : "") : to_string(rnd(s->distance())) + " m", false, Align::Right);
  } else {
    const double d = s->perStroke(); const string v[][2] = {{"Average split", fmtSplit(s->averageSplit())}, {"Average rate", std::isfinite(s->averageRate()) ? fixed1(s->averageRate()) : "--"}, {"Per stroke", std::isfinite(d) ? fixed1(d) + " m" : "--"}, {"Heart rate", bpm() ? to_string(bpm()) : "--"}};
    for (int i = 0; i < 4; i++) { const int y = i * 16; if (i) c.box(0, y - 1, 128, 1, false); c.text(SMALL, 1, y + 1, i == 3 && !warn.empty() ? warn : v[i][0]); c.text(BODY, 127, y - 1, v[i][1], false, Align::Right); }
  }
  if (s->paused()) { c.box(0, 33, 128, 31, false); c.text(BODY, 64, 31, "Paused", true, Align::Centre); c.text(SMALL, 64, 42, "Start: carry on", true, Align::Centre); c.text(SMALL, 64, 52, "Hold Start: finish", true, Align::Centre); }
  else if (now - captionT < 4 && !caption.empty()) drawBanner(c, caption);
}
/** Words from to from + n of a line. */
static string field(const string& s, int from, int n) { std::istringstream in(s); string w, o; for (int i = 0; in >> w; i++) if (i >= from && i < from + n) o += (o.empty() ? "" : " ") + w; return o; }
void Unit::drawReview(Canvas& c) const {
  drawBar(c, row.empty() ? "Practice, not saved" : !saved ? "Not saved" : fresh ? "Saved" : rowTitle(row), true); const int n = reviewPages();
  if (at == 0) {
    c.text(TITLE, 0, 6, to_string(rnd(sum.dist))); c.text(SMALL, 1, 27, "metres"); const string time = fmtTime(sum.time); if (Canvas::width(TITLE, to_string(rnd(sum.dist))) + Canvas::width(TITLE, time) > 120) c.text(BODY, 127, 15, time, false, Align::Right); else c.text(TITLE, 127, 6, time, false, Align::Right); c.text(SMALL, 127, 27, "time", false, Align::Right); c.box(0, 40, 128, 1, false);
    const string v[][2] = {{"split", fmtSplit(sum.split)}, {"rate", std::isfinite(sum.rate) ? fixed1(sum.rate) : "--"}, {"strokes", to_string(sum.strokes)}}; const int xs[] = {1, 68, 127}; const Align a[] = {Align::Left, Align::Centre, Align::Right}; for (int i = 0; i < 3; i++) { c.text(BODY, xs[i], 40, v[i][1], false, a[i]); c.text(SMALL, xs[i], 52, v[i][0], false, a[i]); }
  } else if (sum.heart && at == 1) {
    drawHeart(c, 2, 15); c.text(SMALL, 15, 12, "beats a minute"); c.text(TITLE, 1, 20, to_string(sum.heart)); c.text(SMALL, 1, 43, "average"); c.text(TITLE, 127, 20, to_string(sum.heartMax), false, Align::Right); c.text(SMALL, 127, 43, "highest", false, Align::Right);
  } else {
    const size_t from = (at - 1 - (sum.heart ? 1 : 0)) * 4;
    for (size_t i = from; i < std::min(from + 4, sum.lines.size()); i++) { string l = sum.lines[i]; const auto e = l.find('='); const string k = l.substr(0, e), v = l.substr(e + 1); c.text(SMALL, 1, 11 + (i - from) * 12, k == "500m" ? "to " + v.substr(0, v.find(' ')) + " m" : k == "piece" ? field(v, 0, 4) : "Lap " + field(v, 0, 4)); c.text(SMALL, 121, 11 + (i - from) * 12, k == "500m" ? field(v, 1, 1) : field(v, 4, 1), false, Align::Right); }
  }
  if (n > 1) for (int i = 0; i < std::min(n, 12); i++) if (at) c.box(125, 14 + i * 4, i == std::min(at, 11) ? 3 : 1, 2, false);
}
void Unit::drawWifi(Canvas& c) const {
  const auto& w = status.wifi; drawBar(c, w.on ? w.phones ? "Phone joined" : "Wi-Fi is on" : "Starting Wi-Fi", true);
  if (!w.news.empty()) { int y = 14; for (auto& l : Canvas::lines(BODY, 124, w.news)) { c.text(BODY, 64, y, l, false, Align::Centre); y += 14; } return; }
  if (!w.on) { c.text(BODY, 64, 26, "One moment", false, Align::Centre); return; }
  const string v[][2] = {{"Join", w.name}, {"Password", w.password}, {"Then open", w.address}}; for (int i = 0; i < 3; i++) { c.text(SMALL, 1, 12 + i * 13, v[i][0]); c.text(i == 2 ? SMALL : BODY, 127, (i == 2 ? 12 : 10) + i * 13, v[i][1], false, Align::Right); }
  c.text(SMALL, 64, 51, "Mode: finish", false, Align::Centre);
}
void Unit::draw(Canvas& c) const {
  c.clear();
  switch (page) {
    case Page::Home:
      if (!now) { for (int j = 0; j < BIRD_H; j++) for (int i = 0; i < BIRD_W; i++) if (BIRD[j * ((BIRD_W + 7) / 8) + i / 8] & (0x80 >> (i & 7))) c.dot(2 + i, (64 - BIRD_H) / 2 + j, false); c.text(SMALL, 97, 14, "Halcyon", false, Align::Centre); c.text(BODY, 97, 25, "Hoopoe", false, Align::Centre); break; }
      drawList(c, now - touched > 4 && std::fmod(now, 6) < 3 ? "Hold Start: off" : "Hoopoe"); break;
    case Page::Workout: drawList(c, "Workout"); break;
    case Page::Rows: drawList(c, rows.empty() ? "No rows yet" : "Past rows"); break;
    case Page::Settings: drawList(c, "Settings"); break;
    case Page::Heart: drawList(c, !status.bluetooth ? "No Bluetooth" : beat.found.empty() ? "Searching" : "Heart rate"); break;
    case Page::Wifi: drawWifi(c); break;
    case Page::Row: drawRow(c); break;
    case Page::Review: drawReview(c); break;
    case Page::Delete: drawBar(c, rowTitle(row), true); c.text(BODY, 64, 16, "Delete this row?", false, Align::Centre); c.text(SMALL, 64, 35, "Start: delete it", false, Align::Centre); c.text(SMALL, 64, 47, "Mode: keep it", false, Align::Centre); break;
    case Page::Off: break;
  }
}
}  // namespace hoopoe
