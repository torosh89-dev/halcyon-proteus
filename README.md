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
| `js/session.js` | One outing: pieces, laps, splits, Hal's answers |
| `js/store.js` | Saved sessions, TCX/CSV export, unit import |
| `js/app.js`, `app.css` | Screens |

## Websites

`site/` is the main Halcyon website. `sites/` holds seven more designs of it, each in a folder of its own, with a page at `sites/index.html` that links to them all.

| Folder | Look | How pages change |
|---|---|---|
| `1-bend` | White, heavy black capitals | Pictures slide in bending like paper |
| `2-scribble` | Light grey, one blue | A brush scribbles over the page |
| `3-clip` | Dark and stone, line drawings | The next page grows out of a small window |
| `4-sweep` | Night pictures | Mist, then dark closing in from below |
| `5-slide` | Flat bright colours, the intro's animals | The next colour slides up |
| `6-diagonal` | Off-white and black, fine serif | The next page comes down with a slanted edge |
| `7-cover` | Grey, black and green blocks | A dark sheet rises and the bird assembles |

They share `sites/shared/` (words, form, voice, policies, consent, page changer) and take the company details and the colours on offer from `site/settings.js`. Change those once and all eight sites follow. `node tools/sites-pack.mjs` turns each design into a folder that can be uploaded by itself.

Every site has an accessibility statement at `#accessibility`, written once in `site/js/access.js`, along with the switch that stops movement and the written version of Hal's answer. It says what was checked and what wasn't, so check again when a site changes and then move `checked` in `site/settings.js`.
