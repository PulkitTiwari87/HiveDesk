# Hivedesk trailer: master prompt for `/brag`

Updated for the current app: rooms on the floor, the Team tab (org chart, ten pre-built leads, "Assemble team & start"),
the Secret office, Knowledge, the research department, kill/customize, the optional local model, the Claude Code mirror
and the model/effort bar.

**How to use**

1. Open Claude Code **in the Hivedesk project folder** (`D:\Claude Code\Munder Defflin`), so `/brag` can read the code.
2. Make sure the `brag` plugin and the Hyperframes skills are installed (they are on this machine).
3. Paste everything inside the box below as one message.
4. Result: `brag-output-<timestamp>/brag.mp4`, `brag.jpg` (poster), `brag-plan.md`, `share-copy.txt`.

Optional: add `--voice` to the first line for a deadpan trailer-announcer voiceover (Kokoro). Add `--no-music` or `--no-sfx` to turn those off.

**Heads-up:** `docs/screenshots/office.png` and `app.png` still show the OLD single-room office. The prompt tells `/brag`
not to use them as main footage and gives it a recipe to capture fresh stills with fake agents (no real model is ever started).

---

## The prompt (copy from here)

```
/brag --tone cinematic --format landscape --duration 25 --title "Hivedesk"

Make a launch TRAILER for Hivedesk, the project in this folder. Creative direction: "a tiny pixel-art workplace
comedy, cut like a blockbuster trailer for the future of coding." Deadpan epic. Trailer-scale confidence about
something delightfully small. 25 seconds. Use a timestamped output folder so earlier runs are never overwritten.

== SOURCE OF TRUTH ==
Read the code, not a website (nothing is hosted). Priority: README.md (the "Team tab", "Rooms on the floor", "Kill,
knowledge base, research department, secret office" and "Optional local model" sections), SPEC.md, package.json,
src/renderer/index.html (tabs and controls), src/renderer/styles.css (design tokens), src/renderer/office.js (the pixel
office and its rooms), src/renderer/app.js (Team tab, Secret office, Knowledge, Claude Code mirror, control bar),
src/main/presets.js (the ten leads, the workflow, the Secret-office analyst), build/icon.png.
Use the project's own words and claims. No generic SaaS language.

== WHAT HIVEDESK IS (pre-answered rubric; confirm against the code and correct me if the code disagrees) ==
1. What is it: "A tiny pixel office where your AI coding agents actually work." A Windows desktop app (Electron) that runs
   real Claude Code / Codex / Gemini / Copilot CLIs in real terminals. Each agent is a small character in a pixel office made of
   ROOMS (your office, the orchestrator's office, one room per team, a locked Secret office). You manage them like a company:
   you > the orchestrator (Orion) > leads > employees, with a Think > Plan > Contract > Build > Review > Test > Secure > Ship >
   Reflect workflow.
2. Most impressive/funny claims: (a) agents walk into YOUR office with a pulsing "!" to ask permission, and "Hivedesk never
   answers a prompt for you"; (b) the Secret office: a private analyst on your own local model whose every proposal is held in
   your inbox until you click "Approve & dispatch". Runner-up: idle agents drift to the water cooler and the couch.
3. Visual hook: the warm cream pixel office, now a floor plan of colored rooms joined by hallways, characters at desks,
   the yellow accent, the permission card.
4. Show from the actual UI: the multi-room floor (status-driven characters, tool bubbles like Edit / Bash, a paper letter flying
   between rooms), the Team tab (org chart, workflow strip, "Assemble team & start"), the permission card, the Secret office
   proposal card, the Claude Code tab, the model/effort pill bar.
5. Shortest satisfying video: 25 seconds, no padding.
6. Tone: preset cinematic. Creative direction as above. Humor comes from the contrast: epic trailer grammar, tiny pixel clerks.
7. Audio: low cinematic bed with one swell on the reveal, restrained motion-matched SFX (typewriter ticks, office door chime,
   paper whoosh, UI click, soft permission "ding"). One dry hit on the final title. No voice unless --voice was passed.
8. Share caption: "I gave my AI coding agents an office. Then a company: leads, rooms, a chain of command. They walk over and
   ask before running anything risky. Hivedesk: free, MIT, Windows."
9. User flow worth showing (entry, key action, result): describe a product in the Team tab and click "Assemble team & start"
   (it hires the leads under the right managers) -> the floor fills with rooms and working characters -> an agent walks into
   your office, the permission card appears, you click Allow -> you switch a model/effort or approve a Secret-office proposal.

== STORYBOARD (scene durations must sum to 25.0s; refine the wording, keep the beats) ==
S1  0.0-3.0   HOOK. Black. Monospace line types out: "In a world where AI agents code alone..." Hold until fully read.
              Low hit, hard cut.
S2  3.0-7.0   REVEAL. Start tight on "Your office" (desk, bookshelf, sofa), then a slow pull-back reveals the whole floor:
              colored rooms, hallways, Orion's office, team rooms, characters walking in and out of doors. Title card
              "HIVEDESK" (system font, tight tracking) + "A tiny pixel office where your AI coding agents actually work."
              Music swell lands on the title.
S3  7.0-11.5  "Hire a whole team." The Team tab: a one-line product idea is typed, the cursor clicks "Assemble team & start",
              the org chart builds itself (You > Orion > Product Lead, Tech Lead, Designer, Frontend Lead, Backend Lead,
              Code Reviewer, QA Tester, SOC Analyst, Deployment Lead, Tech Writer) and the workflow strip lights up
              Think > Plan > Contract > Build > Review > Test > Secure > Ship > Reflect.
              Caption: "One click. A real chain of command."
S4  11.5-16.5 "They ask." Cut to the floor: the Frontend Lead walks across the hallway into YOUR office, pulsing "!".
              The permission card slides in: "Frontend Lead needs you / Claude needs your permission to use Bash /
              [Allow] [Deny] [Open terminal]". A cursor clicks Allow (press scale 0.97, soft ding).
              Caption: "They never answer for you." Centerpiece scene.
S5  16.5-21.5 "Your rules." Three fast beats, each held long enough to read: (1) the model/effort bar, the cursor clicks Opus
              then High, pills light up yellow ("Switch model and effort in one click"); (2) the Claude Code tab mirroring a
              live chat with a green "working" dot ("Your Claude Code chats, live"); (3) the Secret office: a purple locked
              room, a proposal from "Shadow" with [Approve & dispatch] [Reject] ("Nothing runs until you approve").
S6  21.5-25.0 PUNCHLINE + OUTRO. Pull back to the full floor, every room busy, paper letters flying room to room.
              Final card: HIVEDESK, "Hire your team.", "Windows - MIT - github.com/PulkitTiwari87/HiveDesk".
              Dry hit, hold the end card at least 1.5s, then fade.

== FOOTAGE (important) ==
docs/screenshots/office.png and app.png are from the OLD single-room layout: do not use them as the main footage.
Capture fresh stills of the CURRENT UI, without ever starting a real agent or model:
  1. Create a temp user-data folder containing settings.json {"autoGod": false, "workspace": "<temp workspace>"}.
  2. Run the app from source: `npx electron . --remote-debugging-port=9333 --user-data-dir=<temp>` and attach over the
     Chrome DevTools Protocol. Set the viewport to 1464x881 at device scale factor 2.
  3. Inject fake agents into the renderer instead of hiring real ones: in the page, run
     `window.FAKE = [...]; Object.defineProperty(state, 'agents', { get: () => FAKE, set: () => {} }); renderAgents();`
     Each fake agent needs: id, name, role, status (working | idle | waiting | starting | exited), provider ('claude'),
     model, lastTool, ask (the permission text, only when status is waiting), unread, isGod, cwd, reportsTo (a manager's id),
     presetId (product, architect, designer, frontend, backend, reviewer, qa, security, deploy, docs) and secret: true for the
     Secret-office analyst. Rooms form from reportsTo/presetId, so include Orion (isGod) and the leads under their managers.
  4. Capture the floor, then click through the Team, Secret office, Knowledge, Claude Code and Terminal tabs (the control bar
     shows for a selected claude agent). For the Claude Code tab, point CLAUDE_CONFIG_DIR at a small fixture folder with one
     fake chat. Replace the workspace text with the neutral path C:\Workspace\Hivedesk\hive before every screenshot.
  5. Never click Hire, Assemble, Kill or any button that starts a process in the real app; never use a real hive.
Use the stills as footage and animate them (push-ins, cursor clicks, card slide-ins); rebuild a UI moment in HTML/CSS from the
real markup and copy only where a still cannot show it (for example the org chart assembling).

== VISUAL IDENTITY (exact values from src/renderer/styles.css and office.js) ==
Canvas #fbf5e6, cards #ffffff, raised #f1ece0, ink #1d1d1f, muted #6b6b73, accent yellow #f6c445 (ink on yellow #1d1d1f).
Status colors: working #2fa84f, idle #3b82f6, needs-you #f2a900, starting #a855f7, error/exited #e5484d.
Room accents #f6c445 #6ea8fe #7bd88f #ef8a62 #b190ff #5fd3e8 #f07ab8; the Secret office is #4b3f6b (dark violet).
Terminal pane #1d1d1f with #f5f5f7 text. Pixel art outline #3a2f26. Fonts: system UI sans for display and body
(Segoe UI / San Francisco style), Cascadia Mono for terminal and code. Look: light, warm, Apple-clean: layered soft shadows,
pill controls, 16px card radius. Pixel art stays crisp: image-rendering: pixelated, integer scales only, never blur it.
Motion: springs and critically damped eases, slow push-ins, no bounce on UI; each text holds long enough to read
(short label >= 0.8s, sentence ~0.3s per word). Fast cuts, never flashing text.

== HARD RULES (truth, privacy, IP) ==
- Only show features that exist today: the multi-room pixel office, real terminals, the shared hive (messages, memory, board,
  tasks, log), the orchestrator, the Team tab (org chart, ten pre-built leads, Customize, "Assemble team & start" which asks
  for confirmation first), the workflow and its release gates (deployment needs QA, review, security and YOUR approval), the
  permission card with Allow / Deny / Open terminal, autonomy levels, the Knowledge tab, the research department (public pages
  only), the Secret office with Approve & dispatch, Kill (permanent delete after a confirmation), the read-only Claude Code
  mirror with "Delegate to agent", the model/effort bar. The local model is optional and off by default: if you show it, do
  not imply it is fast (the README says a 27B model on an 8 GB GPU is slow).
- Do NOT claim: Mac or Linux support (Windows only), that Hivedesk controls or types into your external Claude Code chats
  (the mirror is read-only), that agents act without permission, that the team "ships perfect software" or replaces engineers,
  exactly-once or cloud features, benchmarks, user counts, testimonials, fake logos, or invented numbers.
- No personal data on screen: never show a real username, home path or email. Use the neutral path C:\Workspace\Hivedesk\hive.
  No real company, person or website names in the research or chat scenes: use obviously fictional text.
- IP: Hivedesk is inspired by the MIT-licensed Munder Difflin harness (credit it only in a tiny end-card line if there is room:
  "Inspired by Munder Difflin"). Do not use The Office (TV) names, logos, music, quotes or character likenesses. The pixel art
  is original; keep it that way. Do not show third-party skill or framework logos; slash commands may appear as plain text.
  Use only music and SFX that ship with the brag skill.
- Cast and names to use: Orion (orchestrator), Product Lead, Tech Lead, Designer, Frontend Lead, Backend Lead, Code Reviewer,
  QA Tester, SOC Analyst, Deployment Lead, Tech Writer, and Shadow (Secret office).

== PROCESS ==
Follow the /brag steps exactly: inspect the code and answer the 9-question rubric, write brag-plan.md with this storyboard
(adjusting only if the code contradicts it), capture the fresh footage described above, hand the composition brief to
Hyperframes, run `npx hyperframes check` until zero errors, render brag.mp4, pick the best poster frame (brag.jpg) and bake it
as frame 0, write share-copy.txt (use the caption above or something punchier in the same spirit). Print a short summary of the
plan in chat as you go, but do not stop for approval unless one of the hard rules conflicts with the code. When done, tell me
the output folder, the final duration, and anything you could not do.
```

---

## Follow-up prompts (use after the landscape cut is done)

**Vertical cut for X / TikTok / Reels**

```
/brag --tone cinematic --format vertical --duration 20 --title "Hivedesk"
Reuse the plan, stills and composition from the latest brag-output folder. Re-frame for 9:16: bigger captions, the floor cropped
to one busy room plus the hallway to Your office, the permission card centered. Same hard rules. New timestamped output folder.
```

**Voiceover version**

```
/brag --voice --tone cinematic --format landscape --duration 25 --title "Hivedesk"
Same as the last run, plus a deadpan movie-trailer announcer. Short lines that do not read the on-screen text:
"In a world where AI agents code alone..." / "One office became a company." / "They ask before they act." /
"Hivedesk. Hire your team."
```

**Recut shorter (15s teaser)**

```
/brag --tone cinematic --duration 15 --title "Hivedesk"
Teaser cut of the latest plan: S1 hook, S2 reveal, S4 permission card, S6 end card only. Same hard rules.
```
