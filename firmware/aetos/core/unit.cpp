#include "unit.hpp"
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <sstream>

namespace aetos {
using std::string; using std::to_string;
static const Workout WORKOUTS[] = {{Kind::Distance, 500}, {Kind::Distance, 1000}, {Kind::Distance, 2000}, {Kind::Distance, 500, 4, 120}, {Kind::Time, 240, 4, 120}, {Kind::Time, 1200}, {Kind::Strokes, 20, 5, 60, 0, 0, true}};
static string amount(Kind k, double n) { return k == Kind::Distance ? commas(rnd(n)) + " m" : k == Kind::Time ? to_string(rnd(n / 60)) + " min" : to_string(rnd(n)) + " strokes"; }
static string label(const Workout& w) { return (w.reps > 1 ? to_string(w.reps) + " x " : "") + amount(w.kind, w.amount) + (w.reps > 1 ? ", " + fmtTime(w.rest) + " rest" : ""); }
struct Q { const char* text; Ask ask; };
static const Q QUESTIONS[] = {{"How's my technique?", Ask::Technique}, {"Why? Explain it", Ask::Explain}, {"Give me a drill", Ask::Drill}, {"What's my heart rate?", Ask::Heart}, {"Where's the buoy?", Ask::WhereMark}, {"Motivate me", Ask::Motivate}, {"How was that piece?", Ask::Review}, {"Mark a buoy here", Ask::MarkBuoy}, {"Mark the finish here", Ask::MarkFinish}, {"Go again", Ask::GoAgain}, {"Stop the piece", Ask::Stop}, {"Say that again", Ask::Repeat}, {"Talk less", Ask::Less}, {"Talk more", Ask::More}};
static const char* TALK[] = {"Quiet", "Normal", "Chatty"};

string Settings::write() const {
  char b[300]; snprintf(b, sizeof b, "volume=%d\ntalk=%d\nwindow=%d\nturn_at=%d\ntarget_rate=%d\ntarget_split=%d\ncox=%d\narrow=%d\nheart=%.20s\nheart_name=%.22s\nheart_limit=%d\n", volume, talk, window, turnAt, rate, split, cox, steer, heart.id.c_str(), heart.name.c_str(), heartLimit); return b;
}
void Settings::read(const string& text) {
  std::istringstream in(text); string l; auto in_ = [](int v, int a, int b) { return std::min(std::max(v, a), b); };
  while (std::getline(in, l)) {
    const auto e = l.find('='); if (e == string::npos) continue; const string k = l.substr(0, e); const int v = atoi(l.c_str() + e + 1);
    if (k == "volume") volume = in_(v, 0, 5); if (k == "talk") talk = in_(v, 0, 2); if (k == "window") window = in_(v, 1, 10); if (k == "turn_at") turnAt = in_(v, 3, 12);
    if (k == "target_rate") rate = v >= 14 && v <= 50 ? v : 0; if (k == "target_split") split = v >= 75 && v <= 240 ? v : 0; if (k == "cox") cox = v; if (k == "arrow") steer = v; if (k == "heart_limit") heartLimit = v >= 100 && v <= 220 ? v : 0;
    const string x = l.substr(e + 1); if (k == "heart") heart.id = x.size() >= 14 && x[1] == '-' ? x.substr(0, 14) : ""; if (k == "heart_name") heart.name = heartName(x.data(), x.size());
  }
}
string writeCourse(const Course& c) {
  string o = "# Halcyon course: kind,latitude,longitude,turning side\n"; char b[96];
  for (auto& m : c.buoys) { snprintf(b, sizeof b, "buoy,%.7f,%.7f,%s\n", m.lat, m.lon, m.side == Side::Stroke ? "stroke" : m.side == Side::Bow ? "bow" : "auto"); o += b; }
  if (c.finish) { snprintf(b, sizeof b, "finish,%.7f,%.7f,\n", c.finish->lat, c.finish->lon); o += b; } return o;
}
Course readCourse(const string& text) {
  Course c; std::istringstream in(text); string l;
  while (std::getline(in, l)) {
    char kind[16] = "", side[16] = ""; Mark m; if (sscanf(l.c_str(), "%15[a-z],%lf,%lf,%15[a-z]", kind, &m.lat, &m.lon, side) < 3 || std::fabs(m.lat) > 90 || std::fabs(m.lon) > 180) continue;
    m.side = string(side) == "stroke" ? Side::Stroke : string(side) == "bow" ? Side::Bow : Side::None;
    if (string(kind) == "finish") { m.finish = true; c.finish = m; } else if (string(kind) == "buoy" && c.buoys.size() < 30) c.buoys.push_back(m);
  }
  return c;
}

Unit::Unit(Platform& p) : hw(p) { set.read(hw.load("settings.txt")); course = readCourse(hw.load("course.txt")); hw.volume(set.volume); hw.heartUse(set.heart); }
void Unit::saveSettings() { hw.save("settings.txt", set.write()); hw.volume(set.volume); }

// ---------------------------------------------------------------- sensors and time

void Unit::imu(double t, Vec3 a, Vec3 g) { const double y = yaw.update(t, a, g); if (s && !sim) { s->yaw(t, y); s->imu(t, a); } }
void Unit::fix(const Fix& f) { lastFix = f; haveFix = true; if (s && !sim) s->fix(f); }
/** Devices keep their place in the list while you're choosing, so the one under the cursor never changes. */
void Unit::heart(const HeartNow& h) {
  auto old = std::move(beat.found); beat = h;
  if (page != Page::Heart) return;
  for (auto& d : beat.found) { bool have = false; for (auto& o : old) if (o.id == d.id) { have = true; if (!d.name.empty()) o.name = d.name; } if (!have && old.size() < 12) old.push_back(d); }
  beat.found = std::move(old);
}
void Unit::tick(double t) {
  const double dt = now ? std::min(t - now, 0.5) : 0.1; now = t; if (!s) return;
  s->heart(bpm());
  if (sim) {
    const auto rest = s->pieces.phase == Pieces::Phase::Rest;
    sim->run(dt, beach ? Simulator::Plan{34, 1.3, 4.2} : rest ? Simulator::Plan{0, 2, 0} : Simulator::Plan{std::fmod(sim->t, 200) < 100 ? 20.0 : 27.0, std::fmod(sim->t, 160) < 80 ? 1.2 : 2.2, 4},
      [&](const Simulator& b) {
        if (!beach || !s->nav || !s->nav->target() || !s->nav->placed()) return beach ? b.head : kNaN;
        if (s->nav->turning() && !s->nav->isFinish()) return b.head + (s->nav->side() == Side::Bow ? 0.9 : -0.9);
        Mark me; me.lat = b.lat; me.lon = b.lon; const Pt p = s->nav->at(me), q = s->nav->at(*s->nav->target()); return std::atan2(q.x - p.x, q.y - p.y);
      },
      [&](double x, Vec3 a, double y) { s->yaw(x, y); s->imu(x, a); }, [&](const Fix& f) { s->fix(f); });
    s->tick(sim->t);
  } else s->tick(t);
  if (!s->paused() && now >= nextBeat) { nextBeat = now + 1; if (const int b = bpm()) { beatSum += b; beats++; beatMax = std::max(beatMax, b); } }
  if (unsaved >= 20) flushStrokes();
}

// ---------------------------------------------------------------- a row, from start to saved

static string cell(double v, int places) { if (!std::isfinite(v)) return ""; char b[32]; snprintf(b, sizeof b, "%.*f", places, v); return b; }
void Unit::onStroke(const Rec& r) {
  pending += to_string(r.n); for (double v : {r.el, r.rate, r.split, r.dist, r.dps, r.drive, r.rec, r.ratio, r.peak, r.check}) pending += "," + cell(v, 3); pending += "," + (bpm() ? to_string(bpm()) : string()) + "\n"; unsaved++;
}
void Unit::flushStrokes() { if (pending.empty() || sim) { pending.clear(); unsaved = 0; return; } if (hw.append(dir + "/strokes.csv", pending)) { pending.clear(); } else { saved = false; if (pending.size() > 200000) pending.clear(); } unsaved = 0; }
void Unit::beginRow(bool practice, bool onCourse, const Workout* w) {
  Config c; c.window = set.window; c.chat = (Chat)set.talk; c.rate = set.rate; c.split = set.split; c.turnAt = set.turnAt; c.cox = set.cox; c.heartLimit = set.heartLimit; c.heartChosen = !set.heart.id.empty(); beach = onCourse; sim.reset(); saved = true; pending.clear(); unsaved = 0; caption.clear(); beatSum = nextBeat = 0; beats = beatMax = 0;
  if (practice) sim = std::make_unique<Simulator>(60, 11);
  if (onCourse) {
    if (practice) { Mark o; o.lat = sim->lat; o.lon = sim->lon; sim->head = 60 * kRad; const double r = 60 * kRad; auto p = [&](double d, double x) { return unproject(o, {d * std::sin(r) + x * std::cos(r), d * std::cos(r) - x * std::sin(r)}); }; c.course.buoys = {p(85, 6), p(170, -6), p(250, 0)}; c.course.buoys[2].side = Side::Stroke; c.course.finish = p(-2, 0); }
    else c.course = course;
  }
  s = std::make_unique<Session>(practice ? 0 : now, c, [this](const string& t, Say k) { caption = t; captionT = now; hw.speak(phrases(t), t, k == Say::Call || k == Say::Answer); }, [this](const Rec& r) { onStroke(r); });
  if (haveFix && !practice) s->fix(lastFix);
  if (!practice) { dir = "rows/" + hw.stamp(); saved = hw.append(dir + "/strokes.csv", "number,elapsed_s,rate_spm,split_s,distance_m,distance_per_stroke,drive_s,recovery_s,ratio,peak_accel,catch_check,heart_rate\n"); }
  if (w) s->start(*w); go(Page::Row);
}
void Unit::finishRow() {
  hw.hush(); sum = {}; sum.sim = !!sim; sum.dist = s->distance(); sum.time = s->elapsed(); sum.strokes = s->strokes.size(); sum.pieces = s->pieces.results; if (s->nav) sum.runs = s->nav->runs;
  std::vector<double> r; for (auto& x : s->strokes) if (std::isfinite(x.rate)) r.push_back(x.rate);
  sum.rate = mean(r); if (sum.dist > 20) sum.split = sum.time / sum.dist * 500; sum.d = debrief(s->strokes); if (beats) { sum.heart = rnd(beatSum / beats); sum.heartMax = beatMax; }
  flushStrokes();
  if (!sim) {
    string o = "distance_m=" + cell(sum.dist, 1) + "\ntime_s=" + cell(sum.time, 1) + "\nstrokes=" + to_string(sum.strokes) + "\naverage_rate=" + cell(sum.rate, 1) + "\naverage_split=" + fmtSplit(sum.split) + "\n";
    if (sum.heart) o += "average_heart_rate=" + to_string(sum.heart) + "\nhighest_heart_rate=" + to_string(sum.heartMax) + "\n";
    for (auto& p : sum.pieces) o += "piece=" + amount(p.kind, p.amount) + ", " + cell(p.dist, 0) + " m in " + fmtTime(p.time) + ", " + fmtSplit(p.split) + ", rate " + cell(p.rate, 1) + (p.stopped ? ", stopped early" : "") + "\n";
    for (auto& x : s->laps) o += "lap=" + fmtTime(x.time) + ", " + cell(x.len, 0) + " m\n";
    for (auto& x : sum.runs) { o += "race=" + cell(x.time, 1); for (double l : x.legs) o += ", buoy at " + cell(l, 1); o += "\n"; }
    for (auto& g : sum.d.good) o += "good=" + g + "\n";
    for (auto& w : sum.d.work) o += "work_on=" + w.title + ". " + w.evidence + " " + w.fix + "\n";
    saved = hw.save(dir + "/summary.txt", o) && saved;
  }
  s.reset(); sim.reset(); go(Page::Review);
}

// ---------------------------------------------------------------- buttons: Start chooses, Lap moves on, Talk goes back or asks Hal

std::vector<string> Unit::items() const {
  std::vector<string> v;
  switch (page) {
    case Page::Home: return {"Row", "Workout", "Beach sprint", "Practice row", "Practice sprint", "Settings"};
    case Page::Workout: for (auto& w : WORKOUTS) v.push_back(label(w)); return v;
    case Page::Course: return {"Race it", "Mark a buoy here", "Mark the finish here", "Remove the last mark", "Clear the course"};
    case Page::Settings: return {"Volume: " + (set.volume ? to_string(set.volume) : string("off")), string("Hal: ") + TALK[set.talk], "Target rate: " + (set.rate ? to_string(set.rate) : string("none")), "Target split: " + (set.split ? fmtSplit(set.split) : string("none")), string("Facing: ") + (set.cox ? "forward (cox)" : "backward (rower)"), "Call the turn at: " + to_string(set.turnAt) + " m", string("Buoy arrow: ") + (set.steer ? "on" : "off"), "Heart rate: " + (set.heart.id.empty() ? string("none") : set.heart.name.empty() ? "chosen" : set.heart.name), "Heart limit: " + (set.heartLimit ? to_string(set.heartLimit) : string("none"))};
    case Page::Heart: for (auto& d : beat.found) v.push_back(d.name.empty() ? "Unnamed " + d.id.substr(10) : d.name); v.push_back(set.heart.id.empty() ? "Back" : "Disconnect and forget"); return v;
    case Page::Ask: for (auto& q : QUESTIONS) v.push_back(q.text); return v;
    default: return v;
  }
}
/** Marks the boat's position while rowing. New buoys join the saved course; a new finish replaces the old one. */
void Unit::markHere(bool finish) {
  if ((!finish && course.buoys.size() >= 30) || !s->mark(finish)) return;
  if (finish) course.finish = s->cfg.course.finish; else course.buoys.push_back(s->cfg.course.buoys.back());
  hw.save("course.txt", writeCourse(course));
}
void Unit::choose() {
  auto tell = [&](const string& t) { note = t; noteT = now; };
  switch (page) {
    case Page::Home:
      if (at == 0) beginRow(false, false, nullptr); else if (at == 1) go(Page::Workout); else if (at == 2) go(Page::Course); else if (at == 3) beginRow(true, false, nullptr); else if (at == 4) beginRow(true, true, nullptr); else go(Page::Settings);
      break;
    case Page::Workout: beginRow(false, false, &WORKOUTS[at]); break;
    case Page::Course: {
      const bool fresh = haveFix && now - lastFix.t < 5 && lastFix.acc <= 30;
      if (at == 0) { if (course.buoys.empty()) tell("Mark a buoy first"); else beginRow(false, true, nullptr); break; }
      if ((at == 1 || at == 2) && !fresh) { tell("GPS is weak. Wait a moment"); break; }
      if (at == 1 && course.buoys.size() >= 30) { tell("That's the most it can hold"); break; }
      if (at == 1 || at == 2) { Mark m; m.lat = lastFix.lat; m.lon = lastFix.lon; m.finish = at == 2; if (at == 2) course.finish = m; else course.buoys.push_back(m); const string l = at == 2 ? "Finish marked." : "Buoy marked."; hw.speak(phrases(l), l, true); tell(l); }
      if (at == 3) { if (course.finish) course.finish.reset(); else if (!course.buoys.empty()) course.buoys.pop_back(); tell("Removed"); }
      if (at == 4) { course = {}; tell("Course cleared"); }
      if (!hw.save("course.txt", writeCourse(course))) tell("Couldn't save. Check the card"); break;
    }
    case Page::Settings:
      if (at == 7) { go(Page::Heart); break; }
      if (at == 8) set.heartLimit = !set.heartLimit ? 130 : set.heartLimit >= 200 ? 0 : set.heartLimit + 5;
      if (at == 0) set.volume = (set.volume + 1) % 6; if (at == 1) set.talk = (set.talk + 1) % 3; if (at == 2) set.rate = !set.rate ? 18 : set.rate >= 40 ? 0 : set.rate + 2;
      if (at == 3) set.split = !set.split ? 100 : set.split >= 160 ? 0 : set.split + 5; if (at == 4) set.cox = !set.cox; if (at == 5) set.turnAt = set.turnAt == 3 ? 5 : set.turnAt == 5 ? 8 : set.turnAt == 8 ? 12 : 3; if (at == 6) set.steer = !set.steer;
      saveSettings(); if (at == 0 && set.volume) hw.speak({"that's it."}, "", true);
      break;
    case Page::Heart: {
      const bool picked = at < (int)beat.found.size(); if (!picked && set.heart.id.empty()) { go(Page::Settings); at = 7; break; }
      set.heart = picked ? beat.found[at] : HeartDevice{}; saveSettings(); hw.heartUse(set.heart); go(Page::Settings); at = 7; tell(picked ? "Connecting..." : "Forgotten"); break;
    }
    case Page::Ask: {
      const Ask a = QUESTIONS[at].ask; go(Page::Row);
      if (a != Ask::MarkBuoy && a != Ask::MarkFinish) s->ask(a); else if (!sim && !beach) markHere(a == Ask::MarkFinish);
      break;
    }
    default: break;
  }
}
void Unit::press(Key k, bool held) {
  if (page == Page::Off) return;
  if (page == Page::Row) {
    if (k == Key::Start) { if (held) { if (s->paused()) finishRow(); } else if (s->paused()) s->resume(); else { s->pause(); hw.hush(); } return; }
    if (k == Key::Lap) {
      if (held) { if (!beach && !sim) markHere(false); } else if (s->nav && s->nav->done) s->ask(Ask::GoAgain); else if (!s->paused()) s->lap();
      return;
    }
    if (held) go(Page::Ask); else s->ask(s->nav && !s->nav->done ? Ask::WhereMark : Ask::Summary);
    return;
  }
  if (page == Page::Review) { if (k == Key::Lap) { const int n = 1 + sum.d.work.size() + (sum.pieces.empty() && sum.runs.empty() ? 0 : 1) + (sum.heart ? 1 : 0); at = (at + 1) % n; } else go(Page::Home); return; }
  if (k == Key::Start && held && page == Page::Home) { page = Page::Off; hw.hush(); hw.powerOff(); return; }
  if (held) return;
  if (k == Key::Lap) at = (at + 1) % items().size(); else if (k == Key::Start) choose(); else if (page == Page::Ask) go(Page::Row); else if (page == Page::Heart) { go(Page::Settings); at = 7; } else if (page != Page::Home) go(Page::Home);
}

// ---------------------------------------------------------------- screens

void Unit::drawBar(Canvas& c, const string& left) const {
  c.text(SMALL, 10, 4, left); int x = Canvas::W - 10;
  if (std::isfinite(status.battery)) { const int w = 26; x -= w; c.box(x, 8, w, 14, false); c.box(x + 2, 10, w - 4, 10, true); c.box(x + 4, 12, rnd((w - 8) * std::min(std::max(status.battery, 0.0), 1.0)), 6, false); c.box(x + w, 12, 3, 6, false); x -= 10; }
  const bool good = sim || (haveFix && now - lastFix.t < 5 && lastFix.acc <= 30); x -= c.text(SMALL, x, 4, sim ? "Practice" : good ? "GPS" : "No GPS", false, Align::Right) + 12;
  if (!status.card) c.text(SMALL, x, 4, "No card", false, Align::Right);
  c.box(0, 29, Canvas::W, 2, false);
}
/** A small heart, 16 wide. */
void Unit::drawHeart(Canvas& c, int x, int y) const { for (int s : {-1, 1}) { const int cx = x + 8 + s * 4; for (int j = -4; j <= 4; j++) for (int i = -4; i <= 4; i++) if (i * i + j * j <= 18) c.dot(cx + i, y + 4 + j, false); } c.fill({{x - 0.5, y + 6.0}, {x + 16.5, y + 6.0}, {x + 8.0, y + 15.0}}, false); }
void Unit::drawList(Canvas& c, const char* title) const {
  drawBar(c, title); const auto v = items(); const int rows = 6, n = v.size(), top = n <= rows ? 0 : std::min(std::max(at - 2, 0), n - rows);
  for (int i = 0; i < std::min(rows, n); i++) { const int y = 36 + i * 29; const bool on = top + i == at; if (on) c.round(6, y, Canvas::W - 12, 29, 8, false); c.text(BODY, 18, y - 3, v[top + i], on); }
  const string hint = now - noteT < 3 && !note.empty() ? note : page == Page::Course ? to_string(course.buoys.size()) + (course.buoys.size() == 1 ? " buoy" : " buoys") + (course.finish ? " and a finish" : ", no finish") : page == Page::Settings ? (at != 7 || set.heart.id.empty() ? string("Start changes it") : bpm() ? "Connected: " + to_string(bpm()) + " bpm" : beat.linked ? "Connected. No beat yet" : "Looking for it") : page == Page::Heart ? (!status.bluetooth ? "Bluetooth isn't working" : beat.found.empty() ? "Searching. Is it on and broadcasting?" : "Start chooses. Talk goes back") : page == Page::Home ? "Hold Start to turn off" : "Talk goes back";
  c.text(SMALL, Canvas::W / 2, 214, hint, false, Align::Centre);
}
void Unit::drawArrow(Canvas& c, int x, int y, int r, double deg) const {
  static const double P[][2] = {{0, -1}, {0.72, 0.1}, {0.27, 0.1}, {0.27, 0.95}, {-0.27, 0.95}, {-0.27, 0.1}, {-0.72, 0.1}}; const double a = deg * kRad; std::vector<std::pair<double, double>> q;
  for (auto& p : P) q.push_back({x + r * (p[0] * std::cos(a) - p[1] * std::sin(a)), y + r * (p[0] * std::sin(a) + p[1] * std::cos(a))}); c.fill(q, false);
}
void Unit::drawBeach(Canvas& c) const {
  const Navigator& n = *s->nav;
  if (n.flash != Navigator::Flash::None) {              // the last three strokes, then the turn: the whole screen, readable at a glance
    const bool turn = n.flash == Navigator::Flash::Turn; c.clear(!turn || std::fmod(now, 0.5) < 0.25); const bool ink = turn && std::fmod(now, 0.5) >= 0.25;
    c.text(HUGE, Canvas::W / 2, turn ? 30 : 38, turn ? "TURN" : to_string(n.flashN), ink, Align::Centre);
    c.text(BODY, Canvas::W / 2, 194, turn ? (n.flashSide == Side::None ? string("Round the buoy") : n.flashSide == Side::Bow ? "To bow side" : "To stroke side")   : n.flashN == 1 ? "stroke to the buoy" : "strokes to the buoy", ink, Align::Centre); return;
  }
  drawBar(c, n.name());
  if (!set.heart.id.empty()) { drawHeart(c, 168, 8); c.text(SMALL, 190, 4, bpm() ? to_string(bpm()) : "--"); }
  if (n.done) { c.text(TITLE, 200, 44, "Finished", false, Align::Centre); if (!n.runs.empty()) c.text(NUM, 200, 92, fmtTime(n.runs.back().time), false, Align::Centre); return; }
  if (!n.view) { c.wrap(TITLE, 200, 80, 380, "GPS is weak. Trust your eyes", 3, false, Align::Centre); return; }
  const auto& v = *n.view; c.ring(82, 109, 72, 3, false);
  if (set.steer && std::isfinite(v.arrow)) drawArrow(c, 82, 109, 56, v.arrow); else if (!set.steer) c.text(SMALL, 82, 97, "Arrow off", false, Align::Centre); else c.text(TITLE, 82, 84, "?", false, Align::Centre);
  const string d = std::isfinite(v.dist) ? to_string(rnd(v.dist)) : "--"; const int w = c.text(NUM, 176, 32, d); c.text(BODY, 182 + w, 66, "m");
  c.text(SMALL, 178, 106, "Time"); c.text(SMALL, 262, 106, "Split"); c.text(SMALL, 352, 106, "Rate");
  c.text(BODY, 178, 124, fmtTime(v.time)); c.text(BODY, 262, 124, fmtSplit(splitOf(s->speed()))); c.text(BODY, 352, 124, std::isfinite(s->liveRate()) ? to_string(rnd(s->liveRate())) : "--");
  c.wrap(SMALL, 178, 158, 214, v.advice, 2); 
}
void Unit::drawRow(Canvas& c) const {
  const bool pause = s->paused();
  if (s->nav && !pause) drawBeach(c);
  else {
    const auto& p = s->pieces; const auto st = s->state(); string t = "Rowing", big = "", what = "";
    if (p.phase != Pieces::Phase::Idle) {
      t = (p.w.reps > 1 ? "Piece " + to_string(p.i + 1) + " of " + to_string(p.w.reps) : amount(p.w.kind, p.w.amount));
      if (p.phase == Pieces::Phase::Rest) { big = fmtTime(std::ceil(p.remaining(st))); what = "Rest"; } else if (p.active()) { const double r = std::max(0.0, p.remaining(st)); big = p.w.kind == Kind::Time ? fmtTime(std::ceil(r)) : to_string(rnd(r)); what = p.w.kind == Kind::Distance ? "Metres to go" : p.w.kind == Kind::Time ? "Time to go" : "Strokes to go"; } else { big = "Ready"; what = "Starts on your stroke"; }
    }
    drawBar(c, pause ? "Paused" : t);
    const bool rest = p.phase == Pieces::Phase::Rest;
    c.text(SMALL, 12, 34, rest ? "Rest" : "Split /500 m"); c.text(NUM, 10, 50, rest ? big : fmtSplit(splitOf(s->speed())));
    c.text(SMALL, 388, 34, "Rate", false, Align::Right); c.text(NUM, 388, 50, std::isfinite(s->liveRate()) ? to_string(rnd(s->liveRate())) : "--", false, Align::Right);
    c.box(10, 126, 380, 2, false);
    const bool piece = p.phase != Pieces::Phase::Idle && !rest; const double dps = s->strokes.empty() || !std::isfinite(s->liveRate()) ? kNaN : s->strokes.back().dps;
    struct { const char* k; string v; } cells[] = {{piece ? what.c_str() : "Distance", piece ? big : commas(rnd(s->distance())) + " m"}, {"Time", fmtTime(s->elapsed())}, {"Per stroke", std::isfinite(dps) ? fixed1(dps) + " m" : "--"}};
    if (!set.heart.id.empty()) cells[2] = {"Heart", bpm() ? to_string(bpm()) + " bpm" : "--"};
    const int xs[] = {12, 172, 290}; for (int i = 0; i < 3; i++) { c.text(SMALL, xs[i], 130, cells[i].k); c.text(BODY, xs[i], 149, cells[i].v); }
  }
  if (s->nav && !pause && s->nav->flash != Navigator::Flash::None) return;
  // The bottom two lines: what Hal last said, or what the keys do while paused.
  c.box(0, 188, Canvas::W, 52, false);
  string say = "Hold Talk to ask Hal";
  if (pause) say = "Start to carry on. Hold Start to finish.";
  else if (!saved || !status.card) say = "This row isn't being saved. Check the card.";
  else if (!status.sensor) say = "The motion sensor isn't answering, so there's no rate.";
  else if (now - captionT < 12) { say = caption; for (size_t i = 0; i < say.size(); i++) if (!i || (i > 1 && say[i - 1] == ' ' && strchr(".!?", say[i - 2]))) say[i] = toupper(say[i]); }
  else if (s->nav && s->nav->done) say = "Lap to race again. Start to stop.";
  c.wrap(SMALL, 200, Canvas::lines(SMALL, 384, say).size() > 1 ? 191 : 202, 384, say, 2, true, Align::Centre);
}
void Unit::drawReview(Canvas& c) const {
  const bool extra = !sum.pieces.empty() || !sum.runs.empty(); int p = at;
  drawBar(c, sum.sim ? "Practice, not saved" : saved ? "Saved" : "Not saved. Check the card");
  if (p == 0) {
    c.text(NUM, 12, 34, commas(rnd(sum.dist)) + ""); c.text(SMALL, 14, 100, "metres"); c.text(NUM, 388, 34, fmtTime(sum.time), false, Align::Right); c.text(SMALL, 388, 100, "time", false, Align::Right);
    c.box(10, 126, 380, 2, false); struct { const char* k; string v; } q[] = {{"Average split", fmtSplit(sum.split)}, {"Rate", std::isfinite(sum.rate) ? fixed1(sum.rate) : "--"}, {"Strokes", to_string(sum.strokes)}}; const int xs[] = {12, 172, 290}; for (int i = 0; i < 3; i++) { c.text(SMALL, xs[i], 130, q[i].k); c.text(BODY, xs[i], 149, q[i].v); }
    c.wrap(SMALL, 12, 184, 376, sum.d.good.empty() ? "" : sum.d.good[0], 1);
  } else if (extra && p == 1) {
    int y = 36; for (size_t i = 0; i < sum.pieces.size() && y < 200; i++, y += 28) { auto& r = sum.pieces[i]; c.text(BODY, 12, y, to_string(i + 1) + ". " + to_string(rnd(r.dist)) + " m, " + fmtTime(r.time) + ", " + fmtSplit(r.split)); }
    for (size_t i = 0; i < sum.runs.size() && y < 200; i++, y += 28) c.text(BODY, 12, y, "Race " + to_string(i + 1) + ": " + fmtTime(sum.runs[i].time) + (std::isfinite(sum.runs[i].rate) ? ", rate " + to_string(rnd(sum.runs[i].rate)) : ""));
  } else if (sum.heart && p == 1 + extra + (int)sum.d.work.size()) {
    drawHeart(c, 12, 42); c.text(SMALL, 36, 38, "Heart rate, beats a minute"); c.text(NUM, 12, 66, to_string(sum.heart)); c.text(SMALL, 14, 134, "average"); c.text(NUM, 388, 66, to_string(sum.heartMax), false, Align::Right); c.text(SMALL, 388, 134, "highest", false, Align::Right);
  } else { const auto& w = sum.d.work.at(p - 1 - (extra ? 1 : 0)); c.wrap(BODY, 12, 34, 376, w.title, 1); int y = 66; y += c.wrap(SMALL, 12, y, 376, w.evidence, 3) + 4; c.wrap(SMALL, 12, y, 376, w.fix, 4); }
  c.text(SMALL, 200, 214, "Lap for more. Start for home", false, Align::Centre);
}
void Unit::draw(Canvas& c) const {
  c.clear();
  switch (page) {
    case Page::Home: drawList(c, "Halcyon A\xebtos"); break;
    case Page::Workout: drawList(c, "Workout"); break;
    case Page::Course: drawList(c, "Beach sprint"); break;
    case Page::Settings: drawList(c, "Settings"); break;
    case Page::Ask: drawList(c, "Ask Hal"); break;
    case Page::Heart: drawList(c, "Heart rate"); break;
    case Page::Row: drawRow(c); break;
    case Page::Review: drawReview(c); break;
    case Page::Off: break;
  }
}
}  // namespace aetos
