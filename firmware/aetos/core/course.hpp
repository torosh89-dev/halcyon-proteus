// Beach sprint: where the boat is on a marked course, which way to steer, and when to turn. Ported from the app's js/course.js.
// Angles are degrees clockwise. "Stroke side" is port and "bow side" is starboard, as crews call them.
#pragma once
#include <functional>
#include <set>
#include <string>
#include "signal.hpp"

namespace aetos {
enum class Side { None, Stroke, Bow };
struct Mark { double lat = 0, lon = 0; Side side = Side::None; bool finish = false; };
struct Course { std::vector<Mark> buoys; std::optional<Mark> finish; };
struct Pt { double x, y; };                             // metres east, north
Pt project(const Mark& origin, double lat, double lon);
Mark unproject(const Mark& origin, Pt p);
/** Buoys in the order they're raced: the nearest to the start first, then the nearest to that one. */
std::vector<Mark> inOrder(const Course& c, std::optional<Mark> from);

/** The boat's heading from the unit's own turning sense, lined up with the GPS track whenever the boat runs straight. */
class Heading {
 public:
  void setYaw(double t, double yaw);
  void track(double t, double cog, double speed);
  double at(double t) const;                            // NaN until known
 private:
  double off = kNaN, yaw = kNaN, yawT = 0, cog = kNaN;
  struct H { double t, y; }; std::deque<H> hist;
};

class Navigator {
 public:
  Navigator(Course c, double turnAt = 5, bool cox = false);
  void reset();
  void setYaw(double t, double yaw) { head.setYaw(t, yaw); }
  void fix(const Fix& f);
  struct Run { double time; std::vector<double> legs; double rate = kNaN; };
  struct Out { std::string say; bool ran = false; };
  /** Call about 10 times a second. dps: metres a stroke, or 0 if unknown. */
  Out tick(double t, double dps);

  enum class Flash { None, Count, Turn };
  struct View { double dist = kNaN, rel = kNaN, arrow = kNaN, time = 0, heading = kNaN; Pt p{0, 0}; std::string advice; };
  std::optional<View> view;                             // empty while GPS is lost
  Flash flash = Flash::None; int flashN = 0; Side flashSide = Side::None;
  bool done = false; int count = 4, i = 0; bool running() const { return !done && t0 && view && view->dist > 0; }
  std::vector<Run> runs;
  Course course; bool cox;

  std::vector<Mark> marks() const;
  std::optional<Mark> target() const;
  bool isFinish() const { auto m = target(); return m && m->finish; }
  std::string name() const;
  Side side() const;                                    // which way the boat turns at the target, when that's clear
  Pt at(const Mark& m) const { return project(*origin, m.lat, m.lon); }
  std::string metres(double d) const, spoken(double rel) const, advice(double rel) const;
  bool turning() const { return turned.has_value(); }
  bool placed() const { return origin.has_value(); }
 private:
  struct Where { Pt p; double heading, speed; };
  std::optional<Where> where(double t) const;
  std::vector<Mark> withFinish(std::vector<Mark> v) const;
  double turnAt; Heading head; std::optional<Mark> origin;
  struct F { double t; Pt p; double speed, lag; }; std::deque<F> fixes;
  std::optional<std::vector<Mark>> legs; std::optional<double> t0, offSince; std::optional<Pt> from;
  struct Turned { double t, h; }; std::optional<Turned> turned;
  double flashUntil = 0, nearest = kInf, lastSay = -1e9; std::set<int> said; std::vector<double> splits; bool lost = false;
};
}  // namespace aetos
