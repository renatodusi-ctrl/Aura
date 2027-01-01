import { AsyncLocalStorage } from "node:async_hooks";

const context = new AsyncLocalStorage();
export const currentProject = () => context.getStore();
export const withProject = (project, callback) => context.run(project, callback);

export function scopeKey(project = currentProject()) {
  return project ? JSON.stringify([project.accountId, project.login.toLowerCase(), project.id, project.repo]) : "local";
}
