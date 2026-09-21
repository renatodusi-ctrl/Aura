import assert from "node:assert/strict";
import {
  buildCouncilImplementationPlan,
  implementationEvidenceFromArtifacts,
  implementationGoalFromPlan,
  inferLikelyFiles
} from "../councilPlan.js";

const sourceJob = {
  id: 29,
  goal: "Revisar o cockpit, a tela, o Conselho de IAs e o dashboard de custos."
};

const synthesis = {
  recommendation: "Criar uma etapa confirmavel entre a decisao do Conselho e a execucao pelo Codex.",
  confidence: "medium",
  consensus: [
    { text: "O usuario precisa ver plano, escopo e verificacao antes da escrita." }
  ],
  risks: [
    { text: "Executar sem listar arquivos pode ampliar o escopo sem consentimento." }
  ],
  unverified: [
    { text: "Validar no browser depois de criar a demanda de implementacao." }
  ]
};

const inferred = inferLikelyFiles(`${sourceJob.goal}\n${synthesis.recommendation}`);
assert.ok(inferred.includes("app.js"));
assert.ok(inferred.includes("styles.css"));

const plan = buildCouncilImplementationPlan(sourceJob, synthesis);
assert.equal(plan.source, "council-decision");
assert.equal(plan.sourceJobId, sourceJob.id);
assert.equal(plan.generatedFrom, "debate-synthesis");
assert.ok(plan.steps.length >= 3);
assert.ok(plan.likelyFiles.includes("app.js"));
assert.ok(plan.verification.includes("npm run verify"));
assert.ok(plan.reviewOptions.includes("Pedir segunda opiniao"));

const goal = implementationGoalFromPlan(sourceJob, plan);
assert.match(goal, /Passos:/);
assert.match(goal, /Arquivos provaveis:/);
assert.match(goal, /Verificacoes esperadas:/);
assert.match(goal, /npm run verify/);

const reviewSynthesis = {
  dissent: Array.from({ length: 4 }, (_, index) => ({
    text: `Divergencia ${index + 1}: preservar revisao antes de executar.`,
    source: "grok"
  })),
  unverified: Array.from({ length: 28 }, (_, index) => ({
    text: `Item ${index + 1}: confirmar evidencia antes de ampliar escopo.`,
    sources: ["gemini", "grok"],
    reason: "open_question"
  }))
};
const reviewPlan = buildCouncilImplementationPlan(sourceJob, reviewSynthesis);
const reviewGoal = implementationGoalFromPlan(sourceJob, JSON.parse(JSON.stringify(reviewPlan)));
assert.equal(reviewPlan.review.dissent.length, 4);
assert.equal(reviewPlan.review.unverified.length, 28);
for (const kind of ["dissent", "unverified"]) {
  for (const [index, item] of reviewSynthesis[kind].entries()) {
    assert.equal(reviewPlan.review[kind][index].text, item.text);
    assert.deepEqual(reviewPlan.review[kind][index].sources, item.sources || [item.source]);
    assert.ok(reviewGoal.includes(`${item.text} (Fontes: ${(item.sources || [item.source]).join(", ")})`),
      "Execution must receive each review item and its sources, including the last item.");
  }
}
assert.equal(reviewPlan.review.unverified.at(-1).reason, "open_question");
assert.match(reviewGoal, /nao sao instrucoes aprovadas/);
assert.match(reviewGoal, /exigem evidencia antes de decidir/);

const legacyPlan = { ...plan };
delete legacyPlan.review;
assert.doesNotThrow(() => implementationGoalFromPlan(sourceJob, legacyPlan));
const emptyReview = buildCouncilImplementationPlan(sourceJob, { dissent: [null, " "], unverified: [] });
assert.deepEqual(emptyReview.review, { dissent: [], unverified: [] });
assert.doesNotMatch(implementationGoalFromPlan(sourceJob, emptyReview), /Divergencias a revisar/);

const evidence = implementationEvidenceFromArtifacts({
  id: 91,
  mode: "implement",
  status: "done",
  metadata: {
    source: "council-decision",
    sourceJobId: 29
  }
}, [
  {
    kind: "changed-files",
    content: "app.js\nstyles.css",
    metadata: { files: ["app.js", "styles.css"] }
  },
  {
    kind: "test-log",
    label: "Test log",
    content: "ok",
    metadata: { command: "npm", args: ["run", "verify"], exitCode: 0 }
  },
  {
    kind: "codex-summary",
    content: "Implementacao concluida e validada."
  }
]);

assert.equal(evidence.sourceJobId, 29);
assert.deepEqual(evidence.changedFiles, ["app.js", "styles.css"]);
assert.equal(evidence.tests[0].command, "npm run verify");
assert.equal(evidence.tests[0].status, "passou");
assert.match(evidence.outcome, /Concluido/);
assert.match(evidence.resumePath, /decisao original/);

console.log("Council plan verification passed.");
