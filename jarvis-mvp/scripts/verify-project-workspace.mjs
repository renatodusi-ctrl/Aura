import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "aura-project-test-"));
const oldPath = process.env.PATH;
const oldFetch = globalThis.fetch;
try {
  fs.cpSync(path.resolve(import.meta.dirname, "../server"), path.join(temporary, "server"), { recursive: true });
  const root = path.join(temporary, "projects");
  const fusionRoot = path.join(root, "Fusion");
  const claroRoot = path.join(root, "Claro");
  const pessoalRoot = path.join(root, "Pessoal");
  const git = (args) => {
    const result = spawnSync("git", args, { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  for (const [directory, repo] of [[fusionRoot, "Fusion/project"], [claroRoot, "Claro/project"], [pessoalRoot, "Personal/Aura"]]) {
    fs.mkdirSync(directory, { recursive: true });
    git(["init", directory]);
    git(["-C", directory, "remote", "add", "origin", `https://github.com/${repo}.git`]);
  }
  const bin = path.join(temporary, "bin");
  fs.mkdirSync(bin);
  const fakeGh = path.join(bin, "fake-gh.mjs");
  fs.writeFileSync(fakeGh, `const args=process.argv.slice(2); if(args.join(' ').startsWith('auth token ')){const login=args[args.indexOf('--user')+1]; if(['fixture-fusion','fixture-claro'].includes(login)){console.log(login);process.exit(0);}}process.exit(1);`);
  if (process.platform === "win32") fs.writeFileSync(path.join(bin, "gh.cmd"), `@"${process.execPath}" "${fakeGh}" %*\r\n`);
  else fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${fakeGh}" "$@"\n`, { mode: 0o700 });
  process.env.PATH = `${bin}${path.delimiter}${oldPath}`;
  const { config, ensureRuntime } = await import(pathToFileURL(path.join(temporary, "server/config.js")));
  config.localReadRoots = [root];
  ensureRuntime();
  fs.writeFileSync(path.join(temporary, "data/project-accounts.json"), JSON.stringify({ accounts: [
    { id: "fusion", label: "Fusion", login: "fixture-fusion", root: fusionRoot },
    { id: "claro", label: "Claro", login: "fixture-claro", root: claroRoot },
    { id: "pessoal", label: "Pessoal", login: "fixture-personal", root: pessoalRoot, onlyRepo: "Personal/Aura" }
  ] }));
  const accounts = await import(pathToFileURL(path.join(temporary, "server/projectAccounts.js")));
  const github = await import(pathToFileURL(path.join(temporary, "server/githubAdapter.js")));
  const memory = await import(pathToFileURL(path.join(temporary, "server/memory.js")));
  memory.initMemory();
  const catalog = await accounts.projectCatalog();
  assert.equal(catalog.projects.length, 3);
  const fusion = catalog.projects.find(p => p.accountId === "fusion");
  const claro = catalog.projects.find(p => p.accountId === "claro");
  const pessoal = catalog.projects.find(p => p.accountId === "pessoal");
  assert.equal(catalog.accounts.find(a => a.id === "pessoal").configured, false);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    assert.ok(url.startsWith("https://api.github.com/"));
    assert.equal(options.redirect, "error");
    const login = options.headers.Authorization.replace("Bearer ", "");
    calls.push({ url, login, method: options.method || "GET" });
    if (url.endsWith("/user")) return { ok: true, json: async () => ({ login }) };
    assert.equal(login, url.includes("/Fusion/") ? "fixture-fusion" : "fixture-claro");
    if (url.endsWith("/project")) return { ok: true, json: async () => ({ permissions: { push: true } }) };
    const issue = { number: 7, title: "Implementar melhoria", body: "Descricao da demanda", state: options.method === "PATCH" ? "closed" : "open", html_url: "https://github.com/Fusion/project/issues/7" };
    return { ok: true, json: async () => url.includes("/issues?") ? [issue] : issue };
  };
  const first = await github.listGitHubIssues({ projectId: fusion.id });
  const second = await github.listGitHubIssues({ projectId: claro.id });
  assert.equal(first.status.login, "fixture-fusion");
  assert.equal(second.status.login, "fixture-claro");
  const before = calls.length;
  await assert.rejects(github.listGitHubIssues({ projectId: pessoal.id }), /Nenhuma outra conta/);
  assert.equal(calls.length, before, "Missing account must not fall back to active account");
  await assert.rejects(github.setGitHubIssueState(7, { projectId: fusion.id, state: "closed" }), /confirmacao/);
  await assert.rejects(github.setGitHubIssueState(7, { projectId: fusion.id, state: "closed", confirmed: "false" }), /confirmacao/);
  assert.equal(calls.some(c => c.method === "PATCH"), false);
  await github.setGitHubIssueState(7, { projectId: fusion.id, state: "closed", confirmed: true });
  assert.equal(calls.at(-1).login, "fixture-fusion");
  const env = await accounts.projectExecutionEnv(fusion.id);
  assert.equal(env.GH_TOKEN, "fixture-fusion");
  assert.equal(env.GITHUB_TOKEN, "");
  assert.equal(github.normalizeGitHubIssue({ url: "https://api.github.com/repos/Fusion/project/issues/7", html_url: "https://github.com/Fusion/project/issues/7" }).url, "https://github.com/Fusion/project/issues/7");
  const a = memory.enqueueProjectIssue(fusion, first.issues[0]);
  const duplicate = memory.enqueueProjectIssue(fusion, first.issues[0]);
  const b = memory.enqueueProjectIssue(claro, second.issues[0]);
  assert.equal(a.task.id, duplicate.task.id);
  assert.equal(duplicate.imported, false);
  assert.notEqual(a.task.id, b.task.id, "Same issue number in different projects must remain isolated");
  const next = memory.enqueueProjectIssue(fusion, { ...first.issues[0], number: 8 });
  memory.updateProjectQueue(next.queue.id, { action: "up" });
  assert.equal(memory.listProjectQueue(fusion.id)[0].id, next.queue.id);
  assert.equal(memory.listProjectQueue(claro.id).length, 1);
  memory.updateProjectQueue(a.queue.id, { action: "pause" });
  assert.equal(memory.projectQueueEntry(a.queue.id).state, "paused");
  memory.updateProjectQueue(a.queue.id, { action: "remove" });
  memory.updateProjectQueue(a.queue.id, { action: "resume" });
  assert.equal(memory.projectQueueEntry(a.queue.id).state, "queued");
  const job = memory.createJob({ goal: "Teste isolado", workspace: fusion.workspace, mode: "ask", policyLevel: "read", metadata: { task: { id: a.task.id } } });
  memory.updateProjectQueue(a.queue.id, { jobId: job.id });
  assert.throws(() => memory.updateProjectQueue(a.queue.id, { action: "pause" }), /andamento/);
  assert.throws(() => memory.updateProjectQueue(b.queue.id, { jobId: job.id }), /nao pertence/);
  assert.throws(() => memory.enqueueProjectIssue(fusion, { number: 9, state: "closed" }), /abertas/);
  assert.equal(memory.listProjectQueue(fusion.id).length, 2);
  const codex = await import(pathToFileURL(path.join(temporary, "server/codexActivity.js")));
  const worktree = path.join(temporary, "external-worktree");
  git(["-C", fusionRoot, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--allow-empty", "-m", "Fixture"]);
  git(["-C", fusionRoot, "worktree", "add", "--detach", worktree]);
  const linked = codex.scopedCodexThread({ id: "linked", cwd: worktree }, [fs.realpathSync(root)]);
  assert.equal(linked.projectWorkspace, fs.realpathSync(fusionRoot));
  assert.equal(codex.scopedCodexThread({ id: "outside", cwd: os.tmpdir() }, [fs.realpathSync(root)]), null);
  const methods = [];
  let closed = false;
  const activity = await codex.readExternalCodexActivity({ connect: () => ({
    async call(method) {
      methods.push(method);
      if (method === "initialize") return {};
      if (method === "thread/list") return { data: [{ id: "external", name: "Outro trabalho", cwd: fusion.workspace, updatedAt: 1700000000 }, { id: "outside", name: "Fora", cwd: os.tmpdir() }], nextCursor: null };
      if (method === "thread/turns/list") return { data: [{ status: "completed" }] };
      throw new Error("Unexpected write method");
    }, initialized() {}, async close() { closed = true; }
  }) });
  assert.equal(activity.threads.length, 1);
  assert.equal(activity.threads[0].status, "completed");
  assert.equal(activity.liveStatusAvailable, false);
  assert.equal(closed, true);
  assert.deepEqual(methods, ["initialize", "thread/list", "thread/turns/list"]);
  assert.equal(codex.storedTurnState({ status: "inProgress" }).runtimeConfirmed, false);
  assert.equal(accounts.pathWithin(fusionRoot, `${fusionRoot}-other`), false);
  assert.equal(accounts.pathWithin(fusionRoot, path.join(fusionRoot, "src")), true);
  console.log("Project accounts, issue queues, confirmation gates and external Codex activity passed.");
} finally {
  process.env.PATH = oldPath;
  globalThis.fetch = oldFetch;
  fs.rmSync(temporary, { recursive: true, force: true });
}
