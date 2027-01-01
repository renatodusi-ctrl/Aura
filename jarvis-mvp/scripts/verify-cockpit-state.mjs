import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { costMeasurement, filterDemands, hasStaleProgress, isDemoRecord, providerCostRows, voicePresence } from "../cockpitState.js";

const rows = providerCostRows({
  keys: [{ provider: "Gemini", configured: true }, { provider: "OpenRouter", configured: true }, { provider: "Codex", configured: true }],
  byProvider: [
    { label: "gemini", tokens: 20, events: 1, unpricedEvents: 1 },
    { label: "GEMINI", tokens: 30, events: 1, estimatedCostUsd: 0.5 },
    { label: "openrouter", tokens: 10, events: 1, estimatedCostUsd: 0 }
  ]
});
assert.equal(rows.length, 3);
assert.equal(rows.find(row => row.id === "gemini").tokens, 50);
assert.equal(costMeasurement(rows.find(row => row.id === "gemini")).kind, "partial");
assert.equal(costMeasurement(rows.find(row => row.id === "codex")).value, null);
assert.equal(costMeasurement(rows.find(row => row.id === "openrouter")).value, 0);
assert.equal(costMeasurement({ events: 1, unpricedEvents: 1, estimatedCostUsd: 0 }).kind, "unpriced");

const jobs = [
  { id: 1, goal: "Melhorar cockpit", status: "failed" },
  { id: 2, goal: "Melhorar audio", status: "cancelled" },
  { id: 3, goal: "AURA DEMO :: revisao", status: "running" },
  { id: 4, goal: "Democracia e tecnologia", status: "done" }
];
assert.equal(filterDemands(jobs, { status: "failed" }).length, 1);
assert.equal(filterDemands(jobs, { status: "cancelled" })[0].id, 2);
assert.equal(filterDemands(jobs, { query: "#2" })[0].id, 2);
assert.equal(filterDemands(jobs, { status: "running" }).length, 0);
assert.equal(filterDemands(jobs, { includeDemo: true }).length, 4);
assert.equal(isDemoRecord({ goal: "Democracia" }), false);
assert.equal(isDemoRecord({ operation: "voice.demo" }), true);
assert.equal(isDemoRecord(null), false);
assert.equal(voicePresence({ status: "closed", turnState: "speaking" }).label, "Microfone desligado");
assert.equal(voicePresence({ status: "standby" }).label, "Aguardando Aura");
assert.equal(voicePresence({ status: "connected", turnState: "speaking" }).visual, "speaking");
assert.equal(voicePresence({ status: "connected", muted: true }).label, "Microfone silenciado");
assert.equal(hasStaleProgress({ status: "running", updatedAt: "2026-09-01T00:00:00Z" }, Date.parse("2026-09-01T00:11:00Z")), true);

// Exercise the real SQLite aggregation without touching the operator's database.
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "aura-cost-test-"));
try {
  fs.cpSync(path.resolve(import.meta.dirname, "../server"), path.join(temporary, "server"), { recursive: true });
  const { ensureRuntime } = await import(pathToFileURL(path.join(temporary, "server/config.js")));
  ensureRuntime();
  const memory = await import(pathToFileURL(path.join(temporary, "server/memory.js")));
  memory.initMemory();
  memory.recordCostUsage({ provider: "Gemini", model: "unknown-test", operation: "voice.live", usage: { rawInputTokens: 10 }, metadata: { project: "Projeto A" } });
  memory.recordCostUsage({ provider: "gemini", model: "unknown-test", operation: "voice.demo", usage: { rawInputTokens: 100 }, estimatedCostUsd: 5 });
  memory.recordCostUsage({ provider: "OpenRouter", model: "unknown-test", operation: "council", usage: { rawOutputTokens: 20 }, estimatedCostUsd: 0.1, metadata: { workspace: "Projeto B" } });
  const filtered = memory.getCostSummary(80, { includeDemo: false });
  assert.equal(filtered.totals.tokens, 30);
  assert.equal(filtered.totals.measuredEvents, 2);
  assert.equal(filtered.totals.unpricedEvents, 1);
  assert.equal(filtered.totals.estimatedCostUsd, 0.1);
  assert.equal(filtered.filters.demoEvents, 1);
  assert.equal(filtered.tokenSeries.reduce((total, row) => total + row.unpricedEvents, 0), 1);
  assert.equal(filtered.byProvider.reduce((total, row) => total + row.tokens, 0), filtered.totals.tokens);
  assert.deepEqual(filtered.projects, ["Projeto A", "Projeto B", "unassigned"]);
  const project = memory.getCostSummary(80, { includeDemo: false, project: "Projeto A" });
  assert.equal(project.totals.tokens, 10);
  assert.equal(project.totals.unpricedEvents, 1);
  assert.equal(project.byProvider.length, 1);
  assert.equal(project.byProvider[0].label, "gemini");
  assert.equal(memory.getCostSummary(80, { project: "missing" }).totals.measuredEvents, 0);
  assert.equal(memory.getCostSummary(1, { includeDemo: false }).totals.tokens, 30);
  assert.equal(memory.getCostSummary(80, { includeDemo: true }).byProvider.length, 2);
  assert.equal(memory.getCostSummary(80, { since: "2999-01-01T00:00:00Z" }).totals.measuredEvents, 0);
  const { recordProviderRun } = await import(pathToFileURL(path.join(temporary, "server/costTelemetry.js")));
  recordProviderRun({ provider: "grok", metadata: { project: "cli" }, outputText: JSON.stringify({
    modelUsage: { "synthetic-grok": { inputTokens: 5, cacheReadInputTokens: 4, outputTokens: 1, costUSD: 0.03 } }
  }) });
  recordProviderRun({ provider: "gemini", metadata: { project: "cli" }, outputText: JSON.stringify({
    stats: { models: { "synthetic-gemini": { tokens: { prompt: 10, cached: 3, candidates: 4, thoughts: 2 } } } }
  }) });
  const cli = memory.getCostSummary(80, { project: "cli" });
  assert.equal(cli.totals.tokens, 26);
  assert.equal(cli.totals.estimatedCostUsd, 0.03);
  assert.equal(cli.byModel.length, 2);
  const metadata = { project: "weekly" };
  const provider = "gemini";
  const model = "gemini-2.5-flash";
  memory.recordCostUsage({ provider, model, metadata, usage: { textInputTokens: 800 } });
  memory.recordCostUsage({ provider, model: "no-price", metadata, usage: { rawInputTokens: 10 } });
  memory.recordCostUsage({ provider: "openai", model: "gpt-realtime-2.1", metadata });
  const summary = memory.getCostSummary(80, { project: "weekly" });
  assert.equal(summary.totals.tokens, 810);
  assert.equal(summary.totals.unmeasuredEvents, 1);
  assert.equal(summary.totals.measuredEvents, 2);
  assert.equal(summary.totals.estimatedCostUsd, 0.00024);
  const unmeasured = summary.byModel.find(row => row.label.includes("gpt-realtime"));
  assert.equal(unmeasured.tokens, null);
  assert.equal(unmeasured.estimatedCostUsd, null);
  assert.equal(summary.byModel.find(row => row.label.includes("no-price")).estimatedCostUsd, null);
  const { buildProviderWallet, defaultQuotaConfig, weekWindow } = await import(pathToFileURL(path.join(temporary, "server/costQuotas.js")));
  const quotaConfig = defaultQuotaConfig();
  quotaConfig.providers.gemini.limitValue = 1000;
  const weekly = now => buildProviderWallet({ quotaConfig, byProvider:
    memory.getCostSummary(80, { project: "weekly", ...weekWindow(now) }).byProvider
  }).find(item => item.id === provider);
  assert.equal(weekly(new Date()).alertLevel, "warning");
  assert.equal(weekly(weekWindow().until).alertLevel, "none");
  assert.throws(() => memory.getCostSummary(80, { since: "invalid" }), /Invalid cost period/);
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
console.log("Cockpit state and cost dashboard verification passed.");
