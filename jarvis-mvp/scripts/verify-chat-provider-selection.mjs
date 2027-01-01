import { claudeResult, readOnlyClaudeArgs } from "../server/claudeProtocol.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

process.env.AURA_ENABLE_EXTERNAL_CHAT = "0";
process.env.AURA_CHAT_MODELS_CODEX = "fixture-a,fixture-b";
process.env.AURA_CHAT_MODELS_GEMINI = "fixture-flash";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const adapter = await import(pathToFileURL(path.join(root, "server/chatProviderAdapter.js")).href);
const { chatModelOptions, chatProviderOptions, normalizeChatModel, normalizeChatProvider } = adapter;

assert.equal(normalizeChatProvider("gemini"), "gemini");
assert.equal(normalizeChatProvider("OpenRouter"), "openrouter");
assert.equal(normalizeChatProvider("unknown"), "local");
assert.equal(normalizeChatModel("codex", "fixture-b"), "fixture-b");
assert.throws(() => normalizeChatModel("codex", "missing-model"), /indisponível/);
assert.ok(chatModelOptions("gemini").some((item) => item.id === "fixture-flash"));

assert.equal(chatProviderOptions({codex: {available: true}}).find(item => item.id === "codex").available, false);
process.env.AURA_ENABLE_EXTERNAL_CHAT = "1";
assert.equal(chatProviderOptions().find(item => item.id === "codex").available, false);
const options = chatProviderOptions({
  gemini: { available: true, version: "gemini-test" },
  grok: { available: false, error: "missing key" },
  openrouter: { available: true, version: "openrouter-test" },
  codex: { available: true, version: "codex-test" }
});
assert.deepEqual(options.map((item) => item.id), ["local", "codex", "gemini", "grok", "openrouter"]);
assert.equal(options.find((item) => item.id === "grok").available, false);
assert.ok(options.find((item) => item.id === "codex").models.some((model) => model.id === "fixture-a"));

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
assert.match(html, /id="chat-provider-select"/);
assert.match(html, /id="chat-model-select"/);
assert.match(html, /Modelo da conversa escrita/);
assert.match(html, /Modelo da IA selecionada/);
assert.match(html, /<option value="codex">Codex<\/option>/);
assert.match(html, /<option value="gemini">Gemini<\/option>/);
assert.match(html, /<option value="grok">Grok<\/option>/);
assert.match(html, /<option value="openrouter">OpenRouter<\/option>/);

const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
assert.match(app, /chatProvider:\s*localStorage\.getItem/);
assert.match(app, /chatModels:\s*loadJsonSetting/);
assert.match(app, /provider:\s*state\.chatProvider/);
assert.match(app, /model:\s*selectedChatModel\(\)/);
assert.match(app, /renderChatProviderSelect/);
assert.match(app, /renderChatModelSelect/);
assert.match(app, /await refreshAll\(\);/);

console.log("verify-chat-provider-selection: ok");

assert.throws(() => readOnlyClaudeArgs("model with spaces"));
assert.equal(claudeResult({ exitCode: 0, stdout: "Usage: openrouter [command]" }).error, "CLI_HELP");
assert.equal(claudeResult({ exitCode: 2, stdout: '{"result":"no"}', stderr: "error" }).error, "CLI_EXIT");
assert.equal(claudeResult({ exitCode: 0, stdout: '{"result":"no","is_error":true}' }).error, "INVALID_RESULT");
assert.equal(claudeResult({ exitCode: 1, stdout: '{"type":"result","is_error":true,"result":"API Error: 401"}' }).error, "AUTH_401");

process.env.AURA_CHAT_MODELS_OPENROUTER = "org/model:free|Free,org/model:free, --bad, broken model";
assert.deepEqual(chatModelOptions("openrouter"), [{id: "org/model:free", label: "Free"}]);
