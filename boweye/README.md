# Bow eye

A pod behind the bow ball that watches ahead and tells Proteus what it sees. The 3D model, print files and build steps are in the "Halcyon Proteus bow eye" 3D design.

**Nothing here has been built or been on the water. It is an aid, not a lookout: keep looking round.**

## How it works

Rowers sit facing the stern, so Proteus's own cameras see the rower and the banks, never the water ahead. The pod looks there instead.

1. The camera names things (boat, person, bird) and gives their direction. The network runs inside the camera.
2. Range is a guess from how big a thing looks. It can be out by half.
3. Proteus joins the sightings up, works out what the boat could hit, and warns at 12 and 6 seconds.

## What it can't do yet

- **It can't name logs.** The ready-made network has no label for them. Until you train one on pictures of logs (Sony's IMX500 tools convert it; then set `model` and `labels`), **you get no warning of logs at all**.
- **How far it sees is unmeasured.** In simulation, something first seen 40 m off gives about 9 s of warning at 4 m/s, 20 m about 4.5 s, and 12 m about 2.5 s. An oncoming boat first seen at 35 m gives about 4 s.
- It sees about 24 degrees each side of straight ahead. Proteus's side cameras could fill in the rest by sending the same messages, but the board that switches between them doesn't exist yet, so there is no program for them.
- **Silence never means clear.**
- **Flat, sheltered water only. Not for coastal rowing.** It has no pitch sensor. In a simulated 4 degree pitch, a boat passing safely 12 m to one side set off "Hold it up!" in 23 of 40 runs, against none in flat water.
- **It can't see waves.** The lens is about 0.3 m up, and the ready-made network has no label for them.

## Parts and cost

US dollars, December 2026. **P** is a price seen in a shop; **E** is an estimate. Before delivery and tax.

| Part | No. | Cost | |
|---|---|---|---|
| Raspberry Pi AI Camera, with its Pi Zero cable | 1 | 70 | P |
| Raspberry Pi Zero 2 W | 1 | 15 | P |
| High-endurance microSD card, 32 GB | 1 | 10 | E |
| Certified slim USB power bank, 5,000 mAh, 5 V 2 A, up to 105 × 65 × 16 mm, ports on one short end | 1 | 27 | P |
| IP67 USB-C panel socket, M12 neck, with cap and lead | 1 | 8 | E |
| IP67 12 mm latching push switch | 1 | 6 | E |
| USB-A to bare-wire lead (plug body up to 28 mm), 24 AWG red and black wire, two-pin connector pair, heat-shrink | | 10 | E |
| Filament used: ASA 300 g, PETG 16 g, TPU 95A 40 g | | 13 | E |
| M12 × 1.5 IP68 breather vent | 1 | 5 | E |
| Silicone push-in plug, 12 mm hole, 4 mm panel | 1 | 1 | E |
| Hard-coated polycarbonate disc, 24 × 2 mm | 1 | 6 | E |
| 2.5 mm silicone cord 0.55 m, 3 mm foam tape | | 8 | E |
| Neutral-cure silicone, silicone grease, anti-seize, conformal coating, black paint, wipes, silica gel | | 35 | E |
| Stainless screws: 8 M3 × 10 ISO 7380; for plastic 4 M3 × 10, 2 M2.5 × 10, 4 M2.5 × 6, 4 M2 × 5. 8 brass M3 × 5 inserts | | 15 | E |
| 3M Dual Lock SJ3550, 25 mm wide, 0.4 m (sold as a 10 ft roll) | 1 | 23 | P |
| 3 mm braided cord, 1 m, with a small stainless clip | 1 | 5 | E |
| **Total** | | **about 257** | |

- Filament is costed by weight. Three new spools cost more like $70.
- The space behind the power bank takes plug bodies up to 28 mm long. Never force or bend one.
- Check the power bank stays on at a low load. Some switch themselves off.

## Set it up

1. Put Raspberry Pi OS Lite (64-bit) on the card with Raspberry Pi Imager. Set the hostname to `boweye`, the user to `pi`, and the Wi-Fi to the Proteus unit's own password-protected hotspot.
2. Install: `sudo apt install imx500-all python3-picamera2 python3-serial python3-websockets`
3. Copy this folder to `/home/pi/boweye`.
4. Try the link first with `python3 boweye.py --fake`. Proteus should call a log. Don't row with it like that.
5. On the water, measure from the surface to the lens and put it in `boweye.json`, then run `python3 boweye.py --level` with a clear horizon:

```json
{ "height": 0.32, "pitch": 0.0 }
```

6. Start it with the boat: `sudo cp boweye.service /etc/systemd/system/ && sudo systemctl enable --now boweye`

## Adding a lidar

In `sudo raspi-config`, under Interface Options > Serial Port, turn the login shell off and the port on. `tf03.py` reads a Benewake TF03-180 (UART version, about $250 to $263), which gives an exact range within about a degree of straight ahead. The case has no opening for one now; an earlier version of the 3D design does. Add `"lidar": "/dev/serial0"` to `boweye.json`. Its transmit goes to the computer's pin 10, its receive to pin 8, 5 V to pin 4 and ground to pin 9. Check its signal is 3.3 V first.

`geometry.py` and `tf03.py` are tested with made-up sightings and lidar frames. The camera code in `boweye.py` follows the maker's library but has not run on a real camera.
