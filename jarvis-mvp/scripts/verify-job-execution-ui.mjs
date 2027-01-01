import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { filterDemands, hasStaleProgress } = await import(pathToFileURL(path.join(root, "cockpitState.js")).href);

const now = Date.parse("2026-09-21T12:00:00Z");
const jobs = [
  { id: 1, goal: "ok running", status: "running", updatedAt: "2026-09-21T11:55:00Z" },
  { id: 2, goal: "stale running", status: "running", updatedAt: "2026-09-21T10:00:00Z" },
  { id: 3, goal: "demo job", status: "running", updatedAt: "2026-09-21T10:00:00Z", metadata: { demo: true } }
];

assert.equal(hasStaleProgress(jobs[1], now), true);
assert.equal(hasStaleProgress(jobs[0], now), false);
assert.equal(filterDemands(jobs, { status: "stale", now }).map((j) => j.id).join(","), "2");
assert.equal(filterDemands(jobs, { status: "stale", includeDemo: true, now }).map((j) => j.id).join(","), "2,3");
assert.equal(filterDemands(jobs, { status: "running", now }).length, 2);
console.log("verify-job-execution-ui: ok");

assert.equal(hasStaleProgress({status: "running", updatedAt: "2026-09-21 11:49:59"}, now), true);
