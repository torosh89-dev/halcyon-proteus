// One outing: fuses strokes, GPS, the workout, the course and Hal. Ported from the app's js/session.js.
#pragma once
#include <functional>
#include "course.hpp"
#include "hal.hpp"

namespace aetos {
/** Where a workout stands: seconds, metres and strokes so far. */
struct State { double t, dist; int n; };
struct Workout { Kind kind = Kind::None; double amount = 0; int reps = 1; double rest = 0, rate = 0, split = 0; bool standing = false; };
struct Result { int rep, reps; Kind kind; double amount, dist, time, split, rate = kNaN; int n0; bool stopped; };

/** Runs a workout: count-in, calls, rests, results. */
class Pieces {
 public:
  enum class Phase { Idle, Pending, Active, Rest } phase = Phase::Idle;
  Workout w; std::vector<Result> results; int i = 0;
  bool active() const { return phase == Phase::Active; }
  std::string request(Workout w);
  double remaining(const State& s) const;
  std::string onCatch(const State& s);
  struct Out { std::string call; std::optional<Result> result; };
  Out tick(const State& s);
  std::optional<Result> stop(const State& s);
 private:
  std::string begin(const State& s), once(const std::string& key, const std::string& text);
  Result finish(const State& s, bool stopped = false);
  int count = 0, n0 = 0; double t0 = 0, d0 = 0, restEnd = 0; std::set<std::string> said;
};

struct Config {
  double window = 3; Chat chat = Chat::Normal; int callEvery = 30; bool autoExplain = true; double easyRate = 18, rate = 0, split = 0; int heartLimit = 0; bool heartChosen = false;      // limit 0: none
  Course course; double turnAt = 5; bool cox = false;
};
enum class Say { Call, Answer, Explain, Cue, Praise };
struct Lap { double el, dist, time, len, split; };
/** What the rower can ask from the Talk menu. Speech recognition, if added later, only has to call these. */
enum class Ask { Split, Rate, Distance, Time, Summary, Technique, Explain, Drill, Review, Motivate, Stop, Less, More, WhereMark, MarkBuoy, MarkFinish, GoAgain, Repeat, Heart };

class Session {
 public:
  using OnTalk = std::function<void(const std::string& text, Say kind)>;
  using OnStroke = std::function<void(const Rec&)>;
  Session(double t0, Config cfg, OnTalk onTalk = nullptr, OnStroke onStroke = nullptr);
  void imu(double t, Vec3 a);
  void yaw(double t, double deg) { if (nav) nav->setYaw(t, deg); }
  void fix(const Fix& f);
  void heart(int bpm) { bpm_ = bpm; }                   // beats a minute, 0 if there's nothing recent. Set it before tick
  void tick(double t);                                  // about 10 times a second
  void pause(); void resume(); Lap lap();
  void ask(Ask a); void askAbout(const std::string& topic);
  void setRate(int n); void setSplit(double s); void focusOn(const std::string& area); void start(const Workout& w);
  bool mark(bool finish);                               // adds the boat's position to cfg.course. False without GPS
  void useCourse(const Course& c);

  bool paused() const { return pausedAt.has_value(); }
  double elapsed() const { return pausedAt.value_or(now) - t0 - pausedFor; }
  double distance() const { return shown; }
  double speed() const { return gps.last && now - gps.last->t < 5 ? gps.speed : kNaN; }
  double liveRate() const { return !strokes.empty() && now - lastStrokeT < 6 ? strokes.back().rate : kNaN; }
  bool resting() const { return !pieces.active() && (strokes.empty() || now - lastStrokeT > 5 || strokes.back().rate < cfg.easyRate); }
  State state() const { return {elapsed(), shown, (int)strokes.size()}; }
  bool gpsFresh() const { return gps.last && now - gps.last->t < 5; }

  Config cfg; std::vector<Rec> strokes; std::vector<Lap> laps; Pieces pieces; std::optional<Navigator> nav; std::vector<Finding> findings; std::string lastLine;
 private:
  void stroke(const Stroke& e); void say(const std::string& text, Say k, double delay = 0); void emit(const std::string& text, Say k);
  void pieceDone(Result r); std::string numbers() const; void deepen(Lines l);
  std::vector<Rec> tail(size_t n) const { return strokes.size() > n ? std::vector<Rec>(strokes.end() - n, strokes.end()) : strokes; }
  double t0, now, pausedFor = 0; std::optional<double> pausedAt;
  std::optional<StrokeDetector> det; std::vector<double> probe; double detSince = 0; std::optional<double> lastCatchSeen; SplitTracker gps; CueEngine cues; Lines review;
  std::map<std::string, double> explained; double rate, split; std::string focus; std::deque<std::string> deep; double speakingUntil = 0;
  struct Later { double at; std::string text; Say kind; }; std::vector<Later> later; OnTalk onTalk; OnStroke onStroke;
  void watchHeart(); int bpm_ = 0, beats = 0; double beatSum = 0, nextBeat = 0, overSince = -1, limitSaid = -1e9; bool over = false;
  double shown = 0, lastStrokeT = -1e9; int lastCall = 0;
};
}  // namespace aetos
