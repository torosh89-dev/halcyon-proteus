#include "hal.hpp"
#include <algorithm>
#include <cstdio>
#include <cstring>

namespace aetos {
#include "knowledge.inc"
using std::string; using std::to_string;
const std::vector<Topic>& topics() { return TOPICS; }
const Topic* topic(const string& k) { for (auto& t : TOPICS) if (t.key == k) return &t; return nullptr; }

double median(std::vector<double> v) {
  v.erase(std::remove_if(v.begin(), v.end(), [](double x) { return !std::isfinite(x); }), v.end());
  const size_t n = v.size(); if (!n) return kNaN; std::sort(v.begin(), v.end());
  return n % 2 ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}
double mean(const std::vector<double>& v) { if (v.empty()) return kNaN; double s = 0; for (double x : v) s += x; return s / v.size(); }
static double sd(const std::vector<double>& v) { const double m = mean(v); double s = 0; for (double x : v) s += (x - m) * (x - m); return v.empty() ? kNaN : std::sqrt(s / v.size()); }
static int count(const std::vector<double>& v) { return std::count_if(v.begin(), v.end(), [](double x) { return std::isfinite(x); }); }
template <class V> static std::vector<double> all(const V& s, double Rec::*k) { std::vector<double> o; for (auto& r : s) o.push_back(r.*k); return o; }

string fixed1(double v) {
  if (std::fabs(std::fmod(std::fabs(v) * 4, 2)) == 1) v += v < 0 ? -0.01 : 0.01;          // an exact tie: round it up, as the app does
  char b[32]; snprintf(b, sizeof b, "%.1f", v); return b;
}
string commas(long n) { string s = to_string(n); for (int i = (int)s.size() - 3; i > 0; i -= 3) s.insert(i, ","); return s; }
string fmtSplit(double s) {
  if (!std::isfinite(s) || s <= 0 || s > 599) return "-:--.-";
  const long d = rnd(s * 10); char b[40]; snprintf(b, sizeof b, "%ld:%02ld.%ld", d / 600, d % 600 / 10, d % 10); return b;
}
string fmtTime(double t) {
  const long v = std::max(0L, (long)std::floor(t)), h = v / 3600, m = v / 60 % 60, s = v % 60; char b[40];
  if (h) snprintf(b, sizeof b, "%ld:%02ld:%02ld", h, m, s); else snprintf(b, sizeof b, "%ld:%02ld", m, s); return b;
}
static const char* DIGIT[] = {"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"};
string saySplit(double s) {
  if (!std::isfinite(s) || s <= 0 || s > 599) return "no split";
  const long r = rnd(s), m = r / 60, x = r % 60;
  return string(DIGIT[m]) + (x == 0 ? " flat" : x < 10 ? string(" oh ") + DIGIT[x] : " " + to_string(x));
}
string sayTime(double t) {
  const long v = rnd(t), m = v / 60, s = v % 60; const string mm = to_string(m) + (m == 1 ? " minute" : " minutes");
  return m && s ? mm + " " + to_string(s) : m ? mm : to_string(s) + " seconds";
}
static string cap(string s) { if (!s.empty()) s[0] = toupper(s[0]); return s; }

// ---------------------------------------------------------------- rules to findings

std::vector<Finding> evaluate(const Context& c) {
  std::vector<Finding> out; const int have = c.strokes.size();
  auto last = [&](int n) { return std::vector<Rec>(c.strokes.end() - n, c.strokes.end()); };
  if (c.rate && have >= 4) {
    const double r = median(all(last(4), &Rec::rate)), off = r - c.rate; const string t = to_string(rnd(c.rate));
    if (std::fabs(off) > 1) out.push_back({"rate", "rate", c.inPiece ? 70 : 55, off < 0 ? Lines{"Rate up. Find " + t + ".", "Sharper hands, " + t + "."} : Lines{"Bring it down to " + t + ".", "Longer, slower slide. " + t + ".", "Settle to " + t + "."}, "Rate " + fixed1(r) + " against a target of " + t + "."});
  }
  if (c.split && have >= 6) {
    const auto v = all(last(6), &Rec::split); const double m = median(v); const string want = saySplit(c.split);
    if (count(v) >= 4 && m - c.split > 2) out.push_back({"split", "split", c.inPiece ? 65 : 45, {cap(saySplit(m)) + ". Need " + want + ". Squeeze the legs.", "Split's drifting. Find " + want + ".", "More power through the legs. Hold the rate."}, "Split " + fmtSplit(m) + " against a target of " + fmtSplit(c.split) + "."});
  }
  if (c.inPiece && have >= 20) {
    const auto s = last(20); const auto a = all(std::vector<Rec>(s.begin(), s.begin() + 6), &Rec::split), b = all(std::vector<Rec>(s.end() - 6, s.end()), &Rec::split); const double d = median(b) - median(a);
    if (count(a) >= 4 && count(b) >= 4 && d >= 2.5) out.push_back({"fade", "split", 62, {"Don't let it fade. Hold the split.", "Stay with it. Legs, legs, legs.", "Same power, every stroke."}, "Split slipped " + fixed1(d) + " seconds over 20 strokes."});
  }
  if (have >= 5) {
    const auto s = last(5); const double r = median(all(s, &Rec::rate)), q = median(all(s, &Rec::ratio)), want = std::max(1.0, 2.2 - 0.05 * std::max(r - 18, 0.0));
    if (q < want - 0.35) out.push_back({"rushing", "rhythm", 50, {"Slow the slide. Let the boat run.", "Patience on the recovery.", "Hands away, then roll up slowly."}, "Your recovery is " + fixed1(q) + " times your drive at rate " + to_string(rnd(r)) + ". Aim for about " + fixed1(want) + "."});
  }
  if (have >= 8) {
    const double v = sd(all(last(8), &Rec::rate));
    if (v >= 1.2) out.push_back({"rhythm", "rhythm", 35, {"Steady rhythm.", "Same stroke every stroke.", "Find the rhythm and hold it."}, "Your rate varies by " + fixed1(v) + " beats over 8 strokes."});
  }
  for (auto& f : out) if (f.area == c.focus) f.priority += 25;
  std::stable_sort(out.begin(), out.end(), [](auto& a, auto& b) { return a.priority > b.priority; });
  return out;
}

// ---------------------------------------------------------------- cue timing: persistence, spacing, one thing at a time, praise

static std::pair<int, int> chat(Chat c) { return c == Chat::Quiet ? std::pair{40, 12} : c == Chat::Chatty ? std::pair{9, 3} : std::pair{18, 6}; }
bool CueEngine::gap(double t, int n, double k) const { const auto [s, m] = chat(level); return t - lastT >= s * k && n - lastN >= m * k; }
void CueEngine::note(double t, int n) { const auto [s, m] = chat(level); lastT = std::max(lastT, t - s / 2.0); lastN = std::max(lastN, n - (m >> 1)); }
const CueEngine::State* CueEngine::find(const string& k) const { for (auto& s : state) if (s.first == k) return &s.second; return nullptr; }
CueEngine::State& CueEngine::of(const string& k) { for (auto& s : state) if (s.first == k) return s.second; state.push_back({k, {}}); return state.back().second; }
std::optional<CueEngine::Cue> CueEngine::onStroke(double t, int n, const std::vector<Finding>& f) {
  for (auto& x : f) of(x.key);
  for (auto& [k, s] : state) { const bool active = std::any_of(f.begin(), f.end(), [&, key = k](auto& x) { return x.key == key; }); if (active) { s.streak++; s.gone = 0; } else { s.streak = 0; s.gone++; } }
  for (auto& [k, s] : state) if (!s.praised && s.gone >= 5) {
    s.praised = true; s.times = 0; if (on == k) on.clear();
    if (gap(t, n, 0.5)) { lastT = t; lastN = n; return Cue{PRAISE[pi++ % PRAISE.size()], true}; }
  }
  if (!gap(t, n)) return {};
  const Finding *best = nullptr, *cur = nullptr;
  for (auto& x : f) { const State& s = of(x.key); if (s.streak < 3 || t - s.spoke < 45) continue; if (!best) best = &x; if (x.key == on) cur = &x; }
  if (!best) return {};
  const Finding& x = cur && best->priority - cur->priority < 20 ? *cur : *best; State& s = of(x.key);
  s.spoke = t; s.praised = x.area == "rate" || x.area == "split"; on = x.key; lastT = t; lastN = n;
  return Cue{x.cues[s.times++ % x.cues.size()], false};
}

// ---------------------------------------------------------------- explanations and reviews

static void teach(Lines& out, const Topic& t, bool resting) { out.insert(out.end(), t.why.begin(), t.why.end()); out.push_back("The fix: " + t.fix); if (resting && !t.drill.empty()) out.push_back(t.drill); }
Lines explain(const Finding& f, bool resting) { Lines out{f.detail}; if (auto t = topic(f.key)) teach(out, *t, resting); return out; }
Lines positives(const std::vector<Rec>& s) {
  Lines out; if (s.size() < 10) return out; const auto r = all(s, &Rec::rate); const double q = median(all(s, &Rec::ratio));
  if (sd(r) < 0.6) out.push_back("Your rhythm is very steady.");
  if (q >= std::max(1.0, 2.2 - 0.05 * std::max(median(r) - 18, 0.0))) out.push_back("You're patient on the slide, and the boat is running.");
  return out;
}
Lines pieceReview(const std::vector<Rec>& s) {
  Lines out; if (s.size() < 8) return out; const std::vector<Rec> a(s.begin(), s.begin() + s.size() / 2), b(s.begin() + s.size() / 2, s.end());
  const auto sa = all(a, &Rec::split), sb = all(b, &Rec::split);
  if (count(sa) && count(sb)) {
    const double d = median(sb) - median(sa), da = median(all(a, &Rec::dps)), db = median(all(b, &Rec::dps)), ra = median(all(a, &Rec::rate)), rb = median(all(b, &Rec::rate));
    const long n = rnd(std::fabs(d)); const string secs = to_string(std::max(1L, n)) + (n > 1 ? " seconds" : " second");
    out.push_back(std::fabs(d) < 1 ? "Even pacing: both halves at about " + saySplit(median(all(s, &Rec::split))) + "." : d > 0 ? "You faded by " + secs + " a five hundred in the second half." : "Negative split: the second half was " + secs + " a five hundred quicker. Well paced.");
    if (d > 1 && rb >= ra - 0.5 && da - db >= 0.2) out.push_back("The rate held at " + to_string(rnd(rb)) + ", but each stroke went " + fixed1(da - db) + " metres less far. That's power dropping, not rhythm.");
  }
  const double qa = median(all(a, &Rec::ratio)), qb = median(all(b, &Rec::ratio));
  if (qa - qb > 0.08 * qa && qa - qb > 0.1) out.push_back("As you tired you rushed the slide more: " + fixed1(qa) + " to 1 in the first half, " + fixed1(qb) + " to 1 in the second.");
  return out;
}
Lines report(const std::vector<Rec>& s, const std::vector<Finding>& f) {
  Lines out = positives(s.size() > 20 ? std::vector<Rec>(s.end() - 20, s.end()) : s);
  for (auto& x : f) if (x.area != "rate" && x.area != "split") { const Topic& t = *topic(x.key); out.insert(out.end(), {"The main thing to work on is " + t.title + ".", x.detail, t.why[0], "The fix: " + t.fix}); return out; }
  out.push_back(s.size() >= 10 ? "Nothing stands out as a fault right now. Keep doing exactly that." : "Give me ten strokes and I'll tell you.");
  return out;
}
Lines answer(const string& key, const std::vector<Rec>& s, const std::vector<Finding>& f, bool resting) {
  const Topic* t = topic(key); if (!t) return {};
  for (auto& x : f) if (x.key == key) return explain(x, resting);
  const std::vector<Rec> r = s.size() > 10 ? std::vector<Rec>(s.end() - 10, s.end()) : s; Lines out;
  if (!r.empty() && (key == "check" || key == "rushing")) out.push_back("Right now your recovery is " + fixed1(median(all(r, &Rec::ratio))) + " times as long as your drive.");
  const double d = median(all(r, &Rec::dps));
  if (!r.empty() && std::isfinite(d) && (key == "split" || key == "distance_per_stroke" || key == "rate")) out.push_back("You're at rate " + to_string(rnd(median(all(r, &Rec::rate)))) + ", moving " + fixed1(d) + " metres a stroke.");
  teach(out, *t, resting); return out;
}
Debrief debrief(const std::vector<Rec>& s) {
  Debrief o; struct T { int n = 0; Finding f; }; std::vector<T> tally;
  for (size_t i = 8; i <= s.size(); i += 4) {
    Context c; c.strokes.assign(s.begin() + (i > 20 ? i - 20 : 0), s.begin() + i);
    for (auto& f : evaluate(c)) { auto it = std::find_if(tally.begin(), tally.end(), [&](T& t) { return t.f.key == f.key; }); if (it == tally.end()) { tally.push_back({0, f}); it = tally.end() - 1; } it->n++; it->f = f; }
  }
  const double windows = std::max(1.0, std::floor(((double)s.size() - 4) / 4));
  std::stable_sort(tally.begin(), tally.end(), [](const T& a, const T& b) { return a.n * a.f.priority > b.n * b.f.priority; });
  for (auto& t : tally) if (t.n / windows > 0.2 && o.work.size() < 2) { const Topic& k = *topic(t.f.key); o.work.push_back({cap(k.title), t.f.detail, k.fix, k.drill, t.n / windows}); }
  if (s.size() >= 20) o.good = positives(s);
  return o;
}

static size_t di = 0;
string motivate(const std::vector<Rec>& s, Kind kind, double rem, double split, double dist) {
  const double now = median(all(s.size() > 8 ? std::vector<Rec>(s.end() - 8, s.end()) : s, &Rec::split)); string fact; const string n = to_string(rnd(rem));
  if (kind == Kind::Distance) fact = n + " metres to go. This is where it counts.";
  else if (kind == Kind::Time) fact = n + " seconds left. Empty the tank!";
  else if (kind == Kind::Strokes) fact = n + " strokes left. Give me everything!";
  else if (split && now - split <= 0.5) fact = "You're on " + saySplit(now) + ", right on target. Hold it.";
  else if (split && now - split <= 4) fact = cap(saySplit(now)) + ", " + to_string(rnd(now - split)) + " off target. Find it in the legs.";
  else if (dist >= 500) fact = commas(rnd(dist)) + " metres done. Every stroke's money in the bank.";
  return (fact.empty() ? "" : fact + " ") + DRIVE[di++ % DRIVE.size()];
}

// ---------------------------------------------------------------- lines to recorded phrases
// In a pattern: # whole number, @ number with commas, ~ decimal, ^ clock time, $ spoken split, & buoy or finish, * anything.

static bool match(const char* p, const char* s, Lines& got) {
  if (!*p) return !*s;
  if (!strchr("#@~^$&*", *p)) return *p == *s && match(p + 1, s + 1, got);
  if (*p == '$') {
    for (const char* m : {"one ", "two ", "three ", "four ", "five "}) {
      const size_t k = strlen(m); if (strncmp(s, m, k)) continue; size_t e = 0; const char* r = s + k;
      if (!strncmp(r, "flat", 4)) e = 4; else if (!strncmp(r, "oh ", 3)) { e = 3; while (islower(r[e])) e++; } else if (isdigit(r[0]) && isdigit(r[1])) e = 2;
      if (!e) return false;
      got.push_back(string(s, k + e)); if (match(p + 1, r + e, got)) return true; got.pop_back(); return false;
    }
    return false;
  }
  if (*p == '&') { for (const char* m : {"buoy", "finish"}) if (!strncmp(s, m, strlen(m))) { got.push_back(m); if (match(p + 1, s + strlen(m), got)) return true; got.pop_back(); } return false; }
  const char* extra = *p == '@' ? "," : *p == '~' ? "." : *p == '^' ? ":." : ""; size_t n = 0;
  while (s[n] && (*p == '*' || isdigit(s[n]) || (*extra && strchr(extra, s[n])))) n++;
  for (; n > 0; n--) { got.push_back(string(s, n)); if (match(p + 1, s + n, got)) return true; got.pop_back(); }
  return false;
}
static string mins(long n) { return to_string(n) + (n == 1 ? " minute" : " minutes"); }
static Lines sayDist(string v, const string& end = ".") {
  v.erase(std::remove(v.begin(), v.end(), ','), v.end()); const long n = rnd(atof(v.c_str()) / 10) * 10, k = n / 1000, r = n % 1000;
  if (!n) return {"0 metres" + end};
  if (!r) return {to_string(k) + " thousand metres" + end};
  if (!k) return {to_string(r) + " metres" + end};
  return {to_string(k) + " thousand", (r < 100 ? "and " : "") + to_string(r) + " metres" + end};
}
static Lines sayMs(long m, long s, const string& end = ".") {
  if (!m) return {to_string(s) + (s == 1 ? " second" : " seconds") + end};
  if (s && m < 20) return {mins(m) + ",", to_string(s) + end};
  return {mins(m) + end};
}
/** Reads "3 minutes 20", "1 minute", "45 seconds" or "45". */
static bool readTime(const string& t, long& m, long& s) {
  Lines g; m = s = 0; const char* c = t.c_str();
  for (const char* p : {"# minutes #", "# minute #", "# minutes # seconds"}) { g.clear(); if (match(p, c, g)) { m = atol(g[0].c_str()); s = atol(g[1].c_str()); return true; } }
  for (const char* p : {"# minutes", "# minute"}) { g.clear(); if (match(p, c, g)) { m = atol(g[0].c_str()); return true; } }
  for (const char* p : {"# seconds", "#"}) { g.clear(); if (match(p, c, g)) { s = atol(g[0].c_str()); return true; } }
  return false;
}
static string clock(const string& t) { return saySplit(atoi(t.c_str()) * 60 + atof(t.c_str() + t.find(':') + 1)); }
static string half(const string& x) { string s = fixed1(rnd(atof(x.c_str()) * 2) / 2.0); return s.size() > 2 && s.substr(s.size() - 2) == ".0" ? s.substr(0, s.size() - 2) : s; }
static Lines join(Lines a, const Lines& b) { a.insert(a.end(), b.begin(), b.end()); return a; }

static Lines sentence(const string& s) {
  Lines g; const char* c = s.c_str(); long m, x; auto is = [&](const char* p) { g.clear(); return match(p, c, g); };
  if (is("#.")) return {s};
  if (is("$, rate #.")) return {g[0] + ",", "rate " + g[1] + "."};
  if (is("$, # off target.")) return {g[0] + ",", g[1] + " off target."};
  if (is("you're on $, right on target.")) return {"you're on " + g[0] + ",", "right on target."};
  if (is("average $, rate #.")) return {"average " + g[0] + ",", "rate " + g[1] + "."};
  if (is("average $.")) return {"average " + g[0] + ","};
  if (is("even pacing: both halves at about $.")) return {"even pacing.", "both halves at about " + g[0] + "."};
  if (is("split ^ against a target of ^.")) return {clock(g[0]) + ".", "need " + clock(g[1]) + "."};
  if (is("@ metres in *.") && readTime(g[1], m, x)) return join(sayDist(g[0], ","), sayMs(m, x));
  if (is("@ metres to the &.")) return join(sayDist(g[0], ","), {"to the " + g[1] + "."});
  if (is("@ metres to go.")) return join(sayDist(g[0], ","), {"to go."});
  if (is("@ metres.") || is("@ metres done.")) return sayDist(g[0]);
  if (is("# seconds left.")) { x = atol(g[0].c_str()); return x < 60 ? Lines{to_string(x) + " seconds", "left."} : join(sayMs(x / 60, x % 60, ","), {"left."}); }
  {                                                     // a workout: "4 times 500 metre at 28.", "3 minute piece."
    string b = s.substr(0, s.size() - 1), rate, reps; Lines out; g.clear();
    if (s.back() == '.' && match("* at #", b.c_str(), g)) { b = g[0]; rate = g[1]; } g.clear();
    if (match("# times *", b.c_str(), g)) { reps = g[0]; b = g[1]; }
    if (b.size() > 6 && b.substr(b.size() - 6) == " piece") b.resize(b.size() - 6);
    if (!reps.empty()) out.push_back(reps + " times,");
    const Lines tail = rate.empty() ? Lines{} : Lines{"at " + rate + "."}; g.clear();
    if (s.back() == '.') {
      if (match("@ metre", b.c_str(), g)) return join(join(out, sayDist(g[0], ",")), tail);
      g.clear(); if (match("@ stroke", b.c_str(), g)) { out.push_back(g[0] + " strokes,"); return join(out, tail); }
      if (readTime(b, m, x)) return join(join(out, sayMs(m, x, reps.empty() && rate.empty() ? "." : ",")), tail);
    }
  }
  if (is("rate ~ against a target of #.")) return {"rate " + to_string(rnd(atof(g[0].c_str()))) + ".", "the target is " + g[1] + "."};
  if (is("split slipped ~ seconds over 20 strokes.")) return {"your split slipped by about " + to_string(rnd(atof(g[0].c_str()))) + " seconds."};
  if (is("your recovery is ~ times your drive at rate #.")) return {"your recovery is " + g[0] + " times your drive."};
  if (is("you're at rate #, moving ~ metres a stroke.")) return {"you're at rate " + g[0] + ",", "moving about " + half(g[1]) + " metres a stroke."};
  if (is("the rate held at #, but each stroke went ~ metres less far.")) return {"the rate held at " + g[0] + ",", "but each stroke went " + g[1] + " metres less far."};
  if (is("as you tired you rushed the slide more: *")) return {"as you tired you rushed the slide more."};
  return {s};
}
Lines phrases(const string& text) {
  Lines out; string cur;
  auto flush = [&] { while (!cur.empty() && cur.back() == ' ') cur.pop_back(); while (!cur.empty() && cur[0] == ' ') cur.erase(0, 1); if (!cur.empty()) out = join(out, sentence(cur)); cur.clear(); };
  for (size_t i = 0; i < text.size(); i++) { cur += tolower(text[i]); if (strchr(".!?", text[i]) && i + 1 < text.size() && text[i + 1] == ' ') flush(); }
  flush(); return out;
}
}  // namespace aetos
