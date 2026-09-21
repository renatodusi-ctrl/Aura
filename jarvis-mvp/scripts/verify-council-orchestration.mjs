import assert from "node:assert/strict";
import {
  buildCouncilMatrix,
  operatorDebateBudget,
  recommendedAnalystConsent
} from "../server/councilOrchestration.js";

const budget1 = operatorDebateBudget(1);
assert.equal(budget1.maxRounds, 1);
assert.equal(budget1.explicitMultiRound, false);
assert.equal(budget1.operatorRequested, true);

const budget3 = operatorDebateBudget(3);
assert.equal(budget3.maxRounds, 3);
assert.equal(budget3.explicitMultiRound, true);
assert.equal(budget3.progressive, true);

const consent = recommendedAnalystConsent({
  gemini: { available: true },
  grok: { available: false },
  openrouter: { available: true }
});
assert.equal(consent.gemini, true);
assert.equal(consent.grok, false);
assert.equal(consent.openrouter, true);

const matrix = buildCouncilMatrix({
  providerStatus: {
    gemini: { available: true, status: "detected" },
    grok: { available: false, status: "missing" },
    openrouter: { available: true, status: "detected" }
  },
  artifacts: [
    {
      kind: "analyst-response",
      metadata: { name: "gemini", round: 1, normalized: { confidence: "alta", validSchema: true } }
    },
    {
      kind: "analyst-response",
      metadata: { name: "gemini", round: 2, normalized: { confidence: "media", validSchema: true } }
    }
  ],
  job: { status: "running", mode: "analyze" }
});

const gemini = matrix.find((row) => row.id === "gemini");
const grok = matrix.find((row) => row.id === "grok");
assert.equal(gemini.phase, "responded");
assert.deepEqual(gemini.rounds, [1, 2]);
assert.equal(gemini.confidence, "media");
assert.equal(grok.phase, "unavailable");

console.log("verify-council-orchestration: ok");
