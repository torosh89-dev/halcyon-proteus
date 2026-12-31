# Side crews

Watches the crews either side through Proteus's two side cameras. Hal says who's ahead, who's gaining and who's dropping back.

**Not proven on the water, and not a lookout.** It won't warn about a crash. Many races restrict cameras and electronics, so check your event's rules before racing with it.

## How it works

1. `sidecrews.py` takes a picture from each side in turn. `crews.onnx` finds the boats, and `angles.py` turns each boat's two ends into angles.
2. `js/sides.js` turns angles into metres. Crews in a race row the same length of boat, so how long theirs looks tells it how far away the lane is.
3. A small trained model (`js/sides-model.js`) looks at the last 4, 8 and 16 seconds and says gaining, holding or falling back. It says nothing unless it's sure enough.
4. Hal says it: "Bow side crew, half a length behind you, gaining on you. Stay with it. Legs, legs, legs."

No pictures are kept or sent, only angles.

## How good is it?

| Test | Result |
|---|---|
| Boats found, five film clips kept out of training (40 frames) | 85%, no false ones |
| The same before training on film clips | 35% |
| Boats found, 283 rowing photos kept out of training | 73%, 7 false |
| Where it puts the ends of a boat | out by about 2% of its length; the worst tenth by 12% or more |
| Place and trend both right when Hal speaks, **simulated** races | 97.9% |
| The same with every error half as big again | 95.8% |
| Place and trend on real side-by-side film from Proteus | **not measured: there isn't any yet** |

The clips were filmed by hand from a launch and the bank, and marked by eye. The simulated races use the errors measured on the clips and photos.
What the simulator assumes, and only film from Proteus can check: two or three looks a second on each side, spray and oars hiding a crew 3% of the time, and a camera aimed within about 1.5 degrees.

"Right" means: a crew called ahead or behind really is; level is within a quarter length; gaining or falling back is really happening; holding is slower than 0.2 m/s.

## Setting it up on Proteus

Not tried on real hardware. The switch board that lets both side cameras share one socket hasn't been designed. For a trial, put one side camera on each of the Pi 5's sockets and leave the main camera out.

    sudo apt install python3-picamera2 python3-opencv python3-websockets
    pip install onnxruntime
    python3 sidecrews.py --fake        # pretend crews: the Crews page should come alive
    python3 sidecrews.py --aim bow     # then stroke. Sets where each camera points

Settings go in `sidecrews.json`; the choices are at the top of `sidecrews.py`. In a trial like that, set `"camera": {"bow": 0, "stroke": 1}`.
Then turn on Side crews in the app and pick your boat and lane width. `sidecrews.service` starts it with the Pi.

## Filming, to make it better

Most wanted: side by side racing, filmed from inside a boat, from where Proteus sits, looking straight out to the side.

- Fix the camera to the boat. If someone pans it to follow the other crew, the film can teach what boats look like but not who is gaining.
- Use a wide lens, level, and note which side it faced, the boat class and the lane width.
- Best of all, carry a GPS in both boats: that gives the true gap.
- Keep about a quarter of the outings for testing only.

To use a film:

    python3 sidecrews.py --video race.mp4 --side bow --hfov 120 --show seen.mp4      # writes race.jsonl
    node ../tools/train-sides.mjs folder-of-jsonl                                    # retrains, and scores on films kept back

Beside each `.jsonl` you can put a `.csv` of `side,t,gap` lines with the true gap in metres. Without one it works the gap out by hindsight.
The trainer assumes singles (8.2 m) for now.

To teach the boat finder: mark boats in frames, list them as `train_detector.py` describes, then

    ./get-model.sh
    python3 train_detector.py data.json --yolox yolox --start crews.onnx --tune --out crews.onnx
    python3 score_detector.py data.json crews.onnx --split test

`crews.onnx` started from YOLOX-tiny (Apache 2.0) and learned from 1,578 Open Images photos (CC BY 4.0) and 46 frames from nine film clips.
