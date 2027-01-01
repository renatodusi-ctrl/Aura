import { claudeResult, readOnlyClaudeArgs } from "./claudeProtocol.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { recordProviderRun } from "./costTelemetry.js";
import { envForAnalyst, filteredToolEnv, killProcessTree, prepareToolSpawn } from "./processTools.js";
import { redactText } from "./redaction.js";

const CHAT_TIMEOUT_MS = Number.parseInt(process.env.AURA_CHAT_PROVIDER_TIMEOUT_MS || "", 10) || 120000;
const CHAT_PROVIDERS = new Set(["local", "codex", "gemini", "grok", "openrouter"]);
export class ChatError extends Error {}

export function normalizeChatProvider(value = "local") {
  const provider = String(value || "local").trim().toLowerCase();
  return CHAT_PROVIDERS.has(provider) ? provider : "local";
}

export function chatModelOptions(provider) {
  const normalized = normalizeChatProvider(provider);
  return normalized === "local" ? [{ id: "local", label: "Local" }] : modelsFromEnv(normalized);
}

export function normalizeChatModel(provider, value = "") {
  const options = chatModelOptions(provider);
  const requested = String(value || "").trim();
  if (!options.some(item => item.id === requested)) throw new ChatError("Modelo indisponível no catálogo de " + provider + ". Escolha outro modelo.");
  return requested;
}

export function chatProviderOptions(providerStatus = {}) {
  return [
    { id: "local", label: "AURA local", available: true, detail: "Resposta local e comandos do cockpit", models: chatModelOptions("local") },
    chatOption("codex", "Codex", providerStatus.codex),
    chatOption("gemini", "Gemini", providerStatus.gemini),
    chatOption("grok", "Grok", providerStatus.grok),
    chatOption("openrouter", "OpenRouter", providerStatus.openrouter)
  ];
}

export async function runChatProvider({ provider, model, text, providerStatus = {} }) {
  const selected = normalizeChatProvider(provider);
  const selectedModel = normalizeChatModel(selected, model);
  if (selected === "local") {
    throw new Error("Local chat should be handled by localChat.");
  }

  const option = chatProviderOptions(providerStatus).find((item) => item.id === selected);
  if (option && option.available === false) {
    throw new ChatError(`${option.label} indisponivel para conversa escrita: ${option.detail || "provider nao configurado"}.`);
  }

  const prompt = buildChatPrompt({ provider: selected, model: selectedModel, text });
  const config = providerConfig(selected, prompt, selectedModel);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "aura-chat-"));
  let result;
  try {
    result = await runProviderCommand({ ...config, cwd });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
  const rawOutput = [result.stdout, result.stderr, result.lastMessage].filter(Boolean).join("\n").trim();
  const routed = selected === "openrouter" ? claudeResult(result) : null;
  if (routed?.error) throw new ChatError("OpenRouter · " + selectedModel + " falhou (" + routed.error + ").");
  const reply = routed?.reply ?? extractProviderReply(selected, result);

  try {
    recordProviderRun({
      provider: selected,
      keyLabel: config.label,
      model: selectedModel,
      source: `${config.label} chat`,
      operation: "chat.reply",
      outputText: routed ? JSON.stringify({ usage: routed.usage }) : result.stdout,
      billing: routed,
      metadata: {
        source: "written-chat",
        provider: selected,
        model: selectedModel
      }
    });
  } catch {
    // Cost telemetry must not break written chat.
  }

  const target = config.label + " · " + selectedModel;
  if (result.timedOut) throw new ChatError(target + " excedeu o tempo de resposta.");
  if (result.exitCode !== 0 || !reply || /^usage:\s*(grok|codex|gemini)\b/im.test(reply)) {
    const reason = /model.{0,50}(not found|unavailable|unsupported|not available|denied|does not exist)|unknown model/i.test(rawOutput)
      ? "modelo indisponível" : /401|authentication|unauthorized/i.test(rawOutput)
        ? "falha de autenticação" : "falha ao obter a resposta";
    throw new ChatError(target + " · " + reason + ". Nenhum outro provedor foi acionado.");
  }

  return {
    provider: selected,
    providerLabel: config.label,
    model: selectedModel,
    reply: redactText(reply),
    exitCode: result.exitCode,
    timedOut: result.timedOut
  };
}

function chatOption(id, label, status = {}) {
  const enabled = process.env.AURA_ENABLE_EXTERNAL_CHAT === "1";
  const models = chatModelOptions(id);
  const available = enabled && status.available === true && models.length > 0;
  return {
    id,
    label,
    available,
    models,
    detail: available
      ? status?.version || status?.note || "Disponivel"
      : !enabled ? "Chat externo desativado" : !models.length ? "Sem modelos configurados" : "Indisponível"
  };
}

function providerConfig(provider, prompt, model) {
  if (provider === "codex") {
    const outputPath = path.join(os.tmpdir(), `aura-chat-codex-${randomUUID()}.txt`);
    return {
      label: "Codex",
      bin: process.env.AURA_CODEX_BIN || "codex",
      args: [
        "exec",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "-c", "mcp_servers={}",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "-m",
        model,
        "--output-last-message",
        outputPath,
        "-"
      ],
      input: prompt,
      outputPath,
      env: {},
      model
    };
  }

  if (provider === "gemini") {
    return {
      label: "Gemini",
      bin: process.env.AURA_GEMINI_BIN || "gemini",
      args: ["-m", model, "-p", prompt, "--approval-mode", "plan", "--allowed-mcp-server-names", "aura-none", "--extensions", "none", "--output-format", "json"],
      env: envForAnalyst("gemini"),
      model
    };
  }

  if (provider === "grok") {
    const promptFile = writePromptFile("grok", prompt);
    return {
      label: "Grok",
      bin: process.env.AURA_GROK_BIN || "grok",
      args: [
        "--prompt-file",
        promptFile,
        "--no-alt-screen",
        "--tools", "",
        "--permission-mode", "dontAsk",
        "--disable-web-search",
        "--no-subagents",
        "--model",
        model,
        "--output-format",
        "json",
        "--max-turns",
        process.env.AURA_GROK_MAX_TURNS || "8"
      ],
      promptFile,
      env: envForAnalyst("grok"),
      model
    };
  }

  if (provider === "openrouter") {
    return {
      label: "OpenRouter",
      bin: process.env.AURA_OPENROUTER_BIN || "openrouter",
      args: ["code", ...readOnlyClaudeArgs(model)],
      input: prompt,
      env: envForAnalyst("openrouter"),
      model
    };
  }

  throw new Error(`Provider de conversa desconhecido: ${provider}.`);
}

export function buildChatPrompt({ provider, model, text }) {
  const lines = [
    "Voce e AURA, um assistente pessoal local inspirado no JARVIS.",
    "Responda em portugues brasileiro natural, objetivo e util.",
    "Esta e uma conversa escrita; nao execute alteracoes em arquivos, GitHub ou terminal.",
    "Se o usuario pedir uma acao operacional, explique o proximo passo e recomende criar uma demanda no cockpit.",
    `Provider selecionado: ${provider}.`,
    `Modelo selecionado: ${model}.`,
    ""
  ];
  lines.push("Mensagem do usuario:", redactText(text));
  return lines.join("\n");
}

function modelsFromEnv(provider) {
  const envName = `AURA_CHAT_MODELS_${provider.toUpperCase()}`;
  const raw = String(process.env[envName] || "").trim();
  if (!raw) {
    return [];
  }
  const seen = new Set();
  return raw.split(/[;,]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      // OpenRouter uses suffixes such as :free as part of the model ID.
      const [id, label] = entry.split(provider === "openrouter" ? /\s*\|\s*/ : /[:|]/, 2).map(part => part.trim());
      return { id, label: label || id };
    })
    .filter(({ id }) => {
      if (!/^[a-zA-Z0-9~][a-zA-Z0-9_./:~-]*$/.test(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}

function runProviderCommand(config) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let child;
    let settled = false;
    const timeoutMs = CHAT_TIMEOUT_MS;

    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      cleanupConfigFiles(config);
      resolve(result);
    };

    const timeout = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
      finish({
        exitCode: null,
        signal: "SIGTERM",
        timedOut,
        stdout,
        stderr: stderr || `${config.label} nao respondeu em ${timeoutMs}ms.`,
        lastMessage: readOptionalFile(config.outputPath)
      });
    }, timeoutMs);

    try {
      const env = filteredToolEnv(config.env || {});
      const prepared = prepareToolSpawn(config.bin, config.args, env);
      child = spawn(prepared.command, prepared.args, {
        cwd: config.cwd,
        env,
        ...prepared.options,
        detached: process.platform !== "win32",
        windowsHide: true
      });
      child.stdin?.on("error", () => { /* early CLI exit is handled on close */ });
      if (config.input) {
        child.stdin?.end(config.input);
      } else {
        child.stdin?.end();
      }
      child.stdout?.on("data", (chunk) => { stdout += chunk.toString(); });
      child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
      child.on("error", (error) => {
        stderr += error.message;
      });
      child.on("close", (exitCode, signal) => {
        finish({
          exitCode,
          signal,
          timedOut,
          stdout,
          stderr,
          lastMessage: readOptionalFile(config.outputPath)
        });
      });
    } catch (error) {
      finish({
        exitCode: null,
        signal: null,
        timedOut,
        stdout,
        stderr: error.message,
        lastMessage: readOptionalFile(config.outputPath)
      });
    }
  });
}

function extractProviderReply(provider, result) {
  // Never treat the CLI transcript or diagnostics as a model answer.
  if (provider === "codex") return result.lastMessage.trim();
  try {
    const value = JSON.parse(result.stdout);
    if (value.error || value.is_error) return "";
    const answer = provider === "gemini" ? value.response : value.text;
    return typeof answer === "string" ? answer.trim() : "";
  } catch {
    return "";
  }
}

function writePromptFile(prefix, prompt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `aura-${prefix}-chat-`));
  const file = path.join(dir, "prompt.txt");
  fs.writeFileSync(file, prompt, "utf8");
  return file;
}

function cleanupConfigFiles(config) {
  if (config.outputPath) {
    removeOptionalFile(config.outputPath);
  }
  if (config.promptFile) {
    const dir = path.dirname(config.promptFile);
    removeOptionalFile(config.promptFile);
    try {
      fs.rmdirSync(dir);
    } catch {
      // Best-effort cleanup.
    }
  }
}

function readOptionalFile(filePath) {
  if (!filePath) {
    return "";
  }
  try {
    return fs.readFileSync(filePath, "utf8").trim();
  } catch {
    return "";
  }
}

function removeOptionalFile(filePath) {
  if (!filePath) {
    return;
  }
  try {
    fs.unlinkSync(filePath);
  } catch {
    // Best-effort cleanup.
  }
}
