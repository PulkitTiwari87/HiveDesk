# LinkedIn post

Attach `trailer-myvoice.mp4` (thumbnail: `trailer.jpg`). Suggested time: Tuesday to Thursday, 7:30 to 9:00 local. Not posted.

## Post (1344 characters)

My AI agents can go 8 replies deep in a thread. After that, the thread comes to me.

That limit is one line in Hivedesk, the open-source agent harness in this trailer. A harness is the ordinary code around the models: it carries their messages, keeps their memory and decides when they stop.

Five rules shaped the design:

1. Messages are plain JSON files. An agent writes to its outbox, a router delivers it, and I can open any message in a text editor.

2. Memory has a ceiling. Each agent gets 3,000 characters. Old lessons are found by keyword match, with no extra model call.

3. Code holds the brakes. The same tool error three times in a row pauses an agent. Token caps can stop it too.

4. Approvals come to me by default. A fixed rule can clear routine ones if I switch it on. A second agent never can, because it can be talked into anything by the text it reads.

5. The architecture stays on screen. The app checks which files exist and marks each part built, partial or planned.

The app screens are real, with sample data. The dramatic scenes are staged with the app's own characters. The narrator is an AI copy of my own voice.

It's v0.1.1, MIT licensed, and Windows only.

If you run more than one agent, what makes yours stop and ask you?

P.S. The repo and the harness diagram are in the first comment.

#AIAgents #OpenSource

## First comment (attach `harness.png`)

Repo: https://github.com/PulkitTiwari87/HiveDesk

The diagram is Hivedesk's own architecture, drawn with its Architecture tab (one arrow moved for clarity). The concept is inspired by Munder Difflin (MIT): https://github.com/HarnessMD/munder-difflin

## Other opening lines

- Stop rules: "Three identical errors in a row and my AI agent gets paused. By code, not by another model."
- Memory: "3,000 characters. That is the size limit on each of my AI agents' memory files."
