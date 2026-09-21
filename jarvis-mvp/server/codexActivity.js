import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { config } from "./config.js";
import { filteredToolEnv, prepareToolSpawn, spawnToolSync } from "./processTools.js";
import { pathWithin } from "./projectAccounts.js";
import { redactText } from "./redaction.js";

const READ_METHODS = new Set(["initialize", "thread/list", "thread/read", "thread/turns/list"]);
let cached, pending;

export function scopedCodexThread(thread, roots, workspaceCache = new Map()) {
  if (!thread?.cwd) return null;
  let cwd;
  try { cwd = fs.realpathSync(thread.cwd); } catch { return null; }
  let projectWorkspace = cwd;
  if (!roots.some(root => pathWithin(root, cwd))) {
    if (!workspaceCache.has(cwd)) {
      let linkedProject = null;
      try {
        // Linked worktrees can live outside the mapped root; trust only their canonical repository.
        if (fs.lstatSync(path.join(cwd, ".git")).isFile()) {
          const result = spawnToolSync("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8", timeout: 1500, maxBuffer: 4096, stdio: ["ignore", "pipe", "pipe"] });
          if (result.status === 0) {
            const common = fs.realpathSync(result.stdout.trim());
            const parent = path.dirname(common);
            if (path.basename(common) === ".git" && roots.some(root => pathWithin(root, parent))) linkedProject = parent;
          }
        }
      } catch { /* Unresolvable worktrees stay outside the permitted scope. */ }
      workspaceCache.set(cwd, linkedProject);
    }
    projectWorkspace = workspaceCache.get(cwd);
    if (!projectWorkspace) return null;
  }
  return {
    id: thread.id,
    title: redactText(thread.name || "Tarefa Codex sem titulo").slice(0, 240),
    workspace: cwd,
    projectWorkspace,
    project: path.basename(projectWorkspace),
    updatedAt: Number.isFinite(thread.updatedAt) ? new Date(thread.updatedAt * 1000).toISOString() : null,
    source: "codex-app-history",
    runtimeConfirmed: false,
    status: "unknown",
    statusLabel: "Execucao ao vivo nao confirmada"
  };
}

export function storedTurnState(turn) {
  const labels = { completed: "Ultima etapa concluida", interrupted: "Ultima etapa interrompida", failed: "Ultima etapa falhou", inProgress: "Etapa em andamento no ultimo registro" };
  return { status: turn?.status || "unknown", statusLabel: labels[turn?.status] || "Sem estado recente registrado", runtimeConfirmed: false };
}

export function codexReadConnection({ bin = process.env.AURA_CODEX_BIN || "codex", timeoutMs = 12000 } = {}) {
  const env = filteredToolEnv(process.env.CODEX_HOME ? { CODEX_HOME: process.env.CODEX_HOME } : {});
  const prepared = prepareToolSpawn(bin, ["app-server", "--stdio"], env);
  const child = spawn(prepared.command, prepared.args, { ...prepared.options, env, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  const requests = new Map();
  let counter = 0, buffer = "", bytes = 0, error = null;
  const fail = reason => { error = reason; for (const item of requests.values()) item.reject(reason); requests.clear(); };
  const timer = setTimeout(() => { fail(new Error("Consulta ao historico Codex excedeu o tempo limite.")); child.kill(); }, timeoutMs);
  const closed = new Promise(resolve => child.on("close", () => { clearTimeout(timer); fail(new Error("Conexao de leitura do Codex encerrada.")); resolve(); }));
  child.on("error", () => fail(new Error("Nao foi possivel iniciar a consulta ao Codex.")));
  child.stdin.on("error", () => fail(new Error("Canal de leitura do Codex indisponivel.")));
  child.stdout.on("data", chunk => {
    bytes += chunk.length;
    if (bytes > 16 * 1024 * 1024) { fail(new Error("Historico Codex excedeu o limite de leitura.")); child.kill(); return; }
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      const request = requests.get(message.id);
      if (!request) continue;
      requests.delete(message.id);
      if (message.error) request.reject(new Error("Metodo de leitura nao disponivel nesta versao do Codex."));
      else request.resolve(message.result);
    }
  });
  return {
    async call(method, params) {
      if (!READ_METHODS.has(method)) throw new Error("Somente consultas de leitura do Codex sao permitidas.");
      if (error) throw error;
      const id = ++counter;
      return new Promise((resolve, reject) => {
        requests.set(id, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
      });
    },
    initialized() { child.stdin.write(`${JSON.stringify({ method: "initialized" })}\n`); },
    async close() {
      clearTimeout(timer);
      child.stdin.end();
      child.kill();
      const force = setTimeout(() => child.kill("SIGKILL"), 1000);
      await closed;
      clearTimeout(force);
    }
  };
}

export async function readExternalCodexActivity({ refresh = false, connect = codexReadConnection } = {}) {
  if (connect === codexReadConnection) {
    if (!refresh && cached?.expiresAt > Date.now()) return cached.value;
    if (pending) return pending;
  }
  const load = async () => {
    const connection = connect();
    try {
      const roots = config.localReadRoots.flatMap(root => { try { return [fs.realpathSync(root)]; } catch { return []; } });
      await connection.call("initialize", { clientInfo: { name: "aura_activity", title: "AURA read-only project activity", version: "0.1.0" }, capabilities: { experimentalApi: true } });
      connection.initialized();
      const threads = [];
      const workspaceCache = new Map();
      let cursor = null;
      for (let page = 0; page < 10; page++) {
        const result = await connection.call("thread/list", { limit: 100, cursor, sortKey: "updated_at", sourceKinds: ["cli", "vscode", "exec", "appServer"], useStateDbOnly: true });
        for (const thread of result.data || []) {
          const scoped = scopedCodexThread(thread, roots, workspaceCache);
          if (scoped) threads.push(scoped);
        }
        cursor = result.nextCursor;
        if (!cursor) break;
      }
      let turnsAvailable = true;
      for (const thread of threads.slice(0, 20)) {
        try {
          const result = await connection.call("thread/turns/list", { threadId: thread.id, limit: 1, sortDirection: "desc", itemsView: "notLoaded" });
          Object.assign(thread, storedTurnState(result.data?.[0]));
        } catch { turnsAvailable = false; break; }
      }
      return { available: true, source: "codex-app-server", scope: "mapped-local-roots", checkedAt: new Date().toISOString(), liveStatusAvailable: false, turnsAvailable, truncated: Boolean(cursor), threads, note: "Historico local do aplicativo e CLI. O estado da ultima etapa nao confirma uma execucao ao vivo em outro processo." };
    } catch (error) {
      return { available: false, source: "codex-app-server", checkedAt: new Date().toISOString(), liveStatusAvailable: false, threads: [], error: redactText(error.message), note: "A leitura externa falhou. As demandas da AURA continuam separadas do historico do aplicativo." };
    } finally { await connection.close(); }
  };
  if (connect !== codexReadConnection) return load();
  pending = load().then(value => { cached = { value, expiresAt: Date.now() + 30000 }; return value; }).finally(() => { pending = null; });
  return pending;
}
