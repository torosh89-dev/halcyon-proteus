// The whole instrument except the wiring: menus, buttons, screens, saving. Runs the same on the chip and on a desk.
#pragma once
#include <memory>
#include "canvas.hpp"
#include "heart.hpp"
#include "session.hpp"

namespace aetos {
/** What the unit needs from the hardware. */
struct Platform {
  virtual ~Platform() = default;
  virtual void speak(const Lines& phrases, const std::string& text, bool urgent) = 0;
  virtual void hush() = 0;
  virtual void volume(int step) = 0;                    // 0 (off) to 5
  virtual bool save(const std::string& name, const std::string& text) = 0;            // replaces the file, all or nothing
  virtual bool append(const std::string& name, const std::string& text) = 0;
  virtual std::string load(const std::string& name) = 0;                              // empty if missing
  virtual std::string stamp() = 0;                      // folder name for a new row, e.g. "20261228-0715", from GPS time
  virtual void heartSearch(bool) {}                     // look for straps and watches, or stop looking
  virtual void heartUse(const HeartDevice&) {}          // the one to stay connected to. An empty id means none
  virtual void powerOff() = 0;
};
enum class Key { Start, Lap, Talk };
struct Status { double battery = kNaN; bool card = true, sensor = true, bluetooth = true; };             // battery 0 to 1, NaN if not measured

struct Settings {
  int volume = 4, talk = 1, window = 3, turnAt = 5, rate = 0, split = 0; bool cox = false, steer = true; HeartDevice heart; int heartLimit = 0;      // Hal speaks up above this. 0: never
  std::string write() const; void read(const std::string& text);
};
std::string writeCourse(const Course& c); Course readCourse(const std::string& text);

class Unit {
 public:
  explicit Unit(Platform& p);
  void imu(double t, Vec3 accel, Vec3 gyroDps); void fix(const Fix& f); void heart(const HeartNow& h);
  void tick(double t);                                  // about 10 times a second
  void press(Key k, bool held = false);                 // held: called once, when a key has been down for 0.8 s
  void draw(Canvas& c) const;
  bool rowing() const { return s != nullptr; }
  const Session* session() const { return s.get(); }
  Status status; Settings set; Course course;
  enum class Page { Home, Workout, Course, Settings, Heart, Row, Ask, Review, Off };
  Page page = Page::Home;
 private:
  void go(Page p) { if ((p == Page::Heart) != (page == Page::Heart)) hw.heartSearch(p == Page::Heart); page = p; at = 0; }
  int bpm() const { return !set.heart.id.empty() && now - beat.at < 6 ? beat.bpm : 0; }             // 0 if there's nothing recent
  void beginRow(bool sim, bool beach, const Workout* w); void finishRow(); void leaveReview();
  void onStroke(const Rec& r); void flushStrokes(); void saveSettings(); void choose(); void markHere(bool finish); std::vector<std::string> items() const;
  void drawList(Canvas& c, const char* title) const; void drawRow(Canvas& c) const; void drawBeach(Canvas& c) const; void drawReview(Canvas& c) const; void drawHeart(Canvas& c, int x, int y) const; void drawBar(Canvas& c, const std::string& left) const; void drawArrow(Canvas& c, int x, int y, int r, double deg) const;
  Platform& hw; std::unique_ptr<Session> s; std::unique_ptr<Simulator> sim; YawTracker yaw; double now = 0; int at = 0; Fix lastFix; bool haveFix = false, saved = true, beach = false;
  std::string dir, pending, caption, note; double captionT = -1e9, noteT = -1e9; int unsaved = 0; HeartNow beat; double beatSum = 0, nextBeat = 0; int beats = 0, beatMax = 0;
  struct Summary { double dist = 0, time = 0, rate = kNaN, split = kNaN; int strokes = 0; std::vector<Result> pieces; std::vector<Navigator::Run> runs; Debrief d; bool sim = false; int heart = 0, heartMax = 0; } sum;
};
}  // namespace aetos
