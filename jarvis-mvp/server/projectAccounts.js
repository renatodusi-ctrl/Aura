import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { config, DATA_DIR, ROOT_DIR } from "./config.js";
import { spawnToolSync, filteredToolEnv } from "./processTools.js";

const PROFILE_FILE = path.join(DATA_DIR, "project-accounts.json");
let catalogCache;
const credentialCache = new Map();

export function pathWithin(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

export function mappedAccounts() {
  if (!fs.existsSync(PROFILE_FILE)) return [];
  const raw = JSON.parse(fs.readFileSync(PROFILE_FILE, "utf8"));
  const roots = config.localReadRoots.map(root => fs.realpathSync(root));
  const ids = new Set();
  return raw.accounts.map(account => {
    if (!/^[a-z0-9-]+$/.test(account.id) || ids.has(account.id) || !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(account.login)) throw new Error("Invalid project account configuration.");
    ids.add(account.id);
    const root = fs.realpathSync(account.root);
    if (!roots.some(allowed => pathWithin(allowed, root))) throw new Error("Project account root is outside the allowed local roots.");
    return { id: account.id, label: String(account.label), login: account.login, root, onlyRepo: account.onlyRepo || null };
  });
}

export function defaultAccount() {
  return mappedAccounts().find(account => pathWithin(account.root, ROOT_DIR)) || null;
}

export function accountById(id) {
  const account = mappedAccounts().find(item => item.id === id);
  if (!account) throw Object.assign(new Error("Conta de projeto nao mapeada."), { statusCode: 403 });
  return account;
}

// Tokens stay in process memory; never fall back to the globally active account.
export function accountCredentials(account) {
  const cached = credentialCache.get(account.login);
  if (cached && cached.expiresAt > Date.now()) return cached;
  const result = spawnToolSync("gh", ["auth", "token", "--hostname", "github.com", "--user", account.login], {
    encoding: "utf8", timeout: 5000, maxBuffer: 16384, stdio: ["ignore", "pipe", "pipe"]
  });
  const token = result.status === 0 ? result.stdout.trim() : "";
  const value = { token, verified: false, expiresAt: Date.now() + 30000 };
  credentialCache.set(account.login, value);
  return value;
}

export function accountStatus(account) {
  const configured = Boolean(accountCredentials(account).token);
  return { id: account.id, label: account.label, login: account.login, configured, source: configured ? "gh-keyring-account" : "missing", error: configured ? null : "Conta GitHub ainda nao autenticada neste computador." };
}

export async function accountGitHubFetch(account, apiPath, options = {}) {
  const credentials = accountCredentials(account);
  if (!credentials.token) throw Object.assign(new Error(`Conta ${account.label} ainda nao autenticada. Nenhuma outra conta foi usada.`), { statusCode: 503 });
  const request = async (endpoint, requestOptions = {}) => {
    const response = await fetch(`https://api.github.com${endpoint}`, {
      ...requestOptions,
      headers: { Accept: "application/vnd.github+json", "Content-Type": "application/json", Authorization: `Bearer ${credentials.token}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "AURA-project-cockpit" },
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(`GitHub da conta ${account.label} recusou a consulta (${response.status}).`), { statusCode: response.status });
    return data;
  };
  if (!credentials.verified) {
    const identity = await request("/user");
    if (identity.login?.toLowerCase() !== account.login.toLowerCase()) throw Object.assign(new Error("A credencial nao corresponde a conta mapeada."), { statusCode: 403 });
    credentials.verified = true;
  }
  return request(apiPath, options);
}

export async function projectExecutionEnv(projectId) {
  const project = await projectById(projectId);
  const account = accountById(project.accountId);
  const credentials = accountCredentials(account);
  await accountGitHubFetch(account, `/repos/${project.repo}`);
  return { ...filteredToolEnv(), GH_TOKEN: credentials.token, GITHUB_TOKEN: "" };
}

function githubRemote(directory) {
  const result = spawnToolSync("git", ["-C", directory, "remote", "get-url", "origin"], { encoding: "utf8", timeout: 2000, maxBuffer: 16384, stdio: ["ignore", "pipe", "pipe"] });
  const match = result.stdout?.trim().match(/^(?:https:\/\/github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  return match ? `${match[1]}/${match[2]}` : null;
}

export async function projectCatalog({ refresh = false } = {}) {
  const accounts = mappedAccounts();
  const signature = JSON.stringify(accounts);
  if (!refresh && catalogCache?.signature === signature && catalogCache.expiresAt > Date.now()) return catalogCache.value;
  const projects = [];
  let visited = 0, truncated = false;
  for (const account of accounts) {
    const walk = async (directory, depth) => {
      if (visited++ >= 3000 || depth > 5) { truncated = true; return; }
      let entries;
      try { entries = await fs.promises.readdir(directory, { withFileTypes: true }); } catch { return; }
      if (entries.some(entry => entry.name === ".git")) {
        const repo = githubRemote(directory);
        if (account.onlyRepo && repo !== account.onlyRepo) return;
        const id = createHash("sha256").update(`${account.id}:${directory}`).digest("hex").slice(0, 24);
        projects.push({ id, accountId: account.id, accountLabel: account.label, login: account.login, name: path.relative(account.root, directory) || path.basename(directory), workspace: directory, repo });
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith(".") || ["node_modules", "vendor", "dist", "build", "data", "exports"].includes(entry.name)) continue;
        await walk(path.join(directory, entry.name), depth + 1);
      }
    };
    await walk(account.root, 0);
  }
  const value = { accounts: accounts.map(accountStatus), projects, truncated };
  catalogCache = { signature, value, expiresAt: Date.now() + 60000 };
  return value;
}

export async function projectById(id) {
  const project = (await projectCatalog()).projects.find(item => item.id === id);
  if (!project) throw Object.assign(new Error("Projeto nao mapeado."), { statusCode: 403 });
  const account = accountById(project.accountId);
  const realPath = fs.realpathSync(project.workspace);
  if (!pathWithin(account.root, realPath) || realPath !== project.workspace || githubRemote(realPath) !== project.repo) throw Object.assign(new Error("O projeto mudou. Atualize o mapeamento antes de continuar."), { statusCode: 409 });
  return project;
}
