import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "aura-verify-"));
const cwd = path.join(temp, "app");
const home = path.join(temp, "home");

try {
  // Copy source only. Never open the cockpit's .env, database or local exports.
  for (const dir of [cwd, home, path.join(cwd, "data"), path.join(cwd, "exports")]) {
    fs.mkdirSync(dir);
  }
  for (const entry of fs.readdirSync(root)) {
    if (!["assets", "docs", "scripts", "server", "package.json"].includes(entry)
        && !/^[\w.-]+\.(js|html|css|md)$/.test(entry)) continue;
    fs.cpSync(path.join(root, entry), path.join(cwd, entry), {
      recursive: true,
      filter: src => !fs.lstatSync(src).isSymbolicLink() && !path.basename(src).startsWith(".")
    });
  }

  const env = {
    PATH: process.env.PATH,
    HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
    TMPDIR: temp, TEMP: temp, TMP: temp,
    GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0"
  };
  for (const key of ["SystemRoot", "ComSpec", "PATHEXT", "ProgramFiles", "WINDIR"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  for (const name of ["CODEX", "GEMINI", "GROK", "CLAUDE", "OPENROUTER"]) {
    env[`AURA_${name}_BIN`] = path.join(temp, "disabled-" + name);
  }
  const { verifySteps } = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  for (const step of verifySteps) {
    const result = spawnSync(process.execPath, step.split(" "), { cwd, env, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error("Verification failed:", step);
      process.exitCode = result.status || 1;
      break;
    }
  }
} finally {
  try {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
  } catch (error) {
    console.error("Could not clean up verification workspace:", temp, error.code);
    process.exitCode ||= 1;
  }
}
