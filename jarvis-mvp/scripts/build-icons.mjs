import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "node_modules/lucide-static");
const target = path.join(root, "assets/icons");
const names = ["orbit", "list-checks", "messages-square", "folder", "chart-no-axes-combined", "settings-2", "refresh-cw", "sparkles", "paperclip", "mic", "mic-off", "volume-2", "volume-x", "maximize-2", "minimize-2", "x", "pause", "play", "arrow-up", "check", "undo-2"];
fs.mkdirSync(target, { recursive: true });
for (const name of names) fs.copyFileSync(path.join(source, "icons", `${name}.svg`), path.join(target, `${name}.svg`));
fs.copyFileSync(path.join(source, "LICENSE"), path.join(target, "LICENSE"));
console.log(`${names.length} Lucide icons copied for offline use.`);
