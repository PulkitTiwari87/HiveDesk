# Brag Plan: Hivedesk

Based on `docs/trailer-prompt.md`, updated for features added since (floors, architecture board, lessons, looks) and for the request to show project architecture and the range of features.

## What is this app?
A tiny pixel office where your AI coding agents actually work: real Claude Code, Codex, Gemini and Copilot CLIs in real terminals, run by an orchestrator.

## The angle
A blockbuster trailer for something delightfully small. One fictional project (a barbershop booking app, the app's own placeholder example) runs through the whole film: brief, team hired, an agent asks permission, the architecture board, then the rest of the toolbox.

## Hook
Black. "In a world where AI agents code alone..." types out, then a hard cut to a cheerful pixel office.

## Tone
- Preset: cinematic. Direction: deadpan epic, tiny clerks.

## Format: landscape, 1920x1080, 30 fps
## Duration: 33.3s
Longer than the usual 25s on purpose: the architecture scene and the feature montage were added by request, and cutting reading time would make the captions unreadable.

## Visual identity (from `src/renderer/styles.css`)
- Canvas #fbf5e6, ink #1d1d1f, accent #f6c445, muted #6b6b73. System UI sans.

## Footage
The real renderer (`src/renderer`) filmed in headless Chrome with a stubbed `window.hd` bridge, a hand-cranked clock and fictional data. No agent, model or real hive was started. Side panels are hidden and the permission card is enlarged for legibility. Scripts: `capture/`.

## Storyboard (cuts on the beat grid of vol-12, 110 BPM)
| # | Time | Scene | Text | Sound |
|---|---|---|---|---|
| 1 | 0.00-2.73 | Typed hook on black | In a world where AI agents code alone... | key ticks |
| 2 | 2.73-6.56 | "Your office", pull back to the whole floor | Hivedesk / A tiny pixel office where your AI coding agents actually work. | low hit |
| 3 | 6.56-9.29 | Team tab: brief typed, "Assemble team & start" clicked at 8.74 | One brief. | keys, click |
| 4 | 9.29-12.55 | Ten leads walk in and sit down | A whole team walks in. | soft drop |
| 5 | 12.55-17.47 | Frontend Lead walks into your office; card at 13.11; Allow clicked | They come and ask you. / You click Allow. | bong, click |
| 6 | 17.47-22.93 | Architecture board draws itself; a block is opened | See the architecture. / Built, partly built, planned. | card slides |
| 7 | 22.93-29.48 | Six real tabs, one every two beats; the list stays on screen | feature names | card slides |
| 8 | 29.48-33.30 | Night-shift floor, letters flying | Hivedesk / Hire your team. / Free and open source for Windows | bell |

## Audio direction
- vol-12 at 0.34, fade out under the end card. Sparse, motion-matched effects. Audio-reactive: the end-card glow breathes with the bed.
- Captions carry the story alone, because LinkedIn autoplays muted.

## Truth rules
Windows only. Asking is the default, not a guarantee (a floor can turn on rule-based auto-approve). The local model is optional. No metrics, users or testimonials.
