# Halcyon Proteus for iPhone

The Proteus rowing device as a phone app: split and distance from GPS, stroke rate from the phone's accelerometer, workouts, and Hal. The stroke detector, GPS tracker, cue engine, coaching knowledge and voice commands are ported from the unit's code in `Halcyon-Proteus/src`.

There are two hardware models: **Proteus**, the larger Raspberry Pi unit, and **Aëtos**, the compact ESP32-S3 one. The software for Aëtos is in [`firmware/aetos`](firmware/aetos/README.md).

## Put it on your iPhone

It has to be served over https, because iPhones only give GPS and motion to secure pages.

1. Push this repository to GitHub. In Settings > Pages, choose Deploy from a branch, then `main` and `/ (root)`.
2. Wait a minute or two for `https://<your-username>.github.io/<repository>/` to go live.
3. Open the address in Safari on the iPhone. Tap Share, then Add to Home Screen.
4. Open it from the Home Screen, tap Start, and allow Motion and Location.

After the first open it works with no signal. After any change, run `npm run build`, commit and push. The build step is what tells phones to update.

## On the water

- Start/Stop pauses. While paused you get Resume and Finish.
- Mode/Lap changes page; hold it for a lap. You can also swipe.
- Talk asks Hal: "what's my split", "rate 24", "five hundred metre piece", "why?".
- Tap any of the four small numbers to change what it shows. The padlock blocks splashes.
- Turn the phone sideways for the landscape layout.

## Beach sprint

Switch to **Beach sprint** on the Row screen and mark the course: tap the map, or choose **Mark from the boat** and double-tap anywhere beside each buoy (hold for the finish). Buoys are raced nearest first from the start; tap a mark to set its turning side.

- **Slalom and turning buoys** are marked apart. Hal counts you in to both, but the red TURN is only for a turning buoy; a slalom buoy shows PASS. Tap a mark to change its kind. A buoy with no kind is treated as a turn.
- **Your beaches** are kept by name. Tap the name at the top of the course to switch, rename or add one, back them all up to a file, or restore them on another phone.

### Mark from the beach

Finds the buoys with the phone's camera, before you launch. Choose **From the beach** on the course screen.

1. Hold the phone flat for a second, which sets the compass, then point it at the buoys and tap **Take this spot**. Hal looks at a short burst of frames and boxes what stays put. Tap one he missed, or tap a box to remove it.
2. Walk at least 50 m along the beach and do it again. Three spots is the least; the further apart they are, the better the answer.
3. Tap **Place buoys**. Each lane is listed with its slalom and turning buoys and how far out each may be. The furthest buoy in a lane is taken as the turn; where there are slim tubes and one fat barrel, as at World Rowing events, the barrel is. Choose your lane.
4. Row past each buoy and mark it with **From the boat**. That confirms it **for today**. Buoys swing, drift and get moved, so on another day, or if you only tapped the map, Hal steers you towards it and says "Trust your eyes", with no countdown and no TURN, until you mark it again.

- The turning buoy is told by its place: furthest out in its lane, as beach sprint courses are laid (85, 170 and 250 m). Colour only backs that up. If the two disagree, it says to check.
- Any buoy that stands out from the water is found, white and black ones too. A pale buoy in haze, or one half behind a wave, may need a tap.
- Anything that doesn't line up with a lane is left out as a likely boat. Tap it to add it.
- If the pictures disagree, it says which one looks wrong and offers to try without it. One bad GPS fix among only three spots can't always be spotted, so take five if you can.
- If a mark from the boat lands some way from a rough buoy, it asks whether it's the same one.
- A **Landmark** fixes a poor compass: tap a pier end or tower in the picture, then on the map. It helps more than anything else.
- **Use photos** takes JPEGs from the phone's own camera, so you can use its zoom lens. They must have location and direction saved in them. Films can't be imported.
- Pictures are studied on the phone and not kept.

### On the course

- A red arrow points to the next buoy, then to the finish. Up means dead ahead. It can be turned off in Settings.
- Hal calls the distance and which side to steer to. Rowers face backwards, so stroke side is on their right.
- The last three strokes before a turn show 3, 2, 1 on amber, then TURN flashes red about 5 m out. Settings can move that to 3, 8 or 12 m.
- The map comes from OpenStreetMap and keeps the parts you've viewed for a month. With no signal the course still shows on plain paper.

`js/course.js` holds the steering, `js/map.js` the map, `js/spot.js` finds buoys in a picture with the small neural network in `js/buoy-model.js` (trained by `tools/train`), `js/fix.js` places and sorts them, and `js/beach.js` is the screen. The simulated row runs a practice course.

## Camera

Turn it on under **Camera** on the Row screen. Hal finds the rower's body in each frame on the phone and reads the stroke from it; nothing is uploaded. Side-on, with feet and hands in view, he reads legs, body, arms, layback and the catch. Facing the rower the feet are usually hidden, so he only judges leaning. Films are saved with the session, up to 40 minutes at about 11 MB a minute.

The body finder in `pose/` is Google's MediaPipe Pose Landmarker (lite), Apache 2.0. Phones fetch its 20 MB only when the camera is first used.

## Look and intro

Everything comes from the logo intro, `media/intro.mp4`: paper, one ink, round lettering, and the figures, which were traced from the film into `js/art.js`. The intro plays each time the app opens, and its last drop of ink becomes the Start button. iPhones only allow sound after a tap, so it opens silent with a Sound on button. In Low Power Mode or with Reduce Motion on, the phone won't start it, so the logo shows with a Play intro button. Coming back after half an hour also counts as opening. Settings > Opening turns it off or plays it with sound.

The lettering is Fredoka (SIL Open Font License, `media/fredoka-OFL.txt`). `figures.woff2` is its digits at one fixed width, so live numbers don't jump.

Tap a figure and it moves (`js/play.js`): the kingfisher dives, the snake snaps, the lion leaps, the seal claps, and Proteus changes shape. With Reduce Motion on, the movement is small.

## Talking to Hal, and race plans

Turn on **"Hey Hal"** on the Row screen and he listens for his name during a row and while you plan a race. Say "Hey Hal", wait for "Yes?", then speak, or say it all in one go: "Hey Hal, how far to go?" It is off until you turn it on. The first time downloads about 47 MB. After that it works with no signal, and what the microphone hears stays on the phone.

Tell him the **race plan** beforehand, by voice, by typing or by tapping:

- "I want to settle onto pace 200 metres in", "settle to rate 32 after 20 strokes"
- "I want a wind into the finish" (300 metres to go unless you say where, sooner in a short race), "push for ten strokes halfway", "sprint in the last 100"
- "My race is 2,000 metres", "read my race plan", "remove the push", "clear my race plan", "start the race"

He makes each call as the boat gets there. In a beach sprint the plan waits for the turns, which always come first.

**Race voice** in Settings is a slider with five steps: Robotic, Calm, Normal, Fired up and Real cox. A real cox counts calls in on the strokes ("In two, we settle! One!"), counts a power ten out loud and talks in the gaps, more often towards the finish. You can also say "be more like a cox" or "less emotion". The change is in his words, pace and loudness: the voice model can't act.

## The debrief, and what Hal remembers

When you finish a row, Hal asks how it felt. Say it, type it or tap one: "I struggled to get the rate up or stay on the legs as the race progressed". He checks it against that row's numbers, asks when it started if you didn't say, and remembers it on this phone. With "Hey Hal" on you can also say "Hey Hal, debrief" on the water once the race is over.

- **In your next race** he says what he's watching for, then speaks up when it starts to happen. Rate, split, slide and rhythm come from the phone's own sensors. Body faults, such as opening early, bent arms or a short catch, need the camera, side-on to you. Without it he reminds you at the point where you said it goes.
- **In training** he starts with a drill for it, gives another when you paddle easy, and has more if you ask: "give me a drill".
- **Next time** he asks if it's any better. Tell him it went well twice and he stops reminding you. "What are we working on?" reads the list, and "forget the legs" removes one. The list is also on the Hal tab.

The camera is your phone's. A Proteus unit's camera can use the same path (`Session.pose()`), but there is no unit to connect yet. Turn the question off under Settings, "Debrief after a row".

## Hal's voice

Hal speaks with recorded phrases made by the free Kokoro voice model (`bm_fable`, Apache 2.0). They download once, on the first open, and then work with no signal. Settings > Hal shows the progress. Until they are saved, or for a line with no recording, the phone's own voice speaks.

If you change what Hal says, `npm test` names any phrase that has no recording. `tools/record-voice.mjs` records the missing ones; its first lines say how. Add `--race` for the race plan and race voice lines.

"Hey Hal" uses [Vosk](https://alphacephei.com/vosk/) (vosk-browser 0.0.8 and the small US English model 0.15, both Apache 2.0).

## Limits

- Web apps lose GPS when the iPhone locks, so the app keeps the screen on. Recording with the screen off needs a native build.
- No heart-rate straps: Safari has no Bluetooth.
- Body technique cues need the camera on (see above), or a session's `strokes.csv` from the unit, imported in the Log.
- The turn call is only as good as the phone's GPS, usually 3 to 5 m out on open water. Marks and times carry the same error.
- iPhones don't tell web apps about volume-button presses, so buoys are marked by tapping the screen, by voice or with a Bluetooth clicker.
- Marking from the beach has never been tried on a real beach with a real phone. The buoy spotter was tested on World Rowing's photos of real beach sprint buoys, shrunk to the size a phone sees them, and on drawn courses over real seas. It misses buoys cut off by the edge of the picture, hidden by a boat or crew, or covered in adverts, and it sometimes boxes oar blades and bright vests, so check each picture. Low sun on the water and buoys much under 8 pixels tall defeat it.
- In simulation, with three spots 75 m apart, a buoy is typically about 10 m out. One spot with a bad GPS fix can't be told apart when there are only three; five spots are better.
- Tested with simulated and replayed signals, not yet in a boat. Check the first outings against a rowing device you trust.

## Develop

`npm start` serves http://localhost:5190. `npm test` runs the engine and voice tests.

| File | What |
|---|---|
| `js/signal.js` | Stroke detector, GPS, simulator |
| `js/hal.js` | Coaching rules, cue timing, knowledge, voice commands |
| `js/intro.js`, `js/art.js` | Logo intro; figures, wordmark and how they change shape |
| `js/script.js` | Splits Hal's lines into phrases, and lists every phrase to record |
| `js/voice.js`, `voice/` | Plays the recordings, joined up |
| `js/plan.js`, `js/mood.js` | Race plans, and the five race voices |
| `js/debrief.js` | The debrief: what the rower meant, what Hal remembers, his reminders and drills |
| `js/hear.js`, `js/ear.js`, `ear/` | "Hey Hal": what counts as his name, and the microphone |
| `js/session.js` | One outing: pieces, laps, splits, Hal's answers |
| `js/store.js` | Saved sessions, TCX/CSV export, unit import |
| `js/app.js`, `app.css` | Screens |
