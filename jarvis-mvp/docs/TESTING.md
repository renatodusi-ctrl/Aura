# Testing

Run `npm run verify` for the full isolated suite. It copies source files into a temporary folder, uses an empty home and SQLite database, and discards temporary reports on exit. Real provider credentials and the local .env are excluded. Standalone test scripts may use the current database.

## Static Verification

```powershell
scripts\verify.ps1
```

This checks JavaScript syntax with Node.

## Presence SLO

```powershell
npm run soak:presence
```

The presence soak starts AURA on a free local port, samples `/api/status` and `/api/now`, cancels a hanging local process, calculates p50/p95 latency, and writes `exports/presence-slo-report.json`.

The fast SLO gate also runs inside `npm run verify` with fewer samples. The P0 targets are:

- `/api/status` p95 <= 250 ms.
- `/api/now` p95 <= 250 ms.
- cancellation p95 <= 1500 ms.
- zero stuck local job processes after cancellation.
- zero inconsistent status/now snapshots.

## JARVIS Rubric Gate

```powershell
node scripts\verify-jarvis-rubric.mjs
```

The rubric gate scores AURA against six fixed scenarios: current-state briefing, Conselho briefing, decision/blocker/next-step intents, Conselho-to-implementation handoff, hanging-analysis cancellation and realtime status consistency.

The standalone command writes `exports/jarvis-rubric-report.json`. Read `score` for the current 0-10 score, `dimensions` for the weaker product areas and `blockers` for P0 regressions that stop the wave. `npm run verify` runs the short presence SLO first, then this gate, so reliability data is fresh.

## Manual Smoke Test

1. Run `scripts\run.ps1`.
2. Open `http://127.0.0.1:5173`.
3. Add a task.
4. Add a memory.
5. Send `bom dia` in the text composer.
6. Toggle routine on.
7. Try screen capture and stop it.
8. Open `/api/status` and confirm `voice.status` is `fallback`, `realtime`, or `configuration_error`; no API key may appear in the response.
9. Open `/api/voice/health` and confirm provider, model, voice, latency and fallback reason are visible.
10. Add either `OPENAI_API_KEY` with `VOICE_PROVIDER=openai` or `GEMINI_API_KEY` with `VOICE_PROVIDER=gemini` to `.env`.
11. Restart the server, click `Conectar voz`, allow microphone access in Chrome or Edge, say `Aura`, ask a short question, then say `ate logo Aura`.
12. Confirm the assistant speaks, returns to standby, and falls back to text with a clear reason if the provider rejects the session.
13. Keep `Silenciar narracao` active, move a demand to concluded, failed and cancelled states, and confirm AURA narrates at most two short sentences from the same next step shown in `Agora`.
14. Click `Silenciar narracao`, repeat a state change, and confirm no spoken narration is queued while the cockpit stays available.

## Advanced Voice Checklist

1. Start the cockpit with `VOICE_PROVIDER=gemini` or `VOICE_PROVIDER=openai` and connect voice.
2. Say `Aura, status das demandas` and confirm the `Voz` debug chips show capture and first-response latency.
3. While AURA is speaking, start talking again with `Aura, pare e resuma`; the current audio should stop and the next answer should be short.
4. Ask a longer exploratory question and confirm the turn-taking chip moves from `comando curto` to `conversa longa` or `conversa`.
5. Confirm AURA does not continue playing delayed audio after the interruption counter increments.
6. Say `ate logo Aura` and confirm the session returns to standby without overlapping speech.

## Future Automation

- Add Playwright smoke tests.
- Add API tests for task/memory CRUD.
- Add Realtime event fixture tests.

## Seletor de conversa escrita

A suíte sobe um provedor simulado, envia uma mensagem para o segundo modelo e
confere se o modelo selecionado, o texto de resposta e a separação da demanda
ativa foram preservados. Também cobre modelo desconhecido e anexos recusados.

A integração externa ainda está em validação. O servidor a mantém desligada por
padrão. Em ambiente de teste, a opção depende de `AURA_ENABLE_EXTERNAL_CHAT=1`,
de um CLI detectado e de uma lista explícita `AURA_CHAT_MODELS_<PROVEDOR>`
com IDs separados por vírgula. O ambiente simulado usa `fixture-a,fixture-b`.
A presença de um executável não confirma acesso aos modelos. Para o fluxo real
ainda faltam homologar contratos, permissões e autorização por destino.

Use `id|Rótulo` para identificar um modelo no catálogo. No OpenRouter o sufixo
`:free` faz parte do ID. Nos demais provedores o formato legado `id:Rótulo`
também é aceito. Se uma escolha salva sair do catálogo, o operador deve
selecionar outra antes de enviar. Os anexos do chat local são prévias locais.
Apenas metadados chegam ao servidor. O chat externo bloqueia anexos.
