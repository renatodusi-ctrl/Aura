import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

const QUOTA_FILE = path.join(DATA_DIR, "cost-quotas.json");
const PROVIDERS = ["openai", "gemini", "grok", "openrouter", "codex", "claude"];

const DEFAULT_QUOTAS = {
  period: "weekly",
  resetWeekday: 1,
  providers: {
    openai: { limitKind: "usd", limitValue: 50 },
    gemini: { limitKind: "tokens", limitValue: 2_000_000 },
    grok: { limitKind: "tokens", limitValue: 1_000_000 },
    openrouter: { limitKind: "usd", limitValue: 25 },
    claude: { limitKind: "tokens", limitValue: 0 },
    codex: { limitKind: "usd", limitValue: 50 }
  }
};

function clampNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

export function defaultQuotaConfig() {
  return structuredClone(DEFAULT_QUOTAS);
}

export function loadQuotaConfig() {
  if (!fs.existsSync(QUOTA_FILE)) {
    return defaultQuotaConfig();
  }
  try {
    const raw = JSON.parse(fs.readFileSync(QUOTA_FILE, "utf8"));
    return normalizeQuotaConfig(raw);
  } catch {
    return defaultQuotaConfig();
  }
}

export function saveQuotaConfig(patch = {}) {
  const current = loadQuotaConfig();
  const providers = Object.fromEntries(PROVIDERS.map(id =>
    [id, { ...current.providers[id], ...patch.providers?.[id] }]
  ));
  const next = normalizeQuotaConfig({ ...current, ...patch, providers });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(QUOTA_FILE, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function normalizeQuotaConfig(raw = {}) {
  const providers = {};
  for (const id of PROVIDERS) {
    const incoming = raw.providers?.[id] || {};
    const limitKind = incoming.limitKind === "tokens" || incoming.limitKind === "usd" ? incoming.limitKind : DEFAULT_QUOTAS.providers[id].limitKind;
    providers[id] = {
      limitKind,
      limitValue: clampNumber(incoming.limitValue, DEFAULT_QUOTAS.providers[id].limitValue)
    };
  }
  const resetWeekday = Math.min(6, Math.max(0, Math.trunc(clampNumber(raw.resetWeekday, 1))));
  return {
    period: "weekly",
    resetWeekday,
    providers
  };
}

export function weekWindow(now = new Date(), resetWeekday = 1) {
  const local = new Date(now);
  const day = local.getDay();
  const diff = (day - resetWeekday + 7) % 7;
  const start = new Date(local);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - diff);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const msLeft = Math.max(0, end.getTime() - local.getTime());
  return {
    since: start.toISOString(),
    until: end.toISOString(),
    daysLeftInPeriod: Math.ceil(msLeft / 86_400_000)
  };
}

export function normalizeProviderId(provider) {
  const value = String(provider || "").trim().toLowerCase();
  if (value.includes("openai") || value === "realtime") return "openai";
  if (value.includes("gemini") || value.includes("google")) return "gemini";
  if (value.includes("grok") || value.includes("xai")) return "grok";
  if (value.includes("openrouter") || value.includes("openroute")) return "openrouter";
  if (value.includes("claude") || value === "anthropic") return "claude";
  if (value.includes("codex")) return "codex";
  return value || "unknown";
}

export function buildProviderWallet({ quotaConfig, byProvider = [], keys = [], pricing = [] }) {
  const window = weekWindow(new Date(), quotaConfig.resetWeekday);
  const usageById = new Map();
  for (const row of byProvider) {
    const id = normalizeProviderId(row.label || row.provider);
    const current = usageById.get(id) || { tokens: 0, estimatedCostUsd: 0, events: 0, unmeasuredEvents: 0, unpricedEvents: 0, inputTokens: 0, outputTokens: 0 };
    current.tokens += Number(row.tokens || 0);
    current.estimatedCostUsd += Number(row.estimatedCostUsd || 0);
    current.events += Number(row.events || 0);
    current.unmeasuredEvents += Number(row.unmeasuredEvents || 0);
    current.unpricedEvents += Number(row.unpricedEvents || 0);
    current.inputTokens += Number(row.inputTokens || 0);
    current.outputTokens += Number(row.outputTokens || 0);
    usageById.set(id, current);
  }

  const keyById = new Map();
  for (const key of keys) {
    keyById.set(normalizeProviderId(key.provider), key);
  }

  const ratesByProvider = new Map();
  for (const entry of pricing) {
    const id = normalizeProviderId(entry.provider);
    const list = ratesByProvider.get(id) || [];
    list.push(entry);
    ratesByProvider.set(id, list);
  }

  return PROVIDERS.map((id) => {
    const quota = quotaConfig.providers[id];
    const usage = usageById.get(id) || { tokens: 0, estimatedCostUsd: 0, events: 0, unmeasuredEvents: 0, unpricedEvents: 0, inputTokens: 0, outputTokens: 0 };
    const key = keyById.get(id);
    const usedTokens = usage.events > usage.unmeasuredEvents ? usage.tokens : null;
    const usedUsd = usage.events > usage.unpricedEvents ? Number(usage.estimatedCostUsd.toFixed(8)) : null;
    const usedValue = quota.limitKind === "tokens" ? usedTokens : usedUsd;
    const percentUsed = usedValue !== null && quota.limitValue > 0
      ? Math.floor(usedValue * 1000 / quota.limitValue) / 10 : null;
    let measurementCoverage = "unmeasured";
    if (usage.events && usedTokens === null && usedUsd === null) measurementCoverage = "unmeasured";
    else if (usage.events > 0 && usage.unpricedEvents >= usage.events) measurementCoverage = "unpriced";
    else if (usage.events > 0 && (usage.unpricedEvents > 0 || usage.unmeasuredEvents > 0)) measurementCoverage = "partial";
    else if (usage.events > 0) measurementCoverage = "measured";
    else if (key?.configured) measurementCoverage = "configured-unmetered";

    return {
      id,
      label: key?.provider || id,
      configured: Boolean(key?.configured),
      source: key?.source || null,
      limitKind: quota.limitKind,
      limitValue: quota.limitValue,
      usedTokens,
      usedUsd,
      unmeasuredEvents: usage.unmeasuredEvents,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      events: usage.events,
      unpricedEvents: usage.unpricedEvents,
      percentUsed,
      daysLeftInPeriod: window.daysLeftInPeriod,
      periodSince: window.since,
      periodUntil: window.until,
      measurementCoverage,
      alertLevel: percentUsed == null ? "none" : percentUsed >= 100 ? "critical" : percentUsed >= 80 ? "warning" : "ok",
      modelRates: ratesByProvider.get(id) || []
    };
  });
}

export { PROVIDERS, QUOTA_FILE };
