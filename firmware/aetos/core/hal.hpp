// Hal: what to say, when to say it, and how to answer. Ported from the app's js/hal.js and js/script.js.
// Rules that need a camera stay on Proteus and the phone: this unit has none.
#pragma once
#include <map>
#include <string>
#include "signal.hpp"

namespace aetos {
struct Topic { std::string key, title; std::vector<std::string> why; std::string fix, drill; };
/** One stroke as recorded. el: seconds of session time. Missing numbers are NaN. */
struct Rec { int n; double t, el, rate, split, dist, dps, drive, rec, ratio, peak, check; };
struct Finding { std::string key, area; int priority; std::vector<std::string> cues; std::string detail; };
struct Context { std::vector<Rec> strokes; double rate = 0, split = 0; bool inPiece = false; std::string focus; };
using Lines = std::vector<std::string>;

double median(std::vector<double> v);                   // ignores NaN; NaN if empty
double mean(const std::vector<double>& v);
std::string fixed1(double v), commas(long n), fmtSplit(double s), fmtTime(double t), saySplit(double s), sayTime(double t);
inline long rnd(double v) { return (long)std::floor(v + 0.5); }

const std::vector<Topic>& topics();
const Topic* topic(const std::string& key);
std::vector<Finding> evaluate(const Context& c);

enum class Chat { Quiet, Normal, Chatty };
class CueEngine {
 public:
  Chat level = Chat::Normal; std::string on;            // on: the fault being worked on
  struct State { int streak = 0, gone = 0, times = 0; double spoke = -1e9; bool praised = true; };
  std::vector<std::pair<std::string, State>> state;     // in the order the faults first appeared
  struct Cue { std::string text; bool praise; };
  std::optional<Cue> onStroke(double t, int n, const std::vector<Finding>& f);
  void note(double t, int n);                           // Hal has just said something else, so leave a pause
  State& of(const std::string& key); const State* find(const std::string& key) const;
 private:
  bool gap(double t, int n, double k = 1) const;
  double lastT = -1e9; int lastN = -1000; size_t pi = 0;
};

Lines explain(const Finding& f, bool resting);
Lines positives(const std::vector<Rec>& s);
Lines pieceReview(const std::vector<Rec>& s);
Lines report(const std::vector<Rec>& s, const std::vector<Finding>& f);
Lines answer(const std::string& key, const std::vector<Rec>& s, const std::vector<Finding>& f, bool resting);
struct Work { std::string title, evidence, fix, drill; double share; };
struct Debrief { Lines good; std::vector<Work> work; };
Debrief debrief(const std::vector<Rec>& s);
enum class Kind { None, Distance, Time, Strokes };
std::string motivate(const std::vector<Rec>& s, Kind kind, double remaining, double split, double dist);

/** Turns any line Hal says into the recorded phrases that make it up. */
Lines phrases(const std::string& text);
}  // namespace aetos
