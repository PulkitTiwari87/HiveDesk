# Composition brief: Hivedesk

- Format: 1920x1080, 30 fps, 33.3 s. Longer than the usual 25 s so the architecture board and six features each stay readable.
- Source: `build.cjs` writes `composition/index.html`. Footage comes from `capture/` (the real `src/renderer` UI with sample data).
- Story: hook > the office > one brief > the team walks in > they ask, you click Allow > architecture board > six features > end card.
- Look: Hivedesk's own cream, ink and yellow; captions carry the story with the sound off.
- Audio: music bed fading out from 31.6 s to 33.2 s, plus light UI sounds; the final encode adds 11 dB and a limiter (-20.8 LUFS, -3.4 dB peak).
- Claims: no metrics, users or testimonials. Approvals are "by default". Credit: Inspired by Munder Difflin (MIT).
- Rebuild: `node build.cjs`, then `npx hyperframes check` and `npx hyperframes render` inside `composition/`.
