# Sound and swimming: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

No rules change, so no `node --test` case. Checked by hand:
- [x] Every voice renders through an OfflineAudioContext in headless Chromium without errors; peaks (dBFS) after the level pass: hammer −8.8, saw −17, built −10.3, chatter −19.1, lapping −11.9, splash −14.3, cannon −4.2 (all under the −1 dBTP ceiling) (manual: offline render in headless Chromium, 2026-12-13)
- [x] In the game with sound on: the context runs, hammer blows and chatter play from what is on screen, no page errors (manual: Playwright run counting calls, 2026-12-13)
- [x] Swimmers in water show the swim frames and the stroke effect (manual: screenshot `ui-swim.png`, 2026-12-13)
- [ ] Listen on speakers and headphones: chatter not tiring, the hammer not too sharp, lapping audible but low
- [ ] A phone: the first tap starts sound; the mute button remembers its state
