// Presses the keys on a pretend Hoopoe, checks what it does and saves, and draws its screens: desk <folder for pictures>
#include <cstdio>
#include <fstream>
#include <map>
#include "clock.hpp"
#include "nmea.hpp"
#include "session.hpp"
#include "unit.hpp"
using namespace hoopoe; using std::string; using aetos::kNaN;
static int bad = 0; static string pics;
#define CHECK(x) do { if (!(x)) { bad++; printf("  line %d: %s\n", __LINE__, #x); } } while (0)
struct Desk : Platform {
  std::map<string, string> files; bool works = true, off = false, looking = false, wifiOn = false; double space = 0.9; int contrast = -1; HeartDevice chosen; int n = 0;
  bool save(const string& a, const string& b) override { if (works) files[a] = b; return works; }
  bool append(const string& a, const string& b) override { if (works) files[a] += b; return works; }
  string load(const string& a) override { return files.count(a) ? files[a] : ""; } void remove(const string& a) override { files.erase(a); }
  std::vector<string> rows() override { std::vector<string> v; for (auto i = files.rbegin(); i != files.rend(); ++i) if (i->first[0] == 'r' && i->first.find(".txt") != string::npos) v.push_back(i->first.substr(1, i->first.size() - 5)); return v; }
  double room() override { return space; } string stamp() override { char b[20]; snprintf(b, sizeof b, "20261228-07%02d02", 15 + n++); return b; }
  void screen(int c, bool) override { contrast = c; } void heartSearch(bool on) override { looking = on; } void heartUse(const HeartDevice& d) override { chosen = d; } void wifi(bool on) override { wifiOn = on; } void powerOff() override { off = true; }
};
static void shot(const Unit& u, const string& name) { static Canvas c; u.draw(c); std::ofstream f(pics + "/" + name + ".pbm", std::ios::binary); c.invert(); f << "P4\n128 64\n"; f.write((char*)c.px, sizeof c.px); }
static string rmc(const string& body) { return NmeaParser::command(body); }

int main(int, char** argv) {
  pics = argv[1];
  { // GPS sentences: a good pair, a damaged one, no fix, and noise
    NmeaParser p; std::optional<Reading> g; auto feed = [&](const string& s, double t) { std::optional<Reading> r; for (char c : s) if (auto x = p.feed(c, t)) r = x; return r; };
    CHECK(!feed("junk\r\n\xff$GN", 1)); CHECK(!feed(rmc("GNGGA,071502.000,5128.1580,N,00013.0080,W,1,12,0.9,5.0,M,47.0,M,,"), 9)); g = feed(rmc("GNRMC,071502.000,A,5128.1580,N,00013.0080,W,8.009,90.5,281226,,,A"), 9);
    CHECK(g && g->valid && g->timeKnown && g->year == 2026 && g->month == 12 && g->day == 28 && g->hour == 7 && std::fabs(g->fix.lat - 51.4693) < 1e-7 && std::fabs(g->fix.lon + 0.2168) < 1e-7 && std::fabs(g->fix.speed - 4.12) < 0.001 && g->fix.heading == 90.5 && std::fabs(g->fix.acc - 3.6) < 1e-9);
    string b = rmc("GNRMC,071502.000,A,5128.1580,N,00013.0080,W,8.009,90.5,281226,,,A"); b[25] ^= 1; CHECK(!feed(b, 9)); g = feed(rmc("GNRMC,,V,,,,,,,,,,N"), 9); CHECK(g && !g->valid && !g->timeKnown); g = feed(rmc("GNRMC,071502.000,A,5128.1580,N,00013.0080,W,8.009,,281226,,,A"), 20); CHECK(g && g->fix.acc == 99);
    CHECK(NmeaParser::setup().find("$PCAS03,1,0,0,0,1,0,0,0,0,0,,,0,0*02\r\n") == 0); CHECK(NmeaParser::command("PCAS00") == "$PCAS00*01\r\n"); CHECK(NmeaParser::command("PCAS01,0") == "$PCAS01,0*1C\r\n"); }
  { // packed strokes come back the same, with the header the phone app reads
    const Rec r{3, 9, 12.34, 24.51, 121.07, 3456.7, 9.876, 0.812, 1.634, 1.634 / 0.812, 3.211, -5.432}; const string b = pack(r, 151); CHECK(b.size() == kPacked); const string l = unpack((const uint8_t*)b.data(), 3); CHECK(l == "3,12.34,24.51,121.07,3456.7,9.88,0.812,1.634,2.012,3.211,-5.432,151\n"); if (bad) printf("%s", l.c_str());
    Rec q = r; q.split = q.dps = kNaN; CHECK(unpack((const uint8_t*)pack(q, 0).data(), 1).find("1,12.34,24.51,,3456.7,,") == 0); const uint8_t blank[24] = {}; CHECK(unpack(blank, 1).empty()); }
  { // the sensor runs 6% fast and is read late now and then: times stay in order and close to the truth
    SampleClock c(100); double made = 0, worst = 0, before = -1, t = 1; for (int k = 0; k < 4000; k++) { t += k % 50 == 7 ? 0.25 : 0.05; const int have = (int)((t - 1) * 106 - made); c.read(have, t); for (int i = 0; i < have; i++) { const double real = 1 + (made + i + 1) / 106, x = c.each(i); if (k > 400) worst = std::max(worst, std::fabs(x - real)); if (k > 1 && x <= before) bad++; before = x; } made += have; } CHECK(worst < 0.03); printf("Sample times: worst error %.0f ms\n", worst * 1000); }
  { // the same outing through Aëtos's session and Hoopoe's gives the same strokes, distance and pieces
    aetos::Simulator a(60, 5); std::vector<Rec> one, two; aetos::Session s(0, {}, nullptr, [&](const Rec& r) { one.push_back(r); }); Outing o(0, 3, nullptr, [&](const Rec& r) { two.push_back(r); }); Workout w{Kind::Distance, 500, 3, 60}; for (int i = 0; i < 9000; i++) { const double t = (i + 1) * 0.1; if (i == 600) { s.start(w); o.start(w); }
      if (i == 7000) { s.pause(); o.pause(); } if (i == 7300) { s.resume(); o.resume(); }
      a.run(0.1, o.pieces.phase == Pieces::Phase::Rest ? aetos::Simulator::Plan{0, 2, 0} : aetos::Simulator::Plan{26, 1.8, 4.2}, [](const aetos::Simulator&) { return kNaN; }, [&](double x, Vec3 v, double) { s.imu(x, v); o.imu(x, v); }, [&](const Fix& f) { s.fix(f); o.fix(f); }); s.tick(t); o.tick(t); }
    CHECK(one.size() == two.size() && one.size() > 250); bool same = true; for (size_t i = 0; i < std::min(one.size(), two.size()); i++) same &= one[i].t == two[i].t && one[i].rate == two[i].rate && one[i].dist == two[i].dist && one[i].el == two[i].el; CHECK(same); CHECK(s.distance() == o.distance() && s.elapsed() == o.elapsed());
    CHECK(o.pieces.results.size() == 3 && s.pieces.results.size() == 3); for (size_t i = 0; i < o.pieces.results.size(); i++) { auto &x = s.pieces.results[i], &y = o.pieces.results[i]; CHECK(x.time == y.time && x.dist == y.dist); if (std::fabs(x.rate - y.rate) > 0.5) { bad++; printf("  piece %zu rate %.2f and %.2f\n", i, x.rate, y.rate); } }
    printf("Same as Aetos over %zu strokes, %.0f m and %zu pieces\n", two.size(), o.distance(), o.pieces.results.size()); }

  Desk d; d.files["settings.txt"] = "window=99\ncontrast=7\nrubbish\n"; Unit u(d); shot(u, "01-start"); u.status.battery = 4.2; CHECK(u.set.window == 8 && u.set.contrast == 7 && d.contrast == 7); u.set.window = 3; double t = 1;
  auto wait = [&](double s) { for (int i = 0; i < s * 10; i++) u.tick(t += 0.1); }; auto pick = [&](int n) { for (int i = 0; i < n; i++) u.press(Key::Lap); u.press(Key::Start); }; using P = Unit::Page;
  wait(1); shot(u, "02-home"); pick(1); u.press(Key::Lap); u.press(Key::Lap); u.press(Key::Lap); u.press(Key::Lap); shot(u, "03-workout"); u.press(Key::Mode); CHECK(u.page == P::Home);
  pick(4); shot(u, "04-settings"); pick(3); CHECK(u.set.contrast == 8 && d.contrast == 8 && d.files["settings.txt"].find("contrast=8") != string::npos); u.press(Key::Mode);

  auto beat = [&](int v, std::vector<HeartDevice> f = {}) { HeartNow h; h.linked = v > 0; h.bpm = v; h.at = v ? t : -1e9; h.found = f; u.heart(h); }; const HeartDevice A{"0-a0b1c2d3e4f5", "Polar H10 12345"}, B{"1-40b1c2d3e4f5", ""}, B2{"1-40b1c2d3e4f5", "Forerunner"};
  pick(4); pick(1); CHECK(u.page == P::Heart && d.looking); beat(0, {A, B}); u.press(Key::Lap); beat(0, {B2, A}); shot(u, "05-heart"); u.press(Key::Start); CHECK(!d.looking && d.chosen.id == B.id && u.set.heart.name == "Forerunner"); u.press(Key::Mode);

  // Practice row: every view, a lap, pausing, finishing. Nothing is saved.
  pick(2); CHECK(u.outing()); for (int i = 0; i < 1300; i++) { wait(0.1); beat(148); } shot(u, "06-row"); CHECK(u.outing()->strokes > 35); for (const char* n : {"07-split", "08-rate", "09-averages"}) { u.press(Key::Mode); shot(u, n); } u.press(Key::Mode); CHECK(u.set.view == 0);
  u.press(Key::Lap); CHECK(u.outing()->laps.size() == 1); shot(u, "10-lap"); u.press(Key::Start, true); CHECK(u.outing()); u.press(Key::Start); { const int n = u.outing()->strokes; const double e = u.outing()->elapsed(); wait(20); CHECK(u.outing()->strokes == n && u.outing()->elapsed() == e); } shot(u, "11-paused"); u.press(Key::Start); wait(5); u.press(Key::Start); u.press(Key::Start, true); CHECK(!u.outing() && u.page == P::Review); shot(u, "12-review-practice"); u.press(Key::Lap); shot(u, "13-review-heart"); u.press(Key::Start); CHECK(u.page == P::Home && d.rows().empty());

  // A real row with a workout, from the sensors, saved and read back
  aetos::Simulator boat(100, 9); double b0 = 0; auto row = [&](double secs, double rate, double speed) { for (int i = 0; i < secs * 10; i++) { t += 0.1; if (!b0) b0 = t - boat.t; const bool rest = u.outing() && u.outing()->pieces.phase == Pieces::Phase::Rest; boat.run(0.1, {rest ? 0 : rate, 1.8, rest ? 0 : speed}, [](const aetos::Simulator&) { return kNaN; }, [&](double x, Vec3 a, double) { u.imu(x + b0, a); }, [&](Fix f) { f.t += b0; f.acc = 4; u.fix(f); }); u.tick(t); if (i % 10 == 0) beat(160); } };
  u.press(Key::Start); shot(u, "14-row-waiting"); row(1, 24, 4); u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Start); d.files.erase(strokesFile(d.rows()[0])); d.files.erase(summaryFile(d.rows()[0]));
  pick(1); pick(4); CHECK(u.outing()->pieces.phase == Pieces::Phase::Pending); shot(u, "15-ready"); row(50, 28, 4.4); CHECK(u.outing()->pieces.active()); shot(u, "16-piece"); u.press(Key::Mode); shot(u, "17-piece-split"); u.press(Key::Mode); u.press(Key::Mode); u.press(Key::Mode); while (u.outing()->pieces.phase != Pieces::Phase::Rest) row(1, 28, 4.4); shot(u, "18-piece-done"); row(20, 0, 0); shot(u, "19-rest"); while (u.outing()->pieces.phase == Pieces::Phase::Rest) row(1, 28, 4.4); shot(u, "20-go"); row(60, 28, 4.4); u.press(Key::Mode, true); CHECK(u.outing()->pieces.phase == Pieces::Phase::Idle && u.outing()->pieces.results.size() == 2); shot(u, "21-stopped"); row(3000, 20, 3.8); const int strokes = u.outing()->strokes; const double dist = u.outing()->distance(); shot(u, "22-long"); u.status.battery = 3.0; while (std::fmod(t, 4) > 1.5) row(0.1, 20, 3.8); shot(u, "23-low"); u.status.battery = 4.2; wait(8); while (std::fmod(t, 4) > 1.5) wait(0.1); shot(u, "24-no-gps");
  u.press(Key::Start); u.press(Key::Start, true); CHECK(u.page == P::Review); shot(u, "25-review"); u.press(Key::Lap); u.press(Key::Lap); shot(u, "26-review-pieces"); u.press(Key::Lap); shot(u, "27-review-500s"); u.press(Key::Start); CHECK(d.rows().size() == 1); const string name = d.rows()[0]; CHECK(d.files[strokesFile(name)].size() == strokes * kPacked);
  { const Summary s = Summary::read(d.files[summaryFile(name)]); CHECK(std::fabs(s.dist - dist) < 40 && s.strokes == strokes && s.heart == 160 && s.lines.size() > 20 && s.write() == d.files[summaryFile(name)]); printf("One saved row: %d strokes, %.0f m, %zu bytes. %s\n", strokes, dist, d.files[strokesFile(name)].size() + d.files[summaryFile(name)].size(), s.lines[0].c_str()); std::ofstream f(pics + "/strokes.csv"); f << kCsvHead; const string& x = d.files[strokesFile(name)]; for (int i = 0; i < strokes; i++) f << unpack((const uint8_t*)x.data() + i * kPacked, i + 1); }
  pick(3); shot(u, "28-past"); pick(1); CHECK(u.page == P::Review); shot(u, "29-past-row"); u.press(Key::Lap, true); CHECK(u.page == P::Delete); shot(u, "30-delete"); u.press(Key::Mode); CHECK(u.page == P::Review && d.rows().size() == 1); u.press(Key::Lap, true); u.press(Key::Start); CHECK(d.rows().empty() && d.files.size() == 1); u.press(Key::Mode);

  // Wi-Fi, a full store, failed saving, the forgotten unit, flat batteries and turning off
  pick(4); pick(0); CHECK(u.page == P::Wifi && d.wifiOn); u.status.wifi = {true, "Hoopoe-3F2A", "48213907", "192.168.4.1", 0, ""}; shot(u, "31-wifi"); u.press(Key::Mode); CHECK(!d.wifiOn && u.page == P::Home);
  d.space = 0.01; u.press(Key::Start); wait(1); shot(u, "32-full"); u.press(Key::Start); u.press(Key::Start, true); u.press(Key::Start); d.space = 0.9;
  d.works = false; u.press(Key::Start); row(100, 24, 4); CHECK(u.outing()->strokes > 25); u.press(Key::Start); u.press(Key::Start, true); shot(u, "33-not-saved"); u.press(Key::Start); d.works = true;
  u.press(Key::Start); row(60, 24, 4); u.press(Key::Start); wait(1790); CHECK(u.outing()); wait(30); CHECK(d.off && !u.outing() && u.page == P::Off); shot(u, "34-off");
  { Desk e; Unit v(e); double x = 1; for (int i = 0; i < 5990; i++) v.tick(x += 0.1); CHECK(!e.off); for (int i = 0; i < 30; i++) v.tick(x += 0.1); CHECK(e.off); }
  { Desk e; Unit v(e); double x = 1; v.tick(x += 0.1); v.press(Key::Start); v.tick(x += 0.1); v.status.battery = 2.6; v.tick(x += 0.1); CHECK(e.off && e.files.size() == 1); }
  { Desk e; Unit v(e); v.tick(1); v.press(Key::Start, true); CHECK(e.off); }
  { // any keys in any order never break it
    Desk e; Unit v(e); static Canvas c; uint32_t r = 7; double x = 1; for (int i = 0; i < 60000; i++) { r = r * 1664525 + 1013904223; v.tick(x += 0.1); if (v.page == P::Heart && r % 5 == 0) { HeartNow h; h.found = {A}; v.heart(h); } if (r >> 28 < 6) v.press((Key)((r >> 20) % 3), (r >> 10) % 6 == 0 && !(v.page == P::Home)); if (i % 7 == 0) v.draw(c); } CHECK(!e.off); printf("60,000 random steps: %zu rows saved\n", e.rows().size()); }
  printf(bad ? "%d FAILED\n" : "All good\n", bad); return bad ? 1 : 0;
}
