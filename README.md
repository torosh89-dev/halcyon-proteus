# Halcyon Proteus for iPhone

The Proteus rowing device as a phone app: split and distance from GPS, stroke rate from the phone's accelerometer, workouts, and Hal. The stroke detector, GPS tracker, cue engine, coaching knowledge and voice commands are ported from the unit's code in `Halcyon-Proteus/src`.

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

- A red arrow points to the next buoy, then to the finish. Up means dead ahead. It can be turned off in Settings.
- Hal calls the distance and which side to steer to. Rowers face backwards, so stroke side is on their right.
- The last three strokes before a turn show 3, 2, 1 on amber, then TURN flashes red about 5 m out. Settings can move that to 3, 8 or 12 m.
- The map comes from OpenStreetMap and keeps the parts you've viewed for a month. With no signal the course still shows on plain paper.

`js/course.js` holds the steering, `js/map.js` the map. The simulated row runs a practice course.

## Camera

Turn it on under **Camera** on the Row screen. Hal finds the rower's body in each frame on the phone and reads the stroke from it; nothing is uploaded. Side-on, with feet and hands in view, he reads legs, body, arms, layback and the catch. Facing the rower the feet are usually hidden, so he only judges leaning. Films are saved with the session, up to 40 minutes at about 11 MB a minute.

The body finder in `pose/` is Google's MediaPipe Pose Landmarker (lite), Apache 2.0. Phones fetch its 20 MB only when the camera is first used.

## Bow eye (optional extra)

Rowers can't see where they're going. The bow eye is a small camera pod behind the bow ball that tells the Proteus unit what's ahead. Turn it on under **Bow eye** on the Row screen; **Simulated row** shows it with no hardware.

- The **Around** page draws your boat from behind, with what's ahead of it. Tap to look from above. Left and right are swapped, as in a mirror, so things appear on the side where you'd turn to look. Settings > Phone faces > Cox swaps them back.
- On every page, a red outline means something is under 12 seconds away and in your path. Solid red with "Hold it up!" means under 6.
- The pale shape under each object is where it could be. It's long when the range is a guess.
- If the pod can't be found, stops, can't see, or loses its lidar, the page and Hal say so.

**It is an aid, not a lookout. Keep looking round.** It has never been on the water. On test photos it missed about one hazard in five, and more of the logs, posts and weirs. Low sun and glare looked hardest, and it hasn't been tried properly at night. No warning doesn't mean clear water.

**Flat, sheltered water only.** In waves the bow pitches, which throws the ranges off and sets off false "Hold it up!" warnings. A motion sensor in the pod is meant to allow for that, but it has only been simulated, so it isn't ready for coastal rowing. Proteus says so if the pitching gets too much. With no GPS it assumes 4 m/s, and says so.

It works on the Proteus unit, which opens the app from `http://localhost`. The iPhone app can't connect, because Safari won't let an https page talk to a device on the boat's own Wi-Fi.

Building it, the parts list and costs: [`boweye/README.md`](boweye/README.md).

## Look and intro

Everything comes from the logo intro, `media/intro.mp4`: paper, one ink, round lettering, and the figures, which were traced from the film into `js/art.js`. The intro plays each time the app opens, and its last drop of ink becomes the Start button. iPhones only allow sound after a tap, so it opens silent with a Sound on button. In Low Power Mode or with Reduce Motion on, the phone won't start it, so the logo shows with a Play intro button. Coming back after half an hour also counts as opening. Settings > Opening turns it off or plays it with sound.

The lettering is Fredoka (SIL Open Font License, `media/fredoka-OFL.txt`). `figures.woff2` is its digits at one fixed width, so live numbers don't jump.

Tap a figure and it moves (`js/play.js`): the kingfisher dives, the snake snaps, the lion leaps, the seal claps, and Proteus changes shape. With Reduce Motion on, the movement is small.

## Hal's voice

Hal speaks with recorded phrases made by the free Kokoro voice model (`bm_fable`, Apache 2.0). They download once, on the first open, and then work with no signal. Settings > Hal shows the progress. Until they are saved, or for a line with no recording, the phone's own voice speaks.

If you change what Hal says, `npm test` names any phrase that has no recording. `tools/record-voice.mjs` records the missing ones; its first lines say how.

## Limits

- Web apps lose GPS when the iPhone locks, so the app keeps the screen on. Recording with the screen off needs a native build.
- No heart-rate straps: Safari has no Bluetooth.
- Body technique cues need the camera on (see above), or a session's `strokes.csv` from the unit, imported in the Log.
- The turn call is only as good as the phone's GPS, usually 3 to 5 m out on open water. Marks and times carry the same error.
- iPhones don't tell web apps about volume-button presses, so buoys are marked by tapping the screen, by voice or with a Bluetooth clicker.
- Hazard warnings have no recordings yet, so they use the device's own voice. They beep first, even with Hal muted or no voice at all.
- Tested with simulated and replayed signals, not yet in a boat. Check the first outings against a rowing device you trust.

## Develop

`npm start` serves http://localhost:5190. `npm test` runs the engine and voice tests. `python3 -m unittest discover -s boweye` tests the pod.

| File | What |
|---|---|
| `js/signal.js` | Stroke detector, GPS, simulator |
| `js/hal.js` | Coaching rules, cue timing, knowledge, voice commands |
| `js/intro.js`, `js/art.js` | Logo intro; figures, wordmark and how they change shape |
| `js/script.js` | Splits Hal's lines into phrases, and lists every phrase to record |
| `js/voice.js`, `voice/` | Plays the recordings, joined up |
| `js/session.js` | One outing: pieces, laps, splits, Hal's answers |
| `js/store.js` | Saved sessions, TCX/CSV export, unit import |
| `js/ahead.js` | Bow eye: tracks, warnings, the simulated river |
| `js/link.js`, `js/scene.js` | Bow eye: radio link; the 3D view |
| `boweye/` | The pod's own program, tests, parts and set-up |
| `boweye/model/` | The network that spots hazards: how well it does, how it was made, its own licence |
| `js/app.js`, `app.css` | Screens |
