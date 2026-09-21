import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { extractUsageFromCliOutput } = await import(pathToFileURL(path.join(root, "server/costTelemetry.js")).href);

const measured = extractUsageFromCliOutput(JSON.stringify({
  model: "grok-4",
  usage: { input_tokens: 120, output_tokens: 40 }
}));
assert.equal(measured.usage.textInputTokens, 120);
assert.equal(measured.usage.textOutputTokens, 40);
assert.equal(measured.model, "grok-4");

const empty = extractUsageFromCliOutput("hello from cli without usage");
assert.equal(empty.usage.rawInputTokens, 0);
assert.equal(empty.model, null);

const embedded = extractUsageFromCliOutput("note\n{\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":5}}\ntrail");
assert.equal(embedded.usage.textInputTokens, 10);
assert.equal(embedded.usage.textOutputTokens, 5);

console.log("verify-cost-telemetry: ok");
