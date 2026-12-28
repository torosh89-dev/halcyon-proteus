# Halcyon Proteus for iPhone

The Proteus speedcoach as a phone app: split and distance from GPS, stroke rate from the phone's accelerometer, workouts, and Hal. The stroke detector, GPS tracker, cue engine, coaching knowledge and voice commands are ported from the unit's code in `Halcyon-Proteus/src`.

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

## Look and intro

Everything comes from the logo intro, `media/intro.mp4`: paper, one ink, round lettering, and the figures, which were traced from the film into `js/art.js`. The intro plays each time the app opens, and its last drop of ink becomes the Start button. iPhones only allow sound after a tap, so it opens silent with a Sound on button. In Low Power Mode or with Reduce Motion on, the phone won't start it, so the logo shows with a Play intro button. Coming back after half an hour also counts as opening. Settings > Opening turns it off or plays it with sound.

The lettering is Fredoka (SIL Open Font License, `media/fredoka-OFL.txt`). `figures.woff2` is its digits at one fixed width, so live numbers don't jump.

## Hal's voice

Hal speaks with recorded phrases made by the free Kokoro voice model (`bm_fable`, Apache 2.0). They download once, on the first open, and then work with no signal. Settings > Hal shows the progress. Until they are saved, or for a line with no recording, the phone's own voice speaks.

If you change what Hal says, `npm test` names any phrase that has no recording. `tools/record-voice.mjs` records the missing ones; its first lines say how.

## Limits

- Web apps lose GPS when the iPhone locks, so the app keeps the screen on. Recording with the screen off needs a native build.
- No heart-rate straps: Safari has no Bluetooth.
- Body technique cues need the unit's camera. Import a session's `strokes.csv` in the Log to see them.
- Tested with simulated and replayed signals, not yet in a boat. Check the first outings against a speedcoach you trust.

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
