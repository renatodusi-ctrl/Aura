import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";

const child = spawn(process.execPath, [path.join(import.meta.dirname, "project-fixture.mjs")], { stdio: ["ignore", "pipe", "pipe"] });
const closed = new Promise(resolve => child.on("close", resolve));
let output = "";
try {
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Fixture did not start.")), 20000);
    child.stdout.on("data", chunk => {
      output += chunk;
      const match = output.match(/ready at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("exit", code => { clearTimeout(timer); reject(new Error(`Fixture exited: ${code}`)); });
  });
  const { token } = await fetch(`${base}/api/session`).then(response => response.json());
  const rawRequest = async (route, body, expected = 200, project = null, method = body ? "POST" : "GET") => {
    const response = await fetch(`${base}${route}`, { method, headers: { ...(project ? { "X-AURA-Account": project.accountId, "X-AURA-Login": project.login, "X-AURA-Project": project.id } : {}), "X-AURA-Session": token, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json();
    assert.equal(response.status, expected, `${route}: ${JSON.stringify(result)}`);
    return result;
  };
  const request = async (route, body, expected = 200, project = null) => {
    if (route.endsWith("/analysts/run") && expected === 200) {
      const p = await rawRequest(route.replace(/run$/, "preview"), body, 200, project);
      body = { ...body, approvals: Object.fromEntries(p.previews.map(item => [item.destination, item.id])) };
    } else if (route === "/api/local/chat" && !body.attachments?.length &&
        ({ gemini: "fixture-b", grok: "grok-fixture", openrouter: "vendor/model" })[body.provider] === body.model && body.model) {
      const p = await rawRequest(route + "/preview", body, 200, project);
      body = { ...body, approvals: { [p.destination]: p.id } };
    }
    return rawRequest(route, body, expected, project);
  };
  assert.equal((await fetch(`${base}/api/projects`)).status, 401);
  assert.equal((await fetch(`${base}/data/project-accounts.json`)).status, 404);
  const quotaPath = "/api/costs/quotas";
  const saveQuota = openai => rawRequest(quotaPath, { providers: { openai } }, 200, null, "PUT");
  await saveQuota({ limitKind: "tokens", limitValue: 100 });
  for (const demo of [true, false]) {
    await request("/api/costs/usage", { provider: "openai", usage: { inputTokens: demo ? 60 : 20 }, metadata: { demo } }, 201);
  }
  const savedQuota = await saveQuota({ limitValue: 500 });
  assert.deepEqual((await request(quotaPath)).quotas.providers.openai, { limitKind: "tokens", limitValue: 500 });
  for (const [dashboard, tokens] of [[savedQuota.costs, 20], [await request("/api/costs"), 20], [await request("/api/costs?includeDemo=true"), 80]]) {
    assert.equal(dashboard.totals.tokens, tokens);
    assert.equal(dashboard.wallet.find(item => item.id === "openai").usedTokens, tokens);
  }
  const chatInput = { provider: "gemini", model: "fixture-b", text: "teste", activeJob: { id: 3, goal: "private-job" } };
  const chatPath = "/api/local/chat";
  const permit = async () => {
    const p = await rawRequest(chatPath + "/preview", chatInput);
    assert.doesNotMatch(p.content, /private-job/);
    return { gemini: p.id };
  };
  await rawRequest(chatPath, chatInput, 403);
  await rawRequest(chatPath, { ...chatInput, text: "alterado", approvals: await permit() }, 403);
  const authorized = { ...chatInput, approvals: await permit() };
  const reply = await rawRequest(chatPath, authorized);
  await rawRequest(chatPath, authorized, 403);
  assert.equal(reply.reply, "fixture reply fixture-b");
  assert.equal(reply.model, chatInput.model);
  assert.equal(reply.provider, chatInput.provider);
  await request("/api/local/chat", { ...chatInput, model: "unlisted" }, 502);
  await request("/api/local/chat", { ...chatInput, attachments: [{ name: "private" }] }, 400);
  const denied = await request("/api/local/chat", { ...chatInput, text: "sem acesso" }, 502);
  assert.match(denied.error, /Gemini .*fixture-b .*modelo indisponível/);
  assert.match((await request("/api/local/chat", { ...chatInput, model: "grok-fixture" }, 502)).error, /catálogo/);
  assert.match((await request("/api/local/chat", { provider: "local", text: "oi", attachments: [{ name: "teste.png" }] })).reply, /não processados/);
  const routed = { provider: "openrouter", model: "vendor/model", text: "olá" };
  assert.equal((await request("/api/local/chat", routed)).reply, "Resposta do proxy");
  const help = await request("/api/local/chat", { ...routed, text: "fixture-help" }, 502);
  assert.match(help.error, /CLI_HELP/);
  const grokChat = { provider: "grok", model: "grok-fixture", text: "olá" };
  assert.equal((await request("/api/local/chat", grokChat)).reply, "Grok fixture");
  for (const text of ["fixture-fail", "fixture-log"]) {
    const failure = await request(chatPath, { ...grokChat, text }, 502);
    assert.match(failure.error, /falha ao obter a resposta/);
    assert.doesNotMatch(failure.error, /diagnostic|stderr|stack/);
  }
  const review = await request("/api/jobs", { goal: "Revisar evidências", mode: "analyze", policyLevel: "read" }, 201);
  const route = '/api/jobs/' + review.job.id;
  const consent = { gemini: true, openrouter: true, grok: true };
  for (const context of [
    undefined, null, {}, [], { files: [], findings: [], attempted: [] },
    { findings: ["  ", "Not provided"] }, { attempted: [false] },
    { files: "app.js" }, { files: ["missing-file.js", ".env", "../outside"] },
    { files: ["app.js"], includeFileEvidence: false },
    { findings: ["Memoria persistente (nota #1) considerada: texto"] }
  ]) {
    for (const action of ["preview", "run"]) {
      const blocked = await request(route + "/analysts/" + action, { consent, context }, 400);
      assert.match(blocked.error, /arquivo legível|lista de textos/);
    }
  }
  const untouched = await request(route);
  assert.equal(untouched.job.status, review.job.status);
  assert.equal(untouched.artifacts.length, 0);
  assert.ok(!untouched.events.some(event => event.type.startsWith("analyst")));
  for (const context of [{ files: ["app.js"] }, { findings: ["Falha observada"] }, { attempted: ["Reiniciei o servidor"] }]) {
    const preview = await request(route + "/analysts/preview", { context });
    assert.deepEqual(preview.context, { files: [], findings: [], attempted: [], ...context });
  }
  const context = { files: ["app.js"], findings: ["A tela está vazia"], attempted: ["Atualizei a página"] };
  const preview = await request(route + "/analysts/preview", { context });
  assert.equal((await request(route)).artifacts.length, 0);
  const send = route + "/analysts/run";
  const council = { consent: { gemini: true }, context };
  await rawRequest(send, council, 403);
  await rawRequest(send, { ...council, approvals: await permit() }, 403);
  const grants = (await rawRequest(route + "/analysts/preview", { consent: { gemini: true, grok: true }, context })).previews;
  assert.equal(grants.length, 2);
  for (const p of grants) assert.ok(!p.content.includes(process.cwd()));
  await rawRequest(chatPath, { ...chatInput, approvals: { gemini: grants.find(p => p.destination === "gemini").id } }, 403);
  await rawRequest(send, { ...council, approvals: { gemini: grants.find(p => p.destination === "grok").id } }, 403);
  assert.equal((await request(route)).artifacts.length, 0);
  assert.match(preview.brief, /fields: findings, risks/);
  const result = await request(route + "/analysts/run", { consent, context: { ...context, constraints: [] } });
  assert.equal(result.job.status, "done");
  assert.deepEqual(result.analysts.find(a => a.name === "openrouter").response.findings, ["router"]);
  assert.equal(result.brief, preview.brief);
  assert.deepEqual(result.analysts.find(a => a.name === "grok").response.findings, ["Grok JSON"]);
  assert.deepEqual(result.context, context);
  const stored = await request(route);
  assert.deepEqual(stored.job.metadata.context, context);
  assert.deepEqual(stored.artifacts.find(item => item.kind === "evidence-brief").metadata.context, context);
  const claudeJob = async goal => (await request("/api/jobs", { goal, mode: "analyze", policyLevel: "read" }, 201)).job;
  const claudePath = "/api/jobs/" + (await claudeJob("Claude leitura")).id + "/analysts/run";
  const payload = { consent: { claude: true }, context, synthesize: true };
  const permission = "/api/council/claude-consent";
  assert.equal((await request("/api/status")).claudeConsent.enabled, false);
  await request(claudePath, payload, 400);
  await request(permission, { enabled: "yes" }, 400);
  assert.ok((await request(permission, { enabled: true })).recordedAt);
  const accepted = await request(claudePath, payload);
  assert.ok(accepted.debate.artifact.metadata.sources.includes("claude"));
  const metric = accepted.events.filter(event => event.type === "claude.measurement").at(-1).data;
  assert.equal(metric.outcome, "success");
  assert.ok(metric.durationMs >= 0 && metric.usage.input_tokens === 50);
  const costs = await request("/api/costs");
  const claudeRows = costs.byModel.filter(row => row.label.startsWith("claude · "));
  assert.deepEqual(claudeRows.map(row => [row.label, row.tokens, row.estimatedCostUsd]),
    [["claude · claude-alpha", 50, 0.1], ["claude · claude-beta", 12, 0.02]]);
  const wallet = costs.wallet.find(item => item.id === "claude");
  assert.equal(wallet.usedTokens, 62);
  assert.equal(wallet.usedUsd, 0.12);
  const failed = await request("/api/jobs/" + (await claudeJob("fixture-claude-fail")).id + "/analysts/run", payload);
  assert.equal(failed.events.filter(event => event.type === "claude.measurement").at(-1).data.outcome, "failure");
  await request(permission, { enabled: false });
  await request("/api/jobs/" + (await claudeJob("Revogado")).id + "/analysts/run", payload, 400);
  const hanging = await claudeJob("fixture-stale");
  const ongoing = request("/api/jobs/" + hanging.id + "/analysts/run", {
    context: { findings: ["O analista deixou de responder."] }, consent: { gemini: true, grok: true }
  });
  let live;
  for (let i = 0; i < 80; i++) {
    const jobs = (await request("/api/jobs")).jobs;
    live = jobs.find(job => job.id === hanging.id);
    if (live.stale) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(live.stale && live.hasActiveProcess);
  const pid = live.activeProcesses[0].pid;
  assert.equal(live.activeProcesses[0].name, "gemini");
  assert.doesNotThrow(() => process.kill(pid, 0));
  assert.equal((await request("/api/jobs/cancel-stale", { jobIds: [] })).count, 0);
  const stopped = await request("/api/jobs/cancel-stale", { jobIds: [hanging.id] });
  assert.equal(stopped.outcomes.find(item => item.pid === pid).status, "terminated");
  assert.equal(stopped.count, 1);
  assert.equal(stopped.processes.length, 0);
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  const ended = await ongoing;
  assert.equal(ended.job.status, "cancelled");
  assert.ok(!ended.events.some(event => event.type === "analyst.started" && event.data.name === "grok"));
  assert.equal((await request("/api/jobs")).processes.length, 0);
  assert.equal((await request("/api/jobs/cancel-stale", {})).count, 0);
  const { projects } = await request("/api/projects");
  const fusion = projects.find(project => project.accountId === "fusion");
  const claro = projects.find(project => project.accountId === "claro");
  const pessoal = projects.find(project => project.accountId === "pessoal");
  const scopedJob = async project => {
    await request("/api/memories", { content: project.login, kind: "project" }, 201, project);
    const { job } = await request("/api/jobs", { goal: project.login, mode: "analyze" }, 201, project);
    assert.equal(job.workspace, project.workspace);
    await request("/api/jobs/" + job.id + "/screen-evidence", { confirmed: true, summary: project.login }, 201, project);
    return job;
  };
  const [first, second] = await Promise.all([scopedJob(fusion), scopedJob(claro)]);
  for (const [project, own, other] of [[fusion, first, second], [claro, second, first]]) {
    assert.deepEqual((await request("/api/jobs", null, 200, project)).jobs.map(j => j.id), [own.id]);
    assert.deepEqual((await request("/api/memories", null, 200, project)).memories.map(m => m.content), [project.login]);
    const detail = await request("/api/jobs/" + own.id, null, 200, project);
    assert.ok(detail.artifacts[0].content.includes(project.login));
    for (const suffix of ["", "/events"]) await request("/api/jobs/" + other.id + suffix, null, 404, project);
    assert.ok(!JSON.stringify(await request("/api/status", null, 200, project)).includes(other.goal));
    await request("/api/jobs", null, 403, { ...project, login: "invalid" });
  }
  await request(`/api/github/issues?project=${pessoal.id}`, null, 503);
  assert.equal((await request(`/api/github/issues?project=${fusion.id}`)).status.login, "fixture-fusion");
  assert.equal((await request(`/api/github/issues?project=${claro.id}`)).status.login, "fixture-claro");
  await request("/api/github/issues/7/import-task", {}, 400);
  const a = await request("/api/github/issues/7/import-task", { projectId: fusion.id }, 201);
  const duplicate = await request("/api/github/issues/7/import-task", { projectId: fusion.id });
  assert.equal(a.task.id, duplicate.task.id);
  const b = await request("/api/github/issues/7/import-task", { projectId: claro.id }, 201);
  assert.notEqual(a.task.id, b.task.id);
  const next = await request("/api/github/issues/8/import-task", { projectId: fusion.id }, 201);
  await request(`/api/project-queue/${next.queue.id}`, { action: "up" });
  assert.equal((await request(`/api/project-queue?project=${fusion.id}`)).items[0].id, next.queue.id);
  assert.equal((await request(`/api/project-queue?project=${claro.id}`)).items.length, 1);
  await request(`/api/project-queue/${next.queue.id}`, { action: "pause" });
  await request(`/api/project-queue/${next.queue.id}`, { action: "develop" }, 409);
  await request(`/api/project-queue/${next.queue.id}`, { action: "resume" });
  const prepared = await request(`/api/project-queue/${a.queue.id}`, { action: "develop" }, 202);
  assert.equal(prepared.job.workspace, fusion.workspace);
  assert.equal(prepared.job.metadata.github.login, "fixture-fusion");
  assert.equal(prepared.job.status, "awaiting_confirm");
  assert.ok(prepared.job.goal.includes("Descricao completa da issue 7"));
  assert.equal((await request(`/api/project-queue/${a.queue.id}`, { action: "develop" })).job.id, prepared.job.id);
  await request(`/api/jobs/${prepared.job.id}/codex/implement`, { confirmed: false }, 400, fusion);
  assert.equal((await request(`/api/jobs/${prepared.job.id}`, null, 200, fusion)).job.status, "awaiting_confirm");
  await request("/api/github/issues/8/state", { projectId: fusion.id, state: "closed", confirmed: "false" }, 403);
  await request("/api/github/issues/8/state", { projectId: fusion.id, state: "closed", confirmed: true });
  await request(`/api/project-queue/${next.queue.id}`, { action: "develop" }, 409);
  const external = (await request("/api/codex/activity")).external;
  assert.equal(external.threads[0].title, "Evolucao externa do Codex");
  assert.equal(external.liveStatusAvailable, false);
  const chat = await request("/api/local/chat", { text: "Mostre o status dos trabalhos no Codex" });
  assert.ok(chat.reply.includes("tarefas externas"));
  for (const text of ["Adicione a issue 8 na fila de Claro/project", "Pause a issue 7 na fila de Claro/project",
    "Prepare a issue 7 de Claro/project", "guardar segredo", "crie uma task para a plataforma testar", "criar demanda teste",
    "cancelar demanda " + prepared.job.id, "desenvolva a task 1"]) {
    assert.match((await request(chatPath, { text, requestedBy: "voice" })).reply, /somente leitura/);
  }
  assert.equal((await request(`/api/project-queue?project=${claro.id}`)).items.length, 1);
  const imported = await request("/api/github/issues/8/import-task", { projectId: claro.id }, 201);
  const textPrepare = await request("/api/project-queue/" + imported.queue.id, { action: "develop" }, 202);
  assert.equal(textPrepare.job.status, "awaiting_confirm");
  assert.equal(textPrepare.job.metadata.github.login, "fixture-claro");
  console.log("Project HTTP integration passed: account routing, queues, preparation, confirmation and Codex history.");
} finally {
  child.kill();
  const force = setTimeout(() => child.kill("SIGKILL"), 3000);
  await closed;
  clearTimeout(force);
}
