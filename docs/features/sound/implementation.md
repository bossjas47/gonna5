# Sound and swimming: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Synth and buses (sfx 0.9, voice 0.75, amb 0.6 → master 0.7 → limiter), voices: `hammer`, `saw`, `built`, `chatter`, `startLap`/`setLap`, `creak`, `flap`, `bell`, `cannon`, `splash`; at most 28 voices; on/off in localStorage `gonna5-sound` | `src/audio/sfx.js` (`Sfx`) |
| What plays where: `at(x, y)` (level and pan from the camera), `work` (hammer limit 7/s), `splash`, `event` (built, cannon), `ships` (lap, creak, flap, bell), `talk` | `src/scenes/SoundScape.js` |
| Hooks in the scene | `PlayScene`: `this.sfx`/`this.audio`, unlock on the first pointerdown or keydown; `syncPeople` and `syncKings` pick the swim frames on water (`inWater`) and fire `stroke()` / `audio.work()` when the frame changes (`s.col`); events `built` and `cannon` |
| Swim frames | `src/art/villagers.js`: `COLS.swim` (11–14, `NCOLS` 15), `swimPose`, sink 5.5 px, cut at `WATERLINE`, a foam ring in the frame |
| Stroke effect | `src/fx/swim-stroke.js` (pixelfx format, water/_lib `ring`, near half only because the fx layer draws over sprites) |
| Mute button | `src/ui/ui.js` `.sound-btn` (`onSound`, `soundOn`), icons `sound` and `mute` in `src/art/icons.js` |
