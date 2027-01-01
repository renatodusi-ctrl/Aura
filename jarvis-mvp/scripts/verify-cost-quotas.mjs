import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mod = await import(pathToFileURL(path.join(root, "server/costQuotas.js")).href);
const {
  buildProviderWallet,
  weekWindow,
  normalizeProviderId,
  normalizeQuotaConfig
} = mod;

assert.equal(normalizeProviderId("OpenAI Realtime"), "openai");
assert.equal(normalizeProviderId("Gemini CLI"), "gemini");
assert.equal(normalizeProviderId("openrouter"), "openrouter");

const quotas = normalizeQuotaConfig({
  providers: {
    openai: { limitKind: "usd", limitValue: 10 },
    gemini: { limitKind: "tokens", limitValue: 1000 },
    grok: { limitKind: "tokens", limitValue: 500 },
    openrouter: { limitKind: "usd", limitValue: 5 },
    codex: { limitKind: "usd", limitValue: 20 }
  }
});
assert.equal(quotas.providers.openai.limitValue, 10);
assert.equal(quotas.providers.gemini.limitKind, "tokens");

const window = weekWindow(new Date("2026-09-21T15:00:00"), 1);
assert.ok(window.since);
assert.ok(Number.isFinite(window.daysLeftInPeriod));

const wallet = buildProviderWallet({
  quotaConfig: quotas,
  byProvider: [
    { label: "openai", tokens: 100, estimatedCostUsd: 8, events: 2, unpricedEvents: 0, inputTokens: 60, outputTokens: 40 },
    { label: "gemini", tokens: 900, estimatedCostUsd: 0, events: 1, unpricedEvents: 1, inputTokens: 900, outputTokens: 0 }
  ],
  keys: [
    { provider: "OpenAI", configured: true, source: "Realtime" },
    { provider: "Gemini", configured: true, source: "CLI" },
    { provider: "Grok", configured: true, source: "CLI" },
    { provider: "OpenRouter", configured: false, source: "API" },
    { provider: "Codex", configured: false, source: "CLI" }
  ],
  pricing: []
});

const openai = wallet.find((item) => item.id === "openai");
const gemini = wallet.find((item) => item.id === "gemini");
const grok = wallet.find((item) => item.id === "grok");
assert.equal(openai.percentUsed, 80);
assert.equal(openai.alertLevel, "warning");
assert.equal(openai.measurementCoverage, "measured");
assert.equal(gemini.percentUsed, 90);
assert.equal(gemini.measurementCoverage, "unpriced");
assert.equal(grok.measurementCoverage, "configured-unmetered");
assert.equal(wallet.length, 6);
assert.equal(gemini.usedUsd, null);
assert.equal(grok.percentUsed, null);
for (const [tokens, level] of [[799, "ok"], [800, "warning"], [999, "warning"], [1000, "critical"]]) {
  const item = buildProviderWallet({ quotaConfig: quotas, byProvider: [
    { label: "gemini", tokens, events: 1, unpricedEvents: 1 }
  ] }).find(row => row.id === "gemini");
  assert.equal(item.alertLevel, level);
}
const before = weekWindow(new Date("2026-09-27T23:59:59"), 1);
const after = weekWindow(new Date("2026-09-28T00:00:00"), 1);
assert.equal(before.until, after.since);
assert.equal(after.since, new Date("2026-09-28T00:00:00").toISOString());

const over = buildProviderWallet({
  quotaConfig: quotas,
  byProvider: [{ label: "openai", tokens: 1, estimatedCostUsd: 12, events: 1, unpricedEvents: 0, inputTokens: 1, outputTokens: 0 }],
  keys: [{ provider: "OpenAI", configured: true, source: "Realtime" }],
  pricing: []
}).find((item) => item.id === "openai");
assert.equal(over.alertLevel, "critical");
assert.ok(over.percentUsed >= 100);

console.log("verify-cost-quotas: ok");
