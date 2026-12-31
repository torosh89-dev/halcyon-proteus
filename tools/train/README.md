# Training the buoy scorer

How `js/buoy-model.js` was made. It isn't needed to run or build the app. Needs Python with numpy, opencv, jax and optax, plus Node.

`WORK` is a folder for the pictures, which aren't kept here. It holds two public photo sets: navigation buoys (cut out and recoloured) and beach, sea and boat photos from Open Images (`photos.py` picks them).

1. `outlines.py` holds the hand-drawn boxes round the buoys, `seas.py` the stretches of open sea.
2. `pictures.py` places buoys and look-alikes in the photos. `racing` in `gen.py` draws the two kinds beach sprints use: slim tubes for the slalom, fat barrels for the turn. `rower` draws crews with bright vests and painted oars. `measure.mjs` turns every shape `spot.js` proposes into a patch and measurements.
3. `net.py full 11` trains, `export.py 0.5` writes the model.
4. `tests.py` draws race courses and trick pictures on seas and buoys kept out of training. `score.mjs` marks them. Add `true` to draw the real buoy shapes.

The scripts were written for one run and expect the folder layout they made. Photos of real World Rowing beach sprint buoys were used only to test it, and aren't kept here. Real photos of the club's own buoys would improve this more than anything else.
