import { createHash, randomUUID } from "node:crypto";
import { scopeKey } from "./scope.js";

// Single-use, process-local previews. Only a digest of the displayed data is retained.
const previews = new Map();
const lifetime = 5 * 60_000;
function binding(channel, destination, payload) {
  return createHash("sha256").update(JSON.stringify([scopeKey(), channel, destination, payload])).digest("hex");
}

export function issuePreview(channel, destination, payload) {
  const now = Date.now();
  for (const [id, item] of previews) if (item.expires <= now) previews.delete(id);
  if (previews.size >= 256) previews.delete(previews.keys().next().value);
  const id = randomUUID();
  previews.set(id, { expires: now + lifetime, key: binding(channel, destination, payload) });
  return { destination, id };
}

export function requireApproval(channel, destination, payload, approvals) {
  const id = approvals?.[destination];
  const item = previews.get(id);
  previews.delete(id);
  if (!item || item.expires <= Date.now() || item.key !== binding(channel, destination, payload)) {
    throw Object.assign(new Error("Confira a prévia e autorize o envio para " + destination + " novamente."), { statusCode: 403 });
  }
}
