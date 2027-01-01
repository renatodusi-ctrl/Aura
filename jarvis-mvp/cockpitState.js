const providerLabels = { openai: "OpenAI", gemini: "Gemini", grok: "Grok", claude: "Claude", openrouter: "OpenRouter", codex: "Codex" };

export function isDemoRecord(record = {}) {
  if (!record) return false;
  return record.metadata?.demo === true || /(^|[\s:._-])(demo|e2e)([\s:._-]|$)/i.test(
    [record.goal, record.title, record.operation, record.source, record.metadata?.source].filter(Boolean).join(" ")
  );
}

export function filterDemands(jobs, { includeDemo = false, query = "", status = "all", now = Date.now() } = {}) {
  const search = query.trim().toLocaleLowerCase("pt-BR").replace(/^#/, "");
  return jobs.filter(job => (includeDemo || !isDemoRecord(job)) &&
    (!search || `${job.id} ${job.goal}`.toLocaleLowerCase("pt-BR").includes(search)) &&
    (status === "all" ||
      (status === "needs" && ["draft", "awaiting_confirm", "needs_input"].includes(job.status)) ||
      (status === "running" && ["queued", "running"].includes(job.status)) ||
      (status === "stale" && hasStaleProgress(job, now)) ||
      (status === "failed" && job.status === "failed") ||
      (status === "cancelled" && job.status === "cancelled") ||
      (status === "done" && job.status === "done")));
}

export function providerCostRows(costs = {}) {
  const groups = new Map();
  const keyFor = value => String(value || "unknown").trim().toLowerCase();
  for (const key of costs.keys || []) {
    const id = keyFor(key.provider);
    groups.set(id, { id, label: providerLabels[id] || key.provider, configured: key.configured,
      source: key.source, tokens: 0, inputTokens: 0, outputTokens: 0, events: 0, unmeasuredEvents: 0, unpricedEvents: 0, estimatedCostUsd: 0 });
  }
  for (const usage of costs.byProvider || []) {
    const id = keyFor(usage.label);
    const group = groups.get(id) || { id, label: providerLabels[id] || usage.label, configured: false,
      source: "Uso registrado", tokens: 0, inputTokens: 0, outputTokens: 0, events: 0, unmeasuredEvents: 0, unpricedEvents: 0, estimatedCostUsd: 0 };
    for (const field of ["tokens", "inputTokens", "outputTokens", "events", "unmeasuredEvents", "unpricedEvents", "estimatedCostUsd"]) {
      group[field] += Number(usage[field] || 0);
    }
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd || b.tokens - a.tokens || a.label.localeCompare(b.label));
}

export function costMeasurement(item = {}) {
  const events = Number(item.events ?? item.measuredEvents ?? 0);
  const unpriced = Number(item.unpricedEvents || 0);
  if (!events || (item.unmeasuredEvents === events && unpriced === events)) return { kind: "unmeasured", label: "Sem medicao", value: null };
  if (unpriced >= events) return { kind: "unpriced", label: "Preco indisponivel", value: null };
  return { kind: unpriced ? "partial" : "estimated", label: unpriced ? "Estimativa parcial" : "Estimativa", value: Number(item.estimatedCostUsd || 0) };
}

export function hasStaleProgress(job, now = Date.now()) {
  const updated = Date.parse(String(job?.updatedAt).replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, "$1T$2Z"));
  return job?.status === "running" && (!Number.isFinite(updated) || now - updated > 10 * 60 * 1000);
}

export function voicePresence({ status = "idle", turnState = "", muted = false } = {}) {
  if (["idle", "closed", "fallback"].includes(status)) return { visual: "idle", label: status === "fallback" ? "Voz indisponivel" : "Microfone desligado" };
  if (muted) return { visual: "idle", label: "Microfone silenciado" };
  if (["requesting-token", "connecting-gemini", "negotiating", "requesting-microphone"].includes(status)) return { visual: "working", label: "Conectando voz" };
  if (turnState === "speaking") return { visual: "speaking", label: "AURA esta falando" };
  if (turnState === "listening") return { visual: "listening", label: "Ouvindo voce" };
  if (turnState === "thinking") return { visual: "working", label: "Preparando resposta" };
  return { visual: "idle", label: "Aguardando Aura" };
}
