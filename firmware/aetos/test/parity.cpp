// Replays the outings from record.mjs and fails on the first thing this unit would do differently from the phone app.
#include <cstdio>
#include <fstream>
#include <iostream>
#include <memory>
#include <sstream>
#include "../core/session.hpp"
using namespace aetos; using std::string;

static int bad = 0, line = 0, checks = 0; static string outing;
static void fail(const string& what, const string& want, const string& got) { if (bad++ < 12) printf("  %s, line %d: %s\n    app:   %s\n    aetos: %s\n", outing.c_str(), line, what.c_str(), want.c_str(), got.c_str()); }
static void near(const string& what, double want, double got, double tol = 1e-6) { checks++; if (std::isnan(want) != std::isnan(got) || std::fabs(want - got) > tol * std::max(1.0, std::fabs(want))) fail(what, std::to_string(want), std::to_string(got)); }
static void same(const string& what, const string& want, const string& got) { checks++; if (want != got) fail(what, want, got); }
static double num(std::istream& s) { string x; s >> x; return x == "nan" || x.empty() ? NAN : std::strtod(x.c_str(), nullptr); }

int main(int, char** argv) {
  std::ifstream in(argv[1]); string l; std::unique_ptr<Session> s; Config c; std::deque<string> talk; std::deque<Rec> rec; std::deque<string> deb; string q; size_t runs = 0; int nl = 0, ns = 0, no = 0;
  static const char* K[] = {"call", "answer", "explain", "cue", "praise"};
  while (std::getline(in, l)) {
    line++; std::istringstream i(l.size() > 2 ? l.substr(2) : "");
    switch (l[0]) {
      case 'N': { i >> outing; c = {}; c.window = num(i); c.chat = (Chat)(int)num(i); c.callEvery = num(i); c.autoExplain = num(i); c.rate = num(i); c.split = num(i); c.turnAt = num(i); c.cox = num(i); no++; break; }
      case 'B': { Mark m; m.lat = num(i); m.lon = num(i); m.side = (Side)(int)num(i); c.course.buoys.push_back(m); break; }
      case 'E': { Mark m; m.lat = num(i); m.lon = num(i); c.course.finish = m; break; }
      case 'G': talk.clear(); rec.clear(); runs = 0; s = std::make_unique<Session>(0, c, [&](const string& t, Say k) { talk.push_back(string(K[(int)k]) + " " + t); }, [&](const Rec& r) { rec.push_back(r); }); break;
      case 'W': { Workout w; w.kind = (Kind)(int)num(i); w.amount = num(i); w.reps = num(i); w.rest = num(i); w.rate = num(i); w.split = num(i); w.standing = num(i); s->start(w); break; }
      case 'I': { double t = num(i); Vec3 a; a.x = num(i); a.y = num(i); a.z = num(i); s->imu(t, a); break; }
      case 'Y': { double t = num(i); s->yaw(t, num(i)); break; }
      case 'F': { Fix f; f.t = num(i); f.lat = num(i); f.lon = num(i); f.speed = num(i); f.acc = num(i); f.heading = num(i); f.lag = num(i); s->fix(f); break; }
      case 'T': s->tick(num(i)); break;
      case 'A': s->ask((Ask)(int)num(i)); break;
      case 'P': { string p; i >> p; p == "lap" ? (void)s->lap() : p == "pause" ? s->pause() : s->resume(); break; }
      case 'L': nl++; same("what Hal says", l.substr(2), talk.empty() ? "(nothing)" : talk.front()); if (!talk.empty()) talk.pop_front(); break;
      case 'S': {
        ns++; if (rec.empty()) { fail("a stroke", l, "(missed)"); break; } const Rec r = rec.front(); rec.pop_front();
        near("stroke number", num(i), r.n); const double v[] = {r.t, r.el, r.rate, r.split, r.dist, r.dps, r.drive, r.rec, r.ratio, r.peak, r.check}; static const char* N[] = {"catch time", "elapsed", "rate", "split", "distance", "metres a stroke", "drive", "recovery", "ratio", "peak", "check"};
        for (int k = 0; k < 11; k++) near(N[k], num(i), v[k]);
        break;
      }
      case 'V': {
        const auto& v = s->nav->view; near("buoy distance", num(i), v ? v->dist : NAN, 1e-5); near("arrow", num(i), v ? v->arrow : NAN, 1e-5); near("buoy number", num(i), s->nav->i); near("finished", num(i), s->nav->done);
        string f; i >> f; const auto x = s->nav->flash; same("flash", f, x == Navigator::Flash::None ? "-" : x == Navigator::Flash::Turn ? "TURN" : std::to_string(s->nav->flashN)); break;
      }
      case 'X': { near("total distance", num(i), s->distance()); near("total time", num(i), s->elapsed()); if (!talk.empty()) fail("extra line", "(nothing)", talk.front()); if (!rec.empty()) fail("extra stroke", "(nothing)", std::to_string(rec.front().n)); const auto d = debrief(s->strokes); deb.clear(); for (auto& g : d.good) deb.push_back(g); for (auto& w : d.work) deb.push_back(w.title + "|" + w.evidence + "|" + w.fix + "|" + w.drill); break; }
      case 'R': { const auto r = s->nav->runs.at(runs++); near("race time", num(i), r.time); near("race rate", num(i), r.rate); for (double x : r.legs) near("leg", num(i), x); break; }
      case 'D': same("debrief", l.substr(2), deb.empty() ? "(nothing)" : deb.front()); if (!deb.empty()) deb.pop_front(); break;
      case 'Z': if (!deb.empty()) fail("extra debrief", "(nothing)", deb.front()); break;
      case 'Q': q = l.substr(2); outing = "phrases"; break;
      case 'K': { string p; for (auto& x : phrases(q)) p += (p.empty() ? "" : "|") + x; same("phrases for \"" + q + "\"", l.substr(2), p); break; }
    }
  }
  printf("%s: %d outings, %d strokes, %d lines, %d checks, %d differences\n", bad ? "FAIL" : "PASS", no, ns, nl, checks, bad); return bad ? 1 : 0;
}
