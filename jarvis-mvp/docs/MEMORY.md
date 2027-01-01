# Memory

## Storage

SQLite database: `data/aura.sqlite`.

Tables:

- `memories`: local facts and notes.
- `tasks`: persistent task list.
- `tool_runs`: audit trail for local tools.

Short operational memory lives only in the Node.js process through `server/sessionMemory.js`.
It is not written to SQLite, clears on restart and is rehydrated only if a future explicit flow is created for that.

The short session keeps at most 12 timeline items:

- active demand id, mode, status and safe summary;
- latest Council decision and key risks;
- recent operator preference from text or voice;
- next safe action for `/api/now` and local voice/text continuity.

## Policy

Memory should be user-controlled. Store information when the user asks to remember it or when it clearly supports their personal workflow.

Operational session memory must be redacted before exposure. API keys, tokens, secrets, passwords and `.env` paths are replaced before the summary is returned by `/api/status`, `/api/now` or local chat.

Persistent memories are explicit and typed:

- `preference`: confirmed operator preferences that should survive restart.
- `project`: workspace or repository context the operator chose to keep.
- `decision`: decisions worth reusing later.
- `note`: general local note.

The cockpit lists persistent memories and lets the operator edit or delete them. `/api/now` returns a redacted `persistentMemory` summary, and Conselho evidence briefs cite confirmed memories when they influence analysis.

## Commands

Fallback examples:

- `guardar Rafael prefere respostas diretas`
- `guardar preferencia prefiro briefing executivo com proximas acoes`
- `guardar projeto Aura usa /Users/rdusi/Documents/Projetos/Pessoal/Aura`
- `lembrar comprar cafe`
- `tarefa revisar roadmap do AURA`

## Isolamento no cockpit

O seletor de conta e projeto abre um contexto por aba. A troca recarrega a página e encerra a sessão de voz. A API valida os cabeçalhos X-AURA-Project, X-AURA-Account e X-AURA-Login contra o catálogo local. A chave inclui conta, login, projeto e repositório. Sem cabeçalhos, a consulta usa apenas o contexto local.

Na primeira inicialização, demandas vinculadas à fila são associadas ao projeto de origem. Registros antigos sem vínculo verificável continuam locais. O bloqueio de escrita permanece único por pasta. O seletor separa contextos de um operador local e não substitui autenticação multiusuário.
