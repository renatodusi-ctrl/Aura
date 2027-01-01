# Analyst Adapters

Gemini, Grok and OpenRouter are read-only external analysts for AURA jobs.

## Evidence Brief

All selected analysts receive the same evidence brief. It includes

- job id, objective, workspace, mode and policy;
- constraints;
- relevant files;
- bounded, redacted file evidence when requested;
- current findings;
- already attempted work;
- required response schema.

The required response schema is:

```json
{
  "findings": [],
  "risks": [],
  "open_questions": [],
  "recommendation": "",
  "confidence": "low"
}
```

`confidence` should be `low`, `medium` or `high`.

## Execution

```text
POST /api/jobs/:id/analysts/preview
POST /api/jobs/:id/analysts/run
```

Both routes accept a `context` object with string arrays `files`, `findings` and `attempted`. Missing fields default to empty arrays. Supply at least one readable project text file (up to 8 MiB), observation or attempted step. Paths outside the workspace, placeholders, suggested paths in `likelyFiles`, memory and screen supplements alone do not qualify. The cockpit lets the operator include supplements explicitly.

Invalid evidence returns HTTP 400 before execution, without writing an artifact or starting an analyst. Preview returns the normalized `context` and redacted `brief` locally. Run requires explicit consent, recalculates the brief from current files and saves the context in `job.metadata.context` and the evidence artifact metadata.

Example run payload

```json
{
  "consent": {
    "gemini": true,
    "grok": true,
    "openrouter": false
  },
  "context": {
    "constraints": ["Read-only analysis."],
    "files": ["server/analystAdapter.js"],
    "findings": [],
    "attempted": []
  }
}
```

Gemini runs with `--approval-mode plan`.

Grok runs with `--prompt-file`, `--no-alt-screen`, `--no-plan`, `--disable-web-search`, `--no-subagents`, `--output-format json`, `--json-schema` and `--max-turns` from `AURA_GROK_MAX_TURNS` or `8`.

OpenRouter runs through `openrouter code --print --output-format json (brief via stdin, tools disabled)`.

Before the real brief is dispatched, each selected analyst must pass a short JSON health-check. The adapter records the shared evidence brief, health-check events and each analyst response as job artifacts. Health-check failures open a short in-memory circuit breaker so AURA does not keep calling a provider that just failed. A successful Conselho run can then be synthesized into a `debate-synthesis` artifact for a visible recommendation.

## Safety

- Analyst jobs require `mode=analyze` and `policyLevel=read`.
- AURA requires explicit destination consent before sending the brief.
- Analysts are instructed not to edit files, run Git, create commits, push changes, install packages or execute destructive commands.
- Gemini, Grok and OpenRouter remain consultants. Codex is the only writer in the current architecture.
- Running analyst processes are tracked per job. `POST /api/jobs/:id/cancel` cancels active analyst processes and kills their child process tree before the job reaches `cancelled`.

## Optional Claude CLI

Use **Ativar Claude** in Conselho to opt in. A timestamped SQLite record persists the decision until revoked. The server also checks the selected destinations on each request. The consent toggle does not send a brief. Claude receives the brief over stdin from a temporary working directory with built-in tools, skills, configured MCP servers and session persistence disabled. The Council shows the latest outcome and duration. Inspect `claude.measurement` events for per-call metrics.
