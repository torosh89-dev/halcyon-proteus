# Hal's ears on the Proteus unit

`hal_ear.py` listens for "Hey Hal" on the Raspberry Pi 5, turns the question into text there, and serves the app. No signal is needed and no sound is saved or sent.

## Set up (Raspberry Pi 5, 64-bit Raspberry Pi OS)

    sudo apt install alsa-utils
    python3 -m venv ~/hal && ~/hal/bin/pip install sherpa-onnx numpy
    unit/get-models.sh
    ~/hal/bin/python unit/hal_ear.py          # arecord -L lists microphones; choose one with --mic

Then open http://127.0.0.1:5190 in the unit's browser and start a row. Say "Hey Hal, what's my split?" in one breath, or "Hey Hal", wait for Listening, then ask.

## The microphone is off while Hal talks

The app turns the microphone off before every line and on again about a third of a second after the line ends. While it is off, sound is thrown away, including any sentence still being worked out. So Hal can't act on his own voice, but you also can't interrupt him by voice: tap Talk to do that. Course, piece and count-in calls still go ahead while you're speaking.

## What has been measured

On a cloud computer, not a Pi, with 36 commands in six computer-made voices that weren't used for tuning, over made-up wind, water and oarlock noise:

| Noise | Understood |
|---|---|
| Quiet | 33 of 36 |
| Voice 10 dB louder than the noise | 33 of 36 |
| Voice 5 dB louder | 26 of 36 |
| Voice as loud as the noise | 5 of 36 |

No false wakes in 38 seconds of other speech at each level or a minute of water noise at each of the three noisy levels. With the microphone off, Hal's own voice triggered nothing. Left open, his words were transcribed as if the rower had said them.

## Bench test to do on the real unit

Use at least three real people. Say 20 commands each per line, and write down how many worked.

| Test | Pass mark |
|---|---|
| Quiet room, 60 cm from the microphone | 18 of 20 |
| Fan or hairdryer blowing across the microphone membrane | 16 of 20 |
| Wet membrane: spray the case, shake it once | 16 of 20 |
| On the water, light wind, rate 18 to 20 | 14 of 20 |
| From the end of the question to Hal's first word | under 2.5 s, 9 times in 10 |
| An hour of rowing and talking to others without asking him anything | no more than 1 false wake |
| Hal talks for 5 minutes at full volume | 0 false wakes |
| An hour of use in the closed case | processor below 80 °C (`vcgencmd measure_temp`) |

If wind fails it, move or cover the microphone first, then try a headset. Software helps less.
