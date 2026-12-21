---
description: Manage and call your Hivedesk agents (list, hire, change, stop, ask, tasks, inbox)
argument-hint: "[what you want, e.g. 'hire a QA tester' or 'ask Orion for a status']"
---

Use the Hivedesk MCP tools to do this: $ARGUMENTS

If nothing is given above, call `list_agents` and `inbox`, then show a short table (name, role, status, unread) and any messages waiting for me.

Rules:
- "Call" or "ask" an agent means `ask_agent`. Write a self-contained task and pass `cwd` when it is about the current project.
- If I ask for an agent to work *inside this chat* instead, load it with `get_agent` and run a subagent with its role, instructions and memory.
- `kill_agent` is permanent: confirm with me first, and prefer archiving.
- An agent waiting at a prompt can only be answered by me in the Hivedesk app. Tell me, do not work around it.
