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
  metadata = {}
}) {
  const extracted = extractUsageFromCliOutput(outputText);
  const usage = extracted.usage;
  const resolvedModel = model && model !== "unknown" ? model : (extracted.model || "unknown");
  const measured = hasMeasuredUsage(usage);
  return recordCostUsage({
    provider,
    keyLabel: keyLabel || provider,
    model: resolvedModel,
    source,
    operation,
    usage: measured ? usage : emptyUsage(),
    estimatedCostUsd: measured ? undefined : null,
    metadata: {
      ...metadata,
      telemetry: measured ? "cli-usage" : "cli-unmetered",
      parsedModel: extracted.model || null
    }
  });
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
    usageNode.textCachedInputTokens
  );
  if (!input && !output && !cached) return null;
  return {
    ...emptyUsage(),
    textInputTokens: input,
    textCachedInputTokens: cached,
    textOutputTokens: output,
    rawInputTokens: input,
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
