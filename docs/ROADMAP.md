# Roadmap

Status: all four are **Implemented**. Plan limit usage is not yet seen working with a live agent.

## 1. Progress board
A tab showing how far the current project is: each milestone from its `IMPLEMENTATION_PLAN.md`
(done / in progress / planned, percent complete), the tasks from `tasks.json` with their owner,
and what finished recently. One board per floor, read from the floor's project folder.
The percent must come from the plan and task statuses, not from an agent's guess.

## 2. Plan limit usage on the main page
Show how much of the Claude plan limit is used and when it resets.
Likely source (verify first): the JSON Claude Code passes to a `statusLine` command carries
`rate_limits` for subscription accounts; Hivedesk already writes each agent's `settings.json`
and runs a local hook server that could receive it.

## 3. Token usage floating by each agent
A small number above each character. Source: the usage fields in the agent's session transcript
(count each API message once; include sub-agent transcripts). Show fresh tokens (input + output
+ cache write) and keep cache reads separate, or the number is misleading.

## 4. Auto-approval inside the project folder
Wanted: the orchestrator approves everything that happens inside the project's working folder.
Proposed design (as built; differs from that wish):
- A fixed rule in the harness decides, not a model. An agent approving other agents can be talked
  into anything by text it reads.
- Auto-allow: reading and editing files whose resolved path is inside the floor's folder, and a
  short list of commands (tests, lint, `git status`/`diff`).
- Still ask the human: anything outside the folder, other shell commands (a command cannot be
  reliably confined to a folder), network, installs, deleting, `git commit`/`push`, paid API calls,
  and edits to permission or hook settings.
- Per floor, off by default, every auto-approval written to the log.
The orchestrator can still be told what was approved and summarise it.

# Next batch (requested)

Status: groups A, B and C are **Implemented** (not committed). Phone alerts, telemetry and model routing stay off until set in Settings.

Build in this order, each with tests. No new dependency without a reason.

## Architecture board (requested; status: Planned)
18. **Architecture board** (Implemented). A tab per floor showing the project's block diagram and full architecture
    (components, data stores, data flow, what is built and what is planned), with a chat beside it
    to question and change the design.
    - Source of truth is a file in the project (the architecture document plus a diagram block),
      not something held only by the app. The diagram must reflect the code and mark planned parts.
    - The chat goes to an agent (the orchestrator or an architect). A change is shown as a proposed
      edit to the architecture document and applied only after the human approves it.
    - An approved change becomes tasks and plan milestones; "upgrading" the code is a normal brief,
      never a silent rewrite from a chat line.
    - Selecting a block shows its files, tasks and status.

## Usage card on the home page (requested; status: Planned)
19. **Claude limit card, laid out like Claude's own usage card** (Implemented; a live payload carries only the 5-hour and weekly figures). On the main page, not only the
    small header meter. What the Claude app's usage data holds (read 2026-12-23): plan name ("Pro");
    "5-hour limit" with percent used, a bar and "Resets in 3h 41m"; "Weekly · all models" with the
    same; per-model weekly limits when the plan has them; "Usage credits" on/off.
    - Data: agents' `statusLine` payload (`rate_limits.five_hour`, `seven_day`). Verify with a live
      agent first. Fields it does not carry (plan name, per-model weekly, credits) are left out, never
      guessed, unless a supported source is found. Never read or reuse Claude's login token for this.
    - Show "as of <time>": the numbers only refresh when an agent gets a reply.

## A. First
5. **Agent health and recovery.** Show why an agent died (not logged in, resume failed, trust
   prompt, other exit code with the last output) and offer a one-click fresh session.
6. **Stale task alarm.** Flag a message or task nobody has picked up after a set time, and a
   message addressed to an agent that is not running.
7. **Safe archive.** Warn when the agent is mid-task or has unread work; add restore for archived agents.
8. **Verification gate.** The harness runs the project's test and lint commands (set by the human,
   never taken from an agent's message) before a task can show "done".

## B. Next
9. **Budgets and loop stop.** Token cap per agent and floor; pause on the same error three times.
10. **Git worktree and checkpoint per agent,** with rollback. Never touches uncommitted human work.
11. **Solo or team choice** per brief, so small or tightly linked jobs go to one agent.
12. **Model routing** per role: strong for planning and review, cheaper for routine work.

## C. Later
13. **Desktop or phone alerts** when an agent needs the human or a milestone passes.
14. **Run timeline and replay** from the hive log.
15. **Benchmark mode:** same milestone solo and with a team; compare tokens, time, test results.
16. **Metrics export** through Claude Code's OpenTelemetry support.
17. **Close and rename floors.**

Anything that sends data off the machine (phone alerts, metrics export) stays off until the human
configures it. Anything that spends tokens (benchmark) needs the human's OK first.
