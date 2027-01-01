// openrouter code forwards arguments through a shell. Never place the brief in argv.
export function readOnlyClaudeArgs(model) {
  if (model && !/^[a-zA-Z0-9~][a-zA-Z0-9_./:~-]*$/.test(model)) {
    throw new Error("Identificador de modelo inválido.");
  }
  return ["--print", "--output-format", "json", "--tools", "", "--strict-mcp-config",
    "--disable-slash-commands", "--no-session-persistence", "--permission-mode", "dontAsk",
    "--setting-sources", "", ...(model ? ["--model", model] : [])];
}

export function claudeResult(result) {
  const text = result.stdout.trim();
  // The proxy writes startup messages to stdout before the CLI result.
  for (const line of [text, ...text.split(/\r?\n/).reverse()]) {
    try {
      const value = JSON.parse(line);
      if (value.is_error || value.error || value.type === "result" && result.exitCode !== 0) {
        if (/\b401\b|failed to authenticate/i.test(value.result || value.error)) {
          return { error: "AUTH_401", reply: "" };
        }
        break;
      }
      const reply = value.result ?? value.structured_output ?? (value.findings ? value : null);
      if (reply && result.exitCode === 0 && !result.timedOut) {
        return {
          reply: typeof reply === "string" ? reply.trim() : JSON.stringify(reply),
          usage: value.usage,
          model: value.model,
          modelUsage: value.modelUsage,
          costUsd: value.total_cost_usd
        };
      }
    } catch { /* Ignore non-JSON proxy diagnostics. */ }
  }
  const code = result.timedOut ? "TIMEOUT" : /usage:\s*(openrouter|claude)/i.test(text + result.stderr)
    ? "CLI_HELP" : result.exitCode !== 0 ? "CLI_EXIT" : "INVALID_RESULT";
  return { error: code, reply: "" };
}
