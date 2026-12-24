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

## Limits

- Web apps lose GPS when the iPhone locks, so the app keeps the screen on. Recording with the screen off needs a native build.
- No heart-rate straps: Safari has no Bluetooth.
- Body technique cues need the unit's camera. Import a session's `strokes.csv` in the Log to see them.
- Tested with simulated and replayed signals, not yet in a boat. Check the first outings against a speedcoach you trust.

## Develop

`npm start` serves http://localhost:5190. `npm test` runs the engine tests.

| File | What |
|---|---|
| `js/signal.js` | Stroke detector, GPS, simulator |
| `js/hal.js` | Coaching rules, cue timing, knowledge, voice commands |
| `js/session.js` | One outing: pieces, laps, splits, Hal's answers |
| `js/store.js` | Saved sessions, TCX/CSV export, unit import |
| `js/app.js`, `app.css` | Screens |
