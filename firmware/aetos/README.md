# Halcyon model: Aëtos

The software for the compact speedcoach, built on an ESP32-S3. The larger Raspberry Pi version is model Proteus.

It has the phone app's stroke detection, split, workouts, buoy steering and Hal's coaching and voice. There's no camera coaching: that stays on the phone and on Proteus.

**Never yet run on a real board.** The coaching code is checked against the phone app on simulated outings, and a bench version runs a whole beach sprint in Espressif's chip simulator. The drivers for the screen, GPS, motion sensor, card, sound, Bluetooth and battery compile, but nobody has tried them on real parts. Test it on a desk, then on land, before trusting it afloat.

## Parts and wiring

For an ESP32-S3-DevKitC-1 **N16R8**. All the pins are in `main/board.hpp`. Everything runs on 3.3 V except the amplifier, which can take 5 V, and all grounds join.

| Part | Its pin | ESP32 pin |
|---|---|---|
| Keys, each to ground | Start, Lap, Talk | 16, 2, 42 |
| LSM6DSOX motion sensor | SDA, SCL, INT1 | 8, 9, 7 |
| u-blox MAX-M10S GPS | RX, TX | 17, 18 |
| Sharp 2.7" memory screen (LS027B7DH01) | CLK, DI, CS | 12, 11, 10 |
| microSD board | CLK, MOSI, MISO, CS | 13, 14, 21, 47 |
| MAX98357A amplifier | BCLK, LRC, DIN, SD | 4, 5, 6, 15 |
| Battery level, through two equal resistors | middle | 1 |
| Switch for the power to all of the above (optional) | enable | 38 |

The microphone isn't used yet. Don't connect a bare lithium cell: use a protected one with a proper charger. The case also needs a fuse, a real off switch and a water sensor that cuts the battery off. Someone qualified in lithium batteries must design that part.

## Put it on the board

1. Install [ESP-IDF 5.4](https://docs.espressif.com/projects/esp-idf/en/v5.4.1/esp32s3/get-started/).
2. In this folder run `idf.py build flash monitor`.
3. Format a microSD card as FAT32. Copy four files from this repository to the top of the card: `hal.bin` and `hal.json` from the main `voice` folder, and `heart.bin` and `heart.json` from `firmware/aetos/voice`.

To try a bare board first, with nothing wired, run a practice sprint and read Hal's lines on the monitor. It ends with `BENCH PASS`:

    idf.py -B build-bench -DSDKCONFIG=build-bench/sdkconfig -DSDKCONFIG_DEFAULTS="sdkconfig.defaults;sdkconfig.bench" build flash monitor

## The three keys

| Where | Start | Lap | Talk |
|---|---|---|---|
| Menus | Choose | Next | Back |
| Rowing | Pause, carry on | Lap | Hal's summary, or the distance to the buoy |
| Rowing, held | When paused: finish and save | Mark a buoy here | Questions for Hal |
| Home, held | Turn off | | |

**Practice row** and **Practice sprint** simulate the boat, so you can learn it at a desk.

**Beach sprint:** go to each buoy and choose Mark a buoy here, then mark the finish. Race it calls the distance and which side to steer to. The last three strokes show 3, 2, 1 and then TURN flashes about 5 m out. You can change that in Settings. The screen is black and white, so there's no red or amber.

## Heart rate

Works with chest straps, armbands and watches that send heart rate over standard Bluetooth. There's nothing to wire: the ESP32-S3 has Bluetooth built in.

1. Put the strap on, or turn on heart rate broadcast on the watch.
2. On the unit, open Settings, then Heart rate, and choose the device.

It reconnects by itself after that. Heart rate shows while rowing and in the beach sprint, and is saved with every stroke, along with the average and highest. Hal says it too:

- Ask "What's my heart rate?" from the Talk menu, or press Talk for a summary that includes it.
- After a piece he gives the average for that piece.
- Set a heart limit in Settings and he tells you when you've been over it for 5 seconds, then again once you're back under. He repeats it at most once a minute, and stays quiet near a buoy.

The limit is a number you choose. The unit doesn't work one out for you.

Straps that only use ANT+ won't work. Apple Watch, and Galaxy Watch, need an app that broadcasts heart rate.

Many watches change their Bluetooth address, so the unit finds those again by name. If a crewmate has the same model with the same name, it could pick up theirs: check the number, or use a strap.

**Not yet tried with a real strap or watch.** The message reading and the screens are tested on a computer, but the simulator has no Bluetooth.

## What's on the card

- `rows/<date>/strokes.csv`: every stroke, saved every 20 strokes. The phone app's Log can import it.
- `rows/<date>/summary.txt`: totals, pieces, laps, races and Hal's review.
- `settings.txt` and `course.txt`: plain text you can edit.

## Limits

- Heart rate is for training only. It isn't a medical reading.
- Talk opens a list of questions. The unit doesn't understand speech yet.
- The turn call is only as good as the GPS, usually a few metres out on open water.
- The heading comes from the gyro and GPS, so the arrow needs a few strokes to settle.
- Hal's recordings don't cover every number. He skips one he lacks, and the screen still shows the line.
- The battery level is a rough guide from its voltage.

## How it's laid out

| Folder | What |
|---|---|
| `core/` | Everything but the wiring: strokes, GPS, steering, Hal, menus, screens |
| `main/` | The hardware drivers |
| `test/` | `test/run.sh` replays outings against the phone app and works the keys. It needs only node and a C++ compiler |
| `tools/` | Remake `core/knowledge.inc` when Hal's coaching changes in `js/hal.js`, and the lettering |

MP3 decoding is [minimp3](https://github.com/lieff/minimp3) (CC0). The lettering is Fredoka (SIL Open Font License, `media/fredoka-OFL.txt`).
