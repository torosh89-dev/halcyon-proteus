# Bow eye

A pod behind the bow ball that watches ahead and tells Proteus what it sees. The 3D model, print files and build steps are in the "Halcyon Proteus bow eye" 3D design.

**Nothing here has been built or been on the water. It is an aid, not a lookout: keep looking round.**

## How it works

Rowers sit facing the stern, so Proteus's own cameras see the rower and the banks, never the water ahead. The pod looks there instead.

1. The camera names things (boats, people, logs, rocks, weirs and so on) and gives their direction. The network runs inside the camera.
2. Range is a guess from how big a thing looks. It can be out by half.
3. Proteus joins the sightings up, works out what the boat could hit, and warns at 12 and 6 seconds.

## What it can't do yet

- **It misses things.** On photos it had never seen, our network found 81% of the hazards, and 71% of the logs. It gave at least one true warning on 91% of the photos that held a hazard. Those are other people's photos, mostly taken from the bank. [`model/README.md`](model/README.md) has the full results.
- **It hasn't been shown to see a log in time.** A log 1.5 m long is about 24 pixels long at 48 m, 12 seconds off. Nearly every log in the test photos was bigger than that.
- **A weir from upstream is almost invisible** from 0.3 m above the water. Don't count on a warning. Know where your weirs are.
- **The ready-made network knows no logs, rocks, piers or weirs at all.** The pod uses it until you do step 4 below.
- **How far it sees is unmeasured.** In simulation, something first seen 40 m off gives about 9 s of warning at 4 m/s, 20 m about 4.5 s, and 12 m about 2.5 s. An oncoming boat first seen at 35 m gives about 4 s.
- It sees about 24 degrees each side of straight ahead. Proteus's side cameras could fill in the rest by sending the same messages, but the board that switches between them doesn't exist yet, so there is no program for them.
- **Silence never means clear.**
- **Flat, sheltered water only, until the motion sensor has been tried in real waves.** Pitching throws the ranges off. In simulation, with the bow swinging 4 degrees each way, a boat passing safely 12 m to one side set off "Hold it up!" in 54 of 60 runs without the sensor and 20 of 60 with it. Flat water gave 19 of 60, so false alarms are common even there. Real waves are messier than these.
- The motion sensor needs a minute to settle after switching on. Above about 6 degrees each way, Proteus says it's too rough.
- **It can't see waves.** The lens is about 0.3 m up, and neither network has a label for them. Ours has taken a breaking wave for a log.

## Parts and cost

US dollars, December 2026. **P** is a price seen in a shop; **E** is an estimate. Before delivery and tax.

| Part | No. | Cost | |
|---|---|---|---|
| Raspberry Pi AI Camera, with its Pi Zero cable | 1 | 70 | P |
| Raspberry Pi Zero 2 W | 1 | 15 | P |
| High-endurance microSD card, 32 GB | 1 | 10 | E |
| Certified slim USB power bank, 5,000 mAh, 5 V 2 A, up to 105 × 65 × 16 mm, ports on one short end | 1 | 27 | P |
| Adafruit LSM6DSOX motion sensor board (4438) | 1 | 12 | P |
| IP67 USB-C panel socket, M12 neck, with cap and lead | 1 | 8 | E |
| IP67 12 mm latching push switch | 1 | 6 | E |
| USB-A to bare-wire lead (plug body up to 28 mm), 24 AWG wire in four colours, two-pin connector pair, heat-shrink | | 11 | E |
| Filament used: ASA 360 g, PETG 17 g, TPU 95A 40 g | | 14 | E |
| M12 × 1.5 IP68 breather vent | 1 | 5 | E |
| Silicone push-in plug, 12 mm hole, 4 mm panel | 1 | 1 | E |
| Hard-coated polycarbonate disc, 24 × 2 mm | 1 | 6 | E |
| 2.5 mm silicone cord 0.55 m, 3 mm foam tape | | 8 | E |
| Neutral-cure silicone, silicone grease, anti-seize, conformal coating, black paint, wipes, silica gel | | 35 | E |
| Stainless screws: 8 M3 × 10 ISO 7380; for plastic 4 M3 × 10, 2 M2.5 × 10, 4 M2.5 × 6, 8 M2 × 5. 8 brass M3 × 5 inserts | | 15 | E |
| 3M Dual Lock SJ3550, 25 mm wide, eight 30 mm pieces (sold as a 10 ft roll) | 1 | 23 | P |
| 20 mm polyester webbing, 150 mm, for the pull strap | 1 | 2 | E |
| 3 mm braided cord, 1 m, with a small stainless clip | 1 | 5 | E |
| **Total** | | **about 273** | |

- Filament is costed by weight. Three new spools cost more like $70.
- The space behind the power bank takes plug bodies up to 28 mm long. Never force or bend one.
- Check the power bank stays on at a low load. Some switch themselves off.

## Set it up

1. Put Raspberry Pi OS Lite (64-bit) on the card with Raspberry Pi Imager. Set the hostname to `boweye`, the user to `pi`, and the Wi-Fi to the Proteus unit's own password-protected hotspot.
2. Install: `sudo apt install imx500-all python3-picamera2 python3-serial python3-smbus2 python3-websockets`
3. In `sudo raspi-config`, under Interface Options, turn I2C on. Motion sensor: 3V to pin 1, SDA to pin 3, SCL to pin 5, ground to pin 9.
4. Copy this folder to `/home/pi/boweye`. Then put our network in the form the camera loads: `sudo apt install imx500-tools`, then `cd /home/pi/boweye/model && imx500-package -i packerOut.zip -o .`. That makes `network.rpk`, and the pod uses it from then on. **This step hasn't been tried on a real Pi.** The first start after it takes some minutes, while the camera loads the network.
5. Try the link first with `python3 boweye.py --fake`. Proteus should call a log. Don't row with it like that.
6. On the water, measure from the surface to the lens and put it in `boweye.json`, then run `python3 boweye.py --level` with a clear horizon:

```json
{ "height": 0.32, "pitch": 0.0 }
```

7. Start it with the boat: `sudo cp boweye.service /etc/systemd/system/ && sudo systemctl enable --now boweye`

Without the motion sensor, add `"motion": false`, and use it on flat water only.

## Fitting it to different boats

Only the soft pad under the pod changes. In the 3D design, set its width (68 to 98 mm) and its curve (65 to 600 mm radius), and print one for each boat. Each boat also needs its own set of deck pieces. A deck narrower than 68 mm means going further back.

## Adding a lidar

In `sudo raspi-config`, under Interface Options > Serial Port, turn the login shell off and the port on. `tf03.py` reads a Benewake TF03-180 (UART version, about $250 to $263), which gives an exact range within about a degree of straight ahead. The case has no opening for one now; an earlier version of the 3D design does. Add `"lidar": "/dev/serial0"` to `boweye.json`. Its transmit goes to the computer's pin 10, its receive to pin 8, 5 V to pin 4 and ground to pin 9. Check its signal is 3.3 V first.

`geometry.py`, `level.py` and `tf03.py` are tested with made-up sightings, motion and lidar frames. The code that talks to the camera and motion sensor follows the makers' documents but has not run on real ones. The part that reads our network's answers was checked against the converted network, run on a computer.
