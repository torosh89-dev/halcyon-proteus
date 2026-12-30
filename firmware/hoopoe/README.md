# Halcyon model: Hoopoe

The software for the low-cost member of the family: an ESP32-C3, a 128 × 64 screen, three AA cells and three keys. It shows split, stroke rate, distance and time, like an ordinary speedcoach, with Aëtos's menus and lettering.

**Never yet run on a real board.** The sums give the same strokes, distance and piece times as Aëtos on a simulated outing, the keys and screens are tested on a computer, and a bench version rows and saves a 500 m piece in Espressif's chip simulator. The drivers for the screen, GPS, motion sensor, keys, Bluetooth, Wi-Fi, sleep and battery compile, but nobody has tried them on real parts. Test it on a desk, then on land, then beside a speedcoach you trust.

## What it does

- Split from GPS, stroke rate from the motion sensor, distance, time, distance per stroke, averages
- Workouts by distance, time or strokes, with rests, and laps
- Heart rate from a Bluetooth strap or watch
- Saves every stroke to its own memory: roughly 25 hours at 24 strokes a minute
- Sends rows to a phone, and takes new software, over its own Wi-Fi

Compared with Aëtos it has no voice, coaching, buoy steering or memory card. It has no gyro, so it can't steer a beach sprint.

## Wiring

All the pins are in `main/board.hpp`. Everything runs on 3.3 V and all grounds join.

| Part | Its pin | ESP32-C3 pin |
|---|---|---|
| Start key, to ground | | 0 |
| Lap key, to ground through 10 kΩ, and Mode key, straight to ground | with 10 kΩ from the pin to 3V3 | 1 |
| GPS power, a BC327 | base through 1 kΩ, with 10 kΩ from the pin to 3V3. Emitter to 3V3, collector to the GPS | 2 |
| Battery level, through two 100 kΩ | middle | 3 |
| EA DOGL128-6 screen | clock, A0, data, CS, reset | 4, 5, 6, 7, 10 |
| LIS3DH motion sensor | SDA, SCL | 8, 9 |
| ATGM336H GPS | TX, RX | 20, 21 |

The screen's start-up commands come from the open source u8g2 library's setup for the same maker's 128 × 64 screens. Check them against the maker's datasheet, and use Contrast in Settings if the picture is faint or dark.

## Put it on the board

Take the AA cells out before plugging in USB. Load it before the case is closed, because the socket is sealed inside.

1. Install [ESP-IDF 5.4](https://docs.espressif.com/projects/esp-idf/en/v5.4.1/esp32c3/get-started/).
2. In this folder run `idf.py build flash monitor`.

After that, choose Send to a phone in Settings, join Hoopoe's Wi-Fi, open `http://192.168.4.1` and choose the new `build/hoopoe.bin`. If new software doesn't start, it's meant to go back to the old version.

To try a bare board with nothing wired, this rows a piece and ends with `BENCH PASS`. It deletes any saved rows:

    idf.py -B build-bench -DSDKCONFIG=build-bench/sdkconfig -DSDKCONFIG_DEFAULTS="sdkconfig.defaults;sdkconfig.bench" build flash monitor

(On a real SuperMini, take the two `CONSOLE` lines out of `sdkconfig.bench` first, so the text comes over USB.)

## The three keys

| Where | Start | Lap | Mode |
|---|---|---|---|
| Menus | Choose | Next | Back |
| Rowing | Pause, carry on | Lap | Next view: all four, split, rate, averages |
| Rowing, held | When paused: finish and save | | Stop the workout |
| Reading a row | Back | Next page | Back |
| Reading a row, held | | Delete it | |
| Home, held | Turn off | | |

Hold Start to turn it on. It turns itself off after 10 minutes doing nothing, and it finishes and saves a row that's been left still for 30.

## Rows

Save strokes on the phone page gives a `strokes.csv` with the same columns as Aëtos, which the Halcyon phone app can open. Row times are UTC, from the GPS. When the memory is nearly full the screen says so: delete some rows.

## Check it

    sh test/run.sh
    python3 tools/sheet.py build/test screens.png

The first presses the keys through outings on this computer. The second puts every screen on one picture. `tools/gen-fonts.py` redraws the lettering. The stroke detection, workouts and heart rate code are Aëtos's own files, in `../aetos`, so run its tests too if you change those.
