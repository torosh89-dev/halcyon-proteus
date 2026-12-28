// Presses the buttons on a pretend unit, checks what it does and saves, and draws its screens: desk <repo> <folder for pictures>
#include <cstdio>
#include <fstream>
#include <map>
#include <sstream>
#include "../core/unit.hpp"
#include "../core/ubx.hpp"
#include "../core/voice.hpp"
using namespace aetos; using std::string;
static int bad = 0; static string pics;
#define CHECK(x) do { if (!(x)) { bad++; printf("  line %d: %s\n", __LINE__, #x); } } while (0)

struct Desk : Platform {
  std::map<string, string> files; std::vector<string> said; VoiceIndex voice; std::map<string, int> missing; bool cardOk = true, off = false; int hushes = 0;
  void speak(const Lines& p, const string& t, bool) override { if (!t.empty()) said.push_back(t); for (auto& x : p) if (!voice.find(x)) missing[x]++; }
  void hush() override { hushes++; } void volume(int) override {}
  bool save(const string& n, const string& t) override { if (cardOk) files[n] = t; return cardOk; }
  bool append(const string& n, const string& t) override { if (cardOk) files[n] += t; return cardOk; }
  string load(const string& n) override { return files.count(n) ? files[n] : ""; } string stamp() override { return "20261228-0715"; } void powerOff() override { off = true; }
  bool heard(const string& x) const { for (auto& s : said) if (s.find(x) != string::npos) return true; return false; }
};
static void shot(const Unit& u, const string& name) { static Canvas c; u.draw(c); std::ofstream f(pics + "/" + name + ".pbm", std::ios::binary); c.invert(); f << "P4\n400 240\n"; f.write((char*)c.px, sizeof c.px); }
static string slurp(const string& p) { std::ifstream f(p, std::ios::binary); std::stringstream s; s << f.rdbuf(); return s.str(); }

int main(int, char** argv) {
  const string repo = argv[1]; pics = argv[2]; Desk d;
  { const string j = slurp(repo + "/voice/hal.json"); for (size_t i = 0; i < j.size(); i += 777) d.voice.feed(j.data() + i, std::min<size_t>(777, j.size() - i)); CHECK(d.voice.done()); CHECK(d.voice.size() > 3400); auto c = d.voice.find("rate up."); CHECK(c && c->at == 0 && c->len == 4440); CHECK(!d.voice.find("never said")); }
  { // every line the phone app says in the recorded outings can be spoken from the card
    std::ifstream g(argv[3]); string l; int n = 0; while (std::getline(g, l)) if (l[0] == 'K') { std::istringstream i(l.substr(2)); string p; while (std::getline(i, p, '|')) { n++; if (!d.voice.find(p)) d.missing[p]++; } } CHECK(n > 200); }
  { // recordings decode to sensible speech, and the trimmed sound isn't empty
    std::ifstream b(repo + "/voice/hal.bin", std::ios::binary); std::vector<int16_t> pcm; for (const char* p : {"turn.", "three.", "rate 24.", "better.", "50 metres,", "the fix: keep your body angle fixed until the legs are nearly flat, then swing back."}) { auto c = d.voice.find(p); CHECK(c); if (!c) continue; std::vector<uint8_t> m(c->len); b.seekg(c->at); b.read((char*)m.data(), m.size()); CHECK(decodeClip(m.data(), m.size(), pcm)); const Trim t = trimSilence(pcm.data(), pcm.size(), 24000); CHECK(t.to > t.from + 2400); CHECK(t.to - t.from < 24000 * 9); std::ofstream o(pics + "/clip-" + std::to_string(c->at) + ".raw", std::ios::binary); o.write((char*)pcm.data(), pcm.size() * 2); printf("  %.2f s: %s (clip at %u, %u bytes)\n", (t.to - t.from) / 24000.0, p, c->at, c->len); } }
  { // a GPS message with junk before it, then a damaged one
    std::vector<uint8_t> m(92, 0); auto put = [&](int at, int32_t v) { memcpy(&m[at], &v, 4); }; const uint16_t y = 2026; memcpy(&m[4], &y, 2); m[6] = 12; m[7] = 28; m[8] = 7; m[9] = 15; m[11] = 3; m[20] = 3; m[21] = 1; put(24, -2168000); put(28, 514693000); put(40, 1800); put(60, 4120); put(64, 9000000); put(72, 300000);
    auto f = UbxParser::frame(1, 7, m); UbxParser p; std::optional<GpsReading> g; for (uint8_t x : {0x24, 0xB5, 0x47}) CHECK(!p.feed(x, 0)); for (auto x : f) if (auto r = p.feed(x, 9)) g = r;
    CHECK(g && g->valid && g->timeKnown && g->year == 2026 && std::fabs(g->fix.lat - 51.4693) < 1e-9 && std::fabs(g->fix.lon + 0.2168) < 1e-9 && g->fix.speed == 4.12 && std::fabs(g->fix.heading - 90) < 1e-9 && g->fix.acc == 1.8); f[40] ^= 1; for (auto x : f) CHECK(!p.feed(x, 9)); }
  d.files["settings.txt"] = "volume=9\ntarget_rate=24\nturn_at=5\nrubbish\n"; Unit u(d); u.status.battery = 0.8; CHECK(u.set.volume == 5 && u.set.rate == 24);
  double t = 1; auto wait = [&](double s) { for (int i = 0; i < s * 10; i++) u.tick(t += 0.1); };
  auto pick = [&](int n) { for (int i = 0; i < n; i++) u.press(Key::Lap); u.press(Key::Start); };
  wait(1); shot(u, "home"); pick(5); shot(u, "settings"); u.press(Key::Start); CHECK(u.set.volume == 0 && d.files["settings.txt"].find("volume=0") == 0); u.press(Key::Talk); CHECK(u.page == Unit::Page::Home);

  // Practice row
  pick(3); CHECK(u.rowing()); wait(70); shot(u, "row"); CHECK(u.session()->strokes.size() > 18); u.press(Key::Talk); CHECK(d.heard("metres in 1 minute")); shot(u, "row-says"); u.press(Key::Talk, true); shot(u, "ask"); u.press(Key::Start); CHECK(u.page == Unit::Page::Row); wait(120);
  u.press(Key::Lap); CHECK(d.heard("Lap 1.")); u.press(Key::Start, true); CHECK(u.rowing()); u.press(Key::Start); CHECK(u.session()->paused()); const auto n = u.session()->strokes.size(); wait(20); CHECK(u.session()->strokes.size() == n); shot(u, "paused");
  u.press(Key::Start); wait(20); CHECK(u.session()->strokes.size() > n); u.press(Key::Start); u.press(Key::Start, true); CHECK(!u.rowing() && u.page == Unit::Page::Review); shot(u, "review"); u.press(Key::Lap); shot(u, "review-work"); u.press(Key::Start); for (auto& f : d.files) CHECK(f.first.find("rows/") != 0);

  // Practice sprint, watching for the count-in and the turn
  d.said.clear(); pick(4); bool got[4] = {}; for (int i = 0; i < 2400 && !(u.session()->nav && u.session()->nav->done); i++) { wait(0.1); auto& v = *u.session()->nav; if (i == 150) shot(u, "sprint"); const int k = v.flash == Navigator::Flash::Turn ? 0 : v.flash == Navigator::Flash::Count ? v.flashN : -1; if (k >= 0 && !got[k]) { got[k] = true; shot(u, k ? "sprint-" + std::to_string(k) : string("sprint-turn")); if (!k) { wait(0.3); shot(u, "sprint-turn2"); } } }
  CHECK(got[0] && got[1] && got[2] && got[3]); CHECK(d.heard("Turn. Turn. Turn.")); CHECK(d.heard("Now for the finish")); CHECK(d.heard("Finished.")); wait(1); shot(u, "sprint-done"); u.press(Key::Lap); CHECK(d.heard("Course ready")); wait(1); u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Lap); shot(u, "review-race"); u.press(Key::Start);

  // A real row, with sensors fed in as the drivers would: a tilted mount, 104 Hz motion and 5 Hz GPS
  Simulator b(104, 5); double nextF = 0; const double off = t; const double ca = std::cos(0.6), sa = std::sin(0.6); double lastYaw = NAN;
  auto row = [&](double secs, double rate, double heading) { for (double e = b.t + secs; b.t < e;) { b.run(0.1, {rate, 1.6, 4.1}, [&](const Simulator&) { return heading; }, [&](double x, Vec3 a, double y) { const double dy = std::isnan(lastYaw) ? 0 : wrap(y - lastYaw) * 104; lastYaw = y; const double up = 9.81 + a.z, w = -dy; u.imu(off + x, {a.x, a.y * ca - up * sa, a.y * sa + up * ca}, {0.4, -w * sa - 0.3, w * ca + 0.2}); }, [](const Fix&) {}); if (b.t >= nextF) { nextF += 0.2; Fix f; f.t = off + b.t; f.lat = b.lat; f.lon = b.lon; f.speed = b.v; f.acc = 3; f.heading = std::fmod(b.head / kRad + 720, 360); f.lag = 0.1; u.fix(f); } u.tick(t = off + b.t); } };
  row(12, 0, 1.0); pick(2); CHECK(u.page == Unit::Page::Course); u.press(Key::Lap); u.press(Key::Lap); u.press(Key::Start); CHECK(u.course.finish.has_value()); u.press(Key::Talk);
  d.said.clear(); pick(0); CHECK(u.rowing()); row(60, 24, 1.0); CHECK(u.session()->strokes.size() >= 20); CHECK(std::fabs(u.session()->liveRate() - 24) < 1.5); CHECK(std::fabs(u.session()->speed() - 4.1) < 0.2);
  u.press(Key::Lap, true); CHECK(u.course.buoys.size() == 1 && d.heard("Buoy marked.")); u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Start);
  const string csv = d.files["rows/20261228-0715/strokes.csv"], sm = d.files["rows/20261228-0715/summary.txt"]; CHECK(std::count(csv.begin(), csv.end(), '\n') >= 21); CHECK(sm.find("distance_m=") == 0); CHECK(sm.find("strokes=2") != string::npos); std::ofstream(pics + "/strokes.csv") << csv;
  // The marked buoy is about 220 m back... turn round, race to it and home again.
  { const Course again = readCourse(writeCourse(u.course)); CHECK(again.buoys.size() == 1 && again.finish && haversine(again.buoys[0].lat, again.buoys[0].lon, u.course.buoys[0].lat, u.course.buoys[0].lon) < 0.05); }
  row(20, 24, 1.0); d.said.clear(); pick(2); u.press(Key::Start); CHECK(u.rowing() && u.session()->nav); row(6, 30, 1.0 + M_PI);
  double worst = 0; for (int i = 0; i < 900 && !u.session()->nav->done; i++) { auto& v = *u.session()->nav; double h = b.head; if (v.target() && v.placed()) { Mark me; me.lat = b.lat; me.lon = b.lon; Pt p = v.at(me), q = v.at(*v.target()); h = std::atan2(q.x - p.x, q.y - p.y); } row(0.1, 30, h); if (v.view && std::isfinite(v.view->heading)) worst = std::max(worst, std::fabs(wrap(v.view->heading - b.head / kRad))); }
  CHECK(u.session()->nav->done); CHECK(d.heard("Three.")); CHECK(d.heard("Turn. Turn. Turn.")); CHECK(worst < 25); printf("Heading was never more than %.0f degrees out, from gyro and GPS through a tilted mount\n", worst);
  u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Start);

  // A workout, the card failing, and turning off
  d.said.clear(); u.press(Key::Lap); u.press(Key::Start); u.press(Key::Start); CHECK(d.heard("500 metre piece")); d.cardOk = false; row(30, 26, 1.0); CHECK(d.heard("Go!")); shot(u, "piece"); row(150, 26, 1.0); CHECK(d.heard("Last hundred")); CHECK(d.heard("Piece done.")); shot(u, "not-saved"); d.cardOk = true; u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Lap); shot(u, "review-piece"); u.press(Key::Talk);
  u.press(Key::Start, true); CHECK(d.off && u.page == Unit::Page::Off);
  // The recordings stop at 20 seconds a five hundred; past that the unit only shows the line.
  for (auto& m : d.missing) if (m.first.find(" seconds a five hundred") == string::npos) { bad++; printf("  no recording for \"%s\"\n", m.first.c_str()); }
  printf("%s: the unit on a desk\n", bad ? "FAIL" : "PASS"); return bad ? 1 : 0;
}
