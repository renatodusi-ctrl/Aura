const ANALYSTS = [
  { id: "gemini", label: "Gemini", role: "Analise alternativa" },
  { id: "grok", label: "Grok", role: "Critica e riscos" },
  { id: "claude", label: "Claude", role: "Revisão em leitura" },
  { id: "openrouter", label: "OpenRouter", role: "Roteador de modelos" }
];

export function buildCouncilMatrix({ artifacts = [], providerStatus = {}, job = null } = {}) {
  const responses = artifacts.filter((item) => item.kind === "analyst-response");
  return ANALYSTS.map((analyst) => {
    const provider = providerStatus[analyst.id] || {};
    const mine = responses.filter((item) => item.metadata?.name === analyst.id);
    const latest = mine.at(-1) || null;
    const rounds = [...new Set(mine.map((item) => Number(item.metadata?.round || 1)).filter(Boolean))];
    const failed = Boolean(latest && latest.metadata?.normalized && latest.metadata.normalized.validSchema === false);
    let phase = "idle";
    if (!provider.available && provider.status && provider.status !== "detected") phase = "unavailable";
    else if (latest && !failed) phase = "responded";
    else if (failed) phase = "failed";
    else if (job?.status === "running" && job?.mode === "analyze") phase = "running";
    else if (provider.available || provider.status === "detected") phase = "ready";
    return {
      id: analyst.id,
      label: analyst.label,
      role: analyst.role,
      available: provider.available !== false,
      providerStatus: provider.status || null,
      responses: mine.length,
      rounds,
      latestRound: rounds.at(-1) || null,
      confidence: latest?.metadata?.normalized?.confidence || null,
      phase
    };
  });
}

export function recommendedAnalystConsent(providerStatus = {}) {
  const consent = {};
  for (const analyst of ANALYSTS) {
    const provider = providerStatus[analyst.id];
    consent[analyst.id] = provider?.available === true && (analyst.id !== "claude" || provider.consent === true);
  }
  return consent;
}

export function operatorDebateBudget(maxRounds = 1) {
  const safeRounds = Math.max(1, Math.min(3, Number(maxRounds) || 1));
  return {
    maxRounds: safeRounds,
    progressive: safeRounds > 1,
    explicitMultiRound: safeRounds > 1,
    operatorRequested: true
  };
}

export { ANALYSTS };
