# The network that spots hazards

A small network (YOLO11n, 640 pixels, 8-bit) that runs inside the Raspberry Pi AI Camera and names 12 kinds of thing: log, debris, buoy, boat, person, bird, rock, pier, weir, bridge, post, and hazard, which covers animals and anything else in the water.

**It was meant to reach 95%. Its warnings are about that reliable. It does not see 95% of hazards.** It has only been tested on photos: never on the water, in a real camera, or on film from a bow.

## Use it

On the pod, with this folder at `/home/pi/boweye/model`:

```
sudo apt install imx500-tools
cd /home/pi/boweye/model && imx500-package -i packerOut.zip -o .
```

That makes `network.rpk`. `boweye.py` finds it and uses it with the right labels and thresholds. To change those, set `score` in `boweye.json`, for example `{"score": {"log": 0.2, "boat": 0.15, "person": 0.15, "bird": 0.25, "else": 0.1}}`. Higher means fewer false alarms and more misses.

## How well it does

These are for the network as converted for the camera, with the pod's own thresholds and box merging. The marking rules were fixed before training (the by-photo ones later, but before any exam was run), and the thresholds were set on other photos. Box merging was added after the first exam run, also judged on other photos. It moved the main figure from 82% to 81%. No exam photo was used in training. Nor, in the Open Images sets, was any other photo by the same photographer, as far as the records show.

| Exam | Photos | Hazards seen | Hazard photos with at least one true warning | Warnings that were real: as marked | ...checked by eye | Hazard-free photos kept quiet |
|---|---|---|---|---|---|---|
| Main: rivers, lakes, harbours | 702 | 81% of 1,199 | 91% of 564 | 87% | 95 to 97% | 88% of 78 |
| Very hard: fog, glare, dusk, spray, clutter, far off | 126 | 80% of 181 | 87% of 79 | 87% | 94 to 96% | 89% of 19 |
| Video frames from boats | 92 | 88% of 184 | 92% of 91 | 89% | 95 to 97% | none |
| Floating rubbish | 130 | 93% of 711 | 100% of 130 | 80% | 88 to 95% | none |

"Seen" means a box on it under any name. "As marked" counts a detection as false if nobody had labelled the thing. Many of those turned out to be real things missing from the labels, so 369 of the 623 were checked by eye, chosen at random where there were too many to check. The lower figure counts the unclear ones as false. Whoever trained the network did the checking, so treat it as a guide.

By kind, in the main exam. The range is how far chance alone could move the figure.

| Kind | In the exam | Seen | Range |
|---|---|---|---|
| Boat | 582 | 90% | 87 to 92 |
| Hazard (mostly animals) | 88 | 90% | 82 to 95 |
| Pier | 44 | 80% | 65 to 89 |
| Bridge | 83 | 80% | 70 to 87 |
| Person | 170 | 73% | 66 to 79 |
| **Log** | 66 | **71%** | 59 to 81 |
| Rock | 66 | 70% | 58 to 79 |
| Post | 32 | 62% | 45 to 77 |
| **Weir** | 41 | **59%** | 43 to 72 |
| Buoy | 25 | 48% | 30 to 67 |

Buoys and debris did far better in the rubbish set, close up: 99% of 96 and 92% of 615.

In the very hard set, glare was worst (13 of 20 hazards seen) and fog was fine (27 of 28). Those numbers are small.

What fooled it: sun glitter, reflections, breaking waves and ripples, lily pads, flags, balls and balloons, flowers, and car wheels.

## What these figures don't show

- **Whether it warns in time.** A 1.5 m log is about 24 pixels long at 48 m (12 seconds off at 4 m/s) and 48 pixels at 24 m. Only 2 of the 66 logs in the main exam were shorter than 48 pixels.
- **How it does on a real outing.** The app waits for four sightings before it warns. That should cut stray false alarms, and seeing a thing in several frames gives more chances to catch it. Neither has been measured.
- **Weirs from upstream.** The photos show falling water from below or the side. From a boat above one there is little to see but a line.
- **Scarce kinds.** The very hard set holds only 2 logs and 3 weirs.

Real photos of logs in rivers are scarce. Many of the training logs were cut out of real photos and pasted onto real water. More than 3,000 suggested labels were checked by eye, one at a time. Most of the rest came from the people who labelled the original photo sets. Some boats, people and birds came from a bigger network and were only sampled.

**What would help most is film from the bow of your own boat**, with logs, buoys and weirs in it. A few hundred labelled frames from real outings would do more than more photos like these.

## Make it better

`train/` has the steps: `train.py` (train on more photos, starting from `boweye.pt`), `mark.py` (mark it with the same rules), and `convert.py` (make a new `packerOut.zip`). `exam/` has the marked answers and a list of every training photo, so an exam photo never gets trained on. In the answers, each box is left, top, right, bottom (0 to 1) and the kind's place in `labels.txt`, counting from 0. 12 means "ignore".

## Where the photos came from

None are included here.

- [Open Images V7](https://storage.googleapis.com/openimages/web/index.html): photos by many people, CC BY 2.0. The list gives each photo's ID, which finds its author there. Box labels by Google, CC BY 4.0.
- [A Dataset of Images of Floating Rubbish on the Surface of the Water](https://doi.org/10.57967/hf/7674), gonzz2026, CC BY 4.0. Labels changed.
- [Maritime Visual Tracking Dataset (MVTD)](https://huggingface.co/datasets/hrz2001/Maritime_Visual_Tracking_Dataset_MVTD), CC0.

## Licence

**This folder is under the GNU AGPL-3.0** (`LICENSE`), because it was trained with [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) from their starting network. If you sell or share something that uses it, that licence may require you to publish your source code. Ultralytics sells another licence for products. Get advice before selling anything with it inside.
