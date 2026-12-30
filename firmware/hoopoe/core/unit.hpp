// The whole of Hoopoe except the wiring: menus, keys, screens and saving. Runs the same on the chip and on a desk.
// The menus and keys work like Aëtos's: Start chooses, Lap moves on, Mode goes back.
#pragma once
#include <memory>
#include "canvas.hpp"
#include "heart.hpp"
#include "log.hpp"
#include "outing.hpp"

namespace hoopoe {
using aetos::Canvas; using aetos::HeartDevice; using aetos::HeartNow; using aetos::kNaN;
struct WifiNow { bool on = false; std::string name, password, address; int phones = 0; std::string news; };
/** What the unit needs from the hardware. */
struct Platform {
  virtual ~Platform() = default;
  virtual bool save(const std::string& name, const std::string& text) = 0;            // replaces the file
  virtual bool append(const std::string& name, const std::string& text) = 0;
  virtual std::string load(const std::string& name) = 0;                              // empty if missing
  virtual void remove(const std::string& name) = 0;
  virtual std::vector<std::string> rows() = 0;          // the names of saved rows, newest first
  virtual double room() = 0;                            // how much of the storage is free, 0 to 1
  virtual std::string stamp() = 0;                      // a name for a new row, e.g. "20261228-071502", from GPS time
  virtual void screen(int contrast, bool flip) = 0;     // contrast 0 to 10
  virtual void heartSearch(bool) {}
  virtual void heartUse(const HeartDevice&) {}
  virtual void gps(bool) {}                             // its power
  virtual void wifi(bool) {}                            // the page a phone opens to take rows off and put new software on
  virtual void powerOff() = 0;
};
enum class Key { Start, Lap, Mode };
struct Status { double battery = kNaN; bool sensor = true, bluetooth = true; WifiNow wifi; };   // battery: volts across the three cells

struct Settings { int window = 3, contrast = 5, view = 0; bool nimh = false, flip = false; HeartDevice heart; std::string write() const; void read(const std::string& text); };
/** What's left of a row once it's finished. It is also the text file saved beside the strokes. */
struct Summary {
  double dist = 0, time = 0, rate = kNaN, split = kNaN; int strokes = 0, heart = 0, heartMax = 0; std::vector<std::string> lines;       // one a piece, lap and 500 m
  std::string write() const; static Summary read(const std::string& text);
};
std::string strokesFile(const std::string& row); std::string summaryFile(const std::string& row); std::string rowTitle(const std::string& row);

class Unit {
 public:
  explicit Unit(Platform& p);
  void imu(double t, Vec3 accel); void fix(const Fix& f); void heart(const HeartNow& h);
  void tick(double t);                                  // about 10 times a second
  void press(Key k, bool held = false);                 // held: called once, when a key has been down for 0.8 s
  void draw(Canvas& c) const;
  const Outing* outing() const { return s.get(); }
  bool usesRadio() const { return page == Page::Wifi; }
  Status status; Settings set;
  enum class Page { Home, Workout, Rows, Settings, Heart, Wifi, Row, Review, Delete, Off };
  Page page = Page::Home;
 private:
  void go(Page p, int to = 0); void tell(const std::string& t) { note = t; noteT = now; } void turnOff();
  int bpm() const { return !set.heart.id.empty() && now - beat.at < 6 ? beat.bpm : 0; }
  bool gpsGood() const { return sim || (haveFix && now - lastFix.t < 5 && lastFix.acc <= 30); }
  double charge() const;                                // 0 to 1, NaN if not measured
  void beginRow(bool practice, const Workout* w); void finishRow(); void flush(); void saveSettings(); void choose(); std::vector<std::string> items() const; int reviewPages() const;
  void drawList(Canvas& c, const std::string& title) const; void drawBar(Canvas& c, const std::string& left, bool plain = false) const; void drawRow(Canvas& c) const; void drawReview(Canvas& c) const; void drawWifi(Canvas& c) const; void drawBanner(Canvas& c, const std::string& text) const; void drawHeart(Canvas& c, int x, int y) const;
  Platform& hw; std::unique_ptr<Outing> s; std::unique_ptr<aetos::Simulator> sim; double now = 0; int at = 0; Fix lastFix; bool haveFix = false, saved = true, fresh = false;
  std::string row, pending, caption, note; double captionT = -1e9, noteT = -1e9, touched = 0, movedAt = 0; int unsaved = 0; HeartNow beat; double beatSum = 0, nextBeat = 0; int beats = 0, beatMax = 0; std::vector<std::string> rows; Summary sum;
};
}  // namespace hoopoe
