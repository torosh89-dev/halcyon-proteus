#include "course.hpp"
#include <algorithm>

namespace aetos {
Pt project(const Mark& o, double lat, double lon) { return {(lon - o.lon) * kRad * kEarth * std::cos(o.lat * kRad), (lat - o.lat) * kRad * kEarth}; }
Mark unproject(const Mark& o, Pt p) { Mark m; m.lat = o.lat + p.y / kEarth / kRad; m.lon = o.lon + p.x / (kEarth * std::cos(o.lat * kRad)) / kRad; return m; }
static double gap(Pt a, Pt b) { return std::hypot(b.x - a.x, b.y - a.y); }
static double bearing(Pt a, Pt b) { return std::atan2(b.x - a.x, b.y - a.y) / kRad; }

std::vector<Mark> inOrder(const Course& c, std::optional<Mark> from) {
  auto left = c.buoys; if (left.empty()) return left;
  Mark at = from ? *from : left[0]; const Mark o = at; std::vector<Mark> out;
  auto q = [&](const Mark& m) { return project(o, m.lat, m.lon); };
  while (!left.empty()) {
    size_t b = 0; for (size_t j = 1; j < left.size(); j++) if (gap(q(at), q(left[j])) < gap(q(at), q(left[b]))) b = j;
    at = left[b]; left.erase(left.begin() + b); out.push_back(at);
  }
  return out;
}

void Heading::setYaw(double t, double y) {
  yaw = y; yawT = t; if (hist.empty() || t - hist.back().t > 0.2) hist.push_back({t, y});
  while (t - hist.front().t > 2.5) hist.pop_front();
}
void Heading::track(double t, double c, double speed) {
  cog = c; if (std::isnan(yaw) || t - yawT > 1 || speed < 1.2) return;
  double spread = 0; for (auto& h : hist) spread = std::max(spread, std::fabs(wrap(h.y - yaw)));
  if (std::isnan(off)) off = wrap(cog - yaw); else if (spread < 9) off = wrap(off + 0.3 * wrap(cog - yaw - off));
}
double Heading::at(double t) const { return !std::isnan(off) && t - yawT < 1 ? wrap(yaw + off) : cog; }

static const int MARKS[] = {300, 200, 150, 100, 70, 50};
Navigator::Navigator(Course c, double turnAt, bool cox) : course(std::move(c)), cox(cox), turnAt(turnAt > 0 ? turnAt : 5) { if (course.finish) course.finish->finish = true; reset(); }
void Navigator::reset() {
  i = 0; legs.reset(); t0.reset(); done = false; flash = Flash::None; count = 4; turned.reset(); nearest = kInf; said.clear(); lastSay = -1e9; offSince.reset(); lost = false; splits.clear();
}
std::vector<Mark> Navigator::withFinish(std::vector<Mark> v) const { if (course.finish) v.push_back(*course.finish); return v; }
std::vector<Mark> Navigator::marks() const { return legs ? *legs : withFinish(inOrder(course, course.finish)); }
std::optional<Mark> Navigator::target() const { if (done) return {}; auto m = marks(); if (i < (int)m.size()) return m[i]; return {}; }
std::string Navigator::name() const { return !target() ? "Finished" : isFinish() ? "Finish" : "Buoy " + std::to_string(i + 1); }

void Navigator::fix(const Fix& f) {
  if (f.acc > 30) return;
  if (!origin) { auto m = marks(); Mark o; o.lat = f.lat; o.lon = f.lon; origin = m.empty() ? o : m[0]; }
  const Pt p = project(*origin, f.lat, f.lon); if (!fixes.empty() && f.t <= fixes.back().t) return;
  double speed = f.speed, cog = kNaN; const F* back = nullptr;
  for (auto& x : fixes) if (f.t - x.t < 4 && gap(x.p, p) > 3) { back = &x; break; }
  if (!(speed >= 0)) speed = fixes.empty() ? 0 : gap(fixes.back().p, p) / (f.t - fixes.back().t);
  if (!std::isnan(f.heading) && speed > 0.8) cog = f.heading; else if (back) cog = bearing(back->p, p);
  if (!std::isnan(cog)) head.track(f.t, wrap(cog), speed);
  fixes.push_back({f.t, p, speed, std::min(std::max(f.lag, 0.0), 2.0)}); while (fixes.size() > 8 && f.t - fixes.front().t > 4) fixes.pop_front();
}
/** The boat now: the last fix carried forward along the heading. */
std::optional<Navigator::Where> Navigator::where(double t) const {
  if (fixes.empty() || t - fixes.back().t > 6) return {};
  const F& f = fixes.back(); const double h = head.at(t), d = std::isnan(h) || f.speed < 0.5 ? 0 : f.speed * std::min(t - f.t + f.lag, 2.0), r = std::isnan(h) ? 0 : h * kRad;
  return Where{{f.p.x + d * std::sin(r), f.p.y + d * std::cos(r)}, h, f.speed};
}
Side Navigator::side() const {
  auto m = marks(); if (done || i >= (int)m.size() || m[i].finish) return Side::None;
  if (m[i].side != Side::None) return m[i].side;
  if (i + 1 >= (int)m.size() || !from || !origin) return Side::None;
  const double d = wrap(bearing(at(m[i]), at(m[i + 1])) - bearing(*from, at(m[i])));
  return std::fabs(d) < 10 || std::fabs(d) > 150 ? Side::None : d > 0 ? Side::Bow : Side::Stroke;
}

Navigator::Out Navigator::tick(double t, double dps) {
  const auto w = where(t); Out out; if (flash != Flash::None && flashUntil <= t) flash = Flash::None;
  if (!w) { view.reset(); if (!lost && !fixes.empty()) { lost = true; out.say = "GPS is weak. Trust your eyes."; } return out; }
  lost = false;
  if (!legs) { auto m = marks(); legs = withFinish(inOrder(course, unproject(m.empty() ? *origin : m[0], w->p))); from = w->p; }
  if (done || legs->empty()) { view = View{}; return out; }
  if (!t0) { if (w->speed > 1.5) t0 = t; from = w->p; }
  const Pt b = at((*legs)[i]); const bool finish = (*legs)[i].finish; const double dist = gap(w->p, b), rel = std::isnan(w->heading) ? kNaN : wrap(bearing(w->p, b) - w->heading);
  const bool known = !std::isnan(rel); nearest = std::min(nearest, dist);
  view = View{dist, rel, !known ? kNaN : cox ? rel : -rel, t0 ? t - *t0 : 0, w->heading, w->p, advice(rel)};
  if (!t0) return out;
  auto ran = [&] { done = true; runs.push_back({t - *t0, splits}); splits.clear(); out.ran = true; };
  if (finish) {
    const double leg = bearing(*from, b) * kRad, along = (w->p.x - b.x) * std::sin(leg) + (w->p.y - b.y) * std::cos(leg);
    if (dist < 40 && along >= 0) { ran(); return out; }
  } else {
    // Three strokes out, count each one down; then the turn.
    const double step = std::min(std::max(dps ? dps : 7.0, 4.0), 12.0), r = dist - turnAt; const bool facing = !known || std::fabs(rel) < 60;
    if (!turned && facing && r <= 3 * step) {
      const int n = r <= 0 ? 0 : (int)std::ceil(r / step);
      if (n < count) {
        count = n; lastSay = t;
        if (n) { flash = Flash::Count; flashN = n; flashUntil = t + 6; out.say = n == 1 ? "One." : n == 2 ? "Two." : "Three."; }
        else { turned = Turned{t, w->heading}; flash = Flash::Turn; flashSide = side(); flashUntil = t + 2.4; out.say = "Turn. Turn. Turn."; }
        return out;
      }
    }
    const bool more = i + 1 < (int)legs->size(), swung = turned && !std::isnan(turned->h) && !std::isnan(w->heading) && std::fabs(wrap(w->heading - turned->h)) > 70;
    const bool missed = more && nearest < 40 && dist > nearest + 8 && gap(w->p, at((*legs)[i + 1])) < dist;
    if ((nearest <= 15 && dist > nearest + 4) || (swung && nearest < 15) || missed) {
      splits.push_back(t - *t0); i++; from = b; nearest = kInf; count = 4; turned.reset(); flash = Flash::None; said.clear(); offSince.reset();
      if (!more) { ran(); return out; }
      const double d = gap(w->p, at((*legs)[i])); for (int m : MARKS) if (m > d - 15) said.insert(m);
      out.say = std::string(isFinish() ? "Now for the finish" : "Next buoy") + ". " + metres(d); lastSay = t; return out;
    }
    if (count < 4) return out;
  }
  // On the way: the distance at each mark, and a steer whenever the boat has pointed off it for a while.
  int mark = 0; for (int m : MARKS) if (dist <= m && dist > m - 8 && !said.count(m)) { mark = m; break; }
  const bool bad = known && std::fabs(rel) > 12;
  if (!bad) offSince.reset(); else if (!offSince) offSince = t;
  if (mark && t - lastSay > 3) {
    said.insert(mark); lastSay = t; const auto s = spoken(rel); out.say = metres(mark) + (s.empty() ? "" : " " + s);
    const Side d = side(); if (mark == 50 && d != Side::None) out.say += std::string(" The next turn is to ") + (d == Side::Bow ? "bow" : "stroke") + " side.";
  } else if (bad && t - *offSince > 2.5 && t - lastSay > 7) { lastSay = t; out.say = spoken(rel); }
  return out;
}
std::string Navigator::metres(double d) const { return std::to_string(std::max(10, (int)std::floor(d / 10 + 0.5) * 10)) + " metres to the " + (isFinish() ? "finish" : "buoy") + "."; }
std::string Navigator::spoken(double rel) const {
  if (std::isnan(rel)) return "";
  const std::string s = rel > 0 ? "bow side." : "stroke side."; const double a = std::fabs(rel);
  return a <= 7 ? "Straight at it." : a <= 20 ? "Keep going, a touch to " + s : a <= 100 ? "Keep going, turn more to " + s : "It's behind you. Turn back to " + s;
}
std::string Navigator::advice(double rel) const {
  if (std::isnan(rel)) return "Row a few strokes to find your heading";
  // Rowers sit facing the stern, so stroke side is on their right. Coxes face forward.
  const bool stroke = rel <= 0; const std::string h = std::string(stroke ? "stroke" : "bow") + " side, your " + (stroke != cox ? "right" : "left"); const double a = std::fabs(rel);
  return a <= 7 ? "Straight at it" : a <= 20 ? "A touch to " + h : a <= 100 ? "Turn more to " + h : "Behind you. Turn back to " + h;
}
}  // namespace aetos
