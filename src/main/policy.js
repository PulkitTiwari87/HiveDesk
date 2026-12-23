'use strict';
// Token budgets, the repeated-error stop, model routing, telemetry env, phone alerts and floor comparison.

/** Why this agent must stop, or '' when it may go on. Caps are "new" tokens (input, output, cache writes). */
function overBudget({ agent, floors, agents, usage }) {
  const mine = floors.filter((f) => !f.closed && (agent.floors || []).includes(f.id));
  const used = (a) => (usage(a) || { fresh: 0 }).fresh;
  for (const f of mine) {
    if (f.agentCap && used(agent) >= f.agentCap) return `This agent reached the floor ${f.n} limit of ${f.agentCap} tokens per agent.`;
    // The orchestrator works across floors, so it is not charged to any one floor.
    if (f.floorCap && !agent.isGod) {
      const total = agents.filter((a) => !a.isGod && (a.floors || []).includes(f.id)).reduce((n, a) => n + used(a), 0);
      if (total >= f.floorCap) return `Floor ${f.n} reached its limit of ${f.floorCap} tokens.`;
    }
  }
  return '';
}

/** Counts identical tool errors in a row; returns true on the third. */
function repeated(state, tool, error) {
  const key = `${tool}:${String(error || '').replace(/\d+/g, '#').slice(0, 200)}`;
  state.errorCount = state.errorKey === key ? state.errorCount + 1 : 1;
  state.errorKey = key;
  return state.errorCount >= 3;
}

const REVIEW = /review|security|\bsoc\b|audit/i;
const BUILD = /backend|frontend|implement|engineer|writer|tester|\bqa\b|scraper|analyst/i;
const PLAN = /orchestrat|architect|\blead\b|plan|product|design/i;
/** Model for an agent that has none of its own: by role, or '' to leave the default. */
function routedModel(meta, settings = {}) {
  if (meta.model) return meta.model;
  const text = `${meta.presetId || ''} ${meta.role || ''}`;
  if (meta.isGod) return settings.planModel || '';
  if (REVIEW.test(text)) return settings.reviewModel || '';
  // "Backend Lead" builds: implementers are matched before the word "lead" counts as planning.
  if (BUILD.test(text)) return settings.routineModel || '';
  if (PLAN.test(text)) return settings.planModel || '';
  return settings.routineModel || '';
}

/** Claude Code's own OpenTelemetry export, only when the human set an endpoint. */
function telemetryEnv(endpoint) {
  if (!/^https?:\/\/\S+$/i.test(endpoint || '')) return {};
  return {
    CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_METRICS_EXPORTER: 'otlp', OTEL_LOGS_EXPORTER: 'otlp',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/protobuf', OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
  };
}

/** Post a short line to the human's own webhook (ntfy, Slack...). Nothing is sent unless one is configured. */
async function phoneAlert(url, text, send = fetch) {
  if (!/^https:\/\/\S+$/i.test(url || '')) return false;
  try {
    const slack = /hooks\.slack\.com|discord\.com/i.test(url);
    await send(url, { method: 'POST', body: slack ? JSON.stringify({ text, content: text }) : text, headers: slack ? { 'Content-Type': 'application/json' } : {}, signal: AbortSignal.timeout(8000) });
    return true;
  } catch { return false; }
}

/** One row per floor: how it was run, what it cost, how long it took, what passed. */
function compareFloors({ floors, agents, usage, tasks, log }) {
  return floors.map((f) => {
    const team = agents.filter((a) => !a.isGod && (a.floors || []).includes(f.id));
    const events = log.filter((e) => e.floor === f.id);
    const last = events.length ? Date.parse(events[events.length - 1].ts) : Date.parse(f.createdAt);
    const own = tasks(f.id);
    return {
      id: f.id, n: f.n, title: f.title, mode: f.mode || 'team', agents: team.length,
      tokens: team.reduce((n, a) => n + ((usage(a) || { fresh: 0 }).fresh), 0),
      minutes: Math.max(0, Math.round((last - Date.parse(f.createdAt)) / 60000)),
      done: own.filter((t) => t.status === 'done').length, total: own.length,
      passed: events.filter((e) => e.type === 'check-passed').length, failed: events.filter((e) => e.type === 'check-failed').length,
    };
  });
}

module.exports = { overBudget, repeated, routedModel, telemetryEnv, phoneAlert, compareFloors };
