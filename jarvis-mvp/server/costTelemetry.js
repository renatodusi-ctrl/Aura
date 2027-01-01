import { recordCostUsage } from "./memory.js";

export function extractUsageFromCliOutput(text = "") {
  const raw = String(text || "");
  const candidates = [];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/gi) || [];
  for (const block of fenced) {
    const inner = block.replace(/```(?:json)?/i, "").replace(/```$/, "").trim();
    candidates.push(inner);
  }
  candidates.push(raw);
  for (const candidate of candidates) {
    const parsed = tryParseJsonObject(candidate) || tryParseEmbeddedJson(candidate);
    const usage = usageFromUnknown(parsed);
    if (usage && hasMeasuredUsage(usage)) return { usage, model: modelFromUnknown(parsed), raw: parsed };
  }
  return { usage: emptyUsage(), model: null, raw: null };
}

export function recordProviderRun({
  provider,
  keyLabel,
  model = "unknown",
  source,
  operation,
  outputText = "",
  billing,
  metadata = {}
}) {
  const extracted = extractUsageFromCliOutput(outputText);
  // Read billing only from a structured CLI envelope, never from quoted text.
  const envelope = provider === "grok" || provider === "gemini" ? tryParseJsonObject(outputText) : null;
  if (provider === "grok" && envelope?.modelUsage) {
    billing = { modelUsage: envelope.modelUsage, costUsd: envelope.total_cost_usd };
  }
  if (provider === "gemini" && envelope?.stats?.models) {
    billing = { modelUsage: Object.fromEntries(Object.entries(envelope.stats.models).map(([id, stats]) => {
      const tokens = stats.tokens || {};
      const input = numberFrom(tokens.prompt, tokens.input);
      const cached = Math.min(input, numberFrom(tokens.cached));
      return [id, { inputTokens: input - cached, cacheReadInputTokens: cached,
        outputTokens: numberFrom(tokens.candidates) + numberFrom(tokens.thoughts) }];
    })) };
  }
  const entries = Object.entries(billing?.modelUsage || {});
  function record(resolvedModel, usage, cost) {
    const measured = hasMeasuredUsage(usage);
    return recordCostUsage({
      provider,
      keyLabel: keyLabel || provider,
      model: resolvedModel,
      source,
      operation,
      usage: measured ? usage : emptyUsage(),
      estimatedCostUsd: Number.isFinite(cost) && cost >= 0 ? cost : undefined,
      metadata: {
        ...metadata,
        telemetry: measured ? "cli-usage" : "cli-unmetered",
        parsedModel: extracted.model || null
      }
    });
  }
  // Never duplicate the cost of an entire call across its component models.
  if (entries.length) {
    return entries.map(([id, entry]) => record(id,
      usageFromUnknown(entry) || (entries.length === 1 ? extracted.usage : emptyUsage()),
      entry?.costUSD ?? (entries.length === 1 ? billing.costUsd : undefined)
    ));
  }
  return record(billing?.model || extracted.model || model, extracted.usage, billing?.costUsd);
}

function emptyUsage() {
  return {
    textInputTokens: 0,
    textCachedInputTokens: 0,
    textOutputTokens: 0,
    audioInputTokens: 0,
    audioCachedInputTokens: 0,
    audioOutputTokens: 0,
    imageInputTokens: 0,
    imageCachedInputTokens: 0,
    rawInputTokens: 0,
    rawOutputTokens: 0
  };
}

function hasMeasuredUsage(usage = {}) {
  return Object.values(usage).some((value) => Number(value) > 0);
}

function usageFromUnknown(value) {
  if (!value || typeof value !== "object") return null;
  const usageNode = value.usage || value.token_usage || value.tokenUsage || value.tokens || value;
  const input = numberFrom(
    usageNode.input_tokens,
    usageNode.inputTokens,
    usageNode.prompt_tokens,
    usageNode.promptTokens,
    usageNode.textInputTokens,
    usageNode.total_input_tokens
  );
  const output = numberFrom(
    usageNode.output_tokens,
    usageNode.outputTokens,
    usageNode.completion_tokens,
    usageNode.completionTokens,
    usageNode.textOutputTokens,
    usageNode.total_output_tokens
  );
  const cached = numberFrom(
    usageNode.cached_input_tokens,
    usageNode.cachedInputTokens,
    usageNode.textCachedInputTokens,
    usageNode.cache_read_input_tokens,
    usageNode.cacheReadInputTokens
  );
  const created = numberFrom(usageNode.cache_creation_input_tokens, usageNode.cacheCreationInputTokens);
  if (!input && !output && !cached && !created) return null;
  return {
    ...emptyUsage(),
    textInputTokens: Math.max(0, input - (usageNode.cached_input_tokens != null ? cached : 0)) + created,
    textCachedInputTokens: cached,
    textOutputTokens: output,
    rawInputTokens: input + created + (usageNode.cached_input_tokens != null ? 0 : cached),
    rawOutputTokens: output
  };
}

function modelFromUnknown(value) {
  if (!value || typeof value !== "object") return null;
  return value.model || value.model_id || value.modelId || value.engine || null;
}

function numberFrom(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return 0;
}

function tryParseJsonObject(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function tryParseEmbeddedJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  return tryParseJsonObject(text.slice(start, end + 1));
}
