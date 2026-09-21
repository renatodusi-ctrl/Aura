# Orquestração do Conselho (multi-modelo)

## Fluxo
1. Operador abre uma demanda e escolhe analistas (Gemini / Grok / OpenRouter).
2. Botão **Selecionar disponíveis** marca só provedores detectados.
3. Rodadas 1–3: com 2+ rodadas o cliente envia `explicitMultiRound` e `operatorRequested` no `budget`.
4. Analistas respondem em paralelo; síntese aparece no card de decisão.
5. Codex só executa após confirmação explícita (não faz parte da consulta automática).

## Matriz de orquestração
A UI mostra fase por assento: `pronto`, `em analise`, `respondeu`, `falhou`, `indisponivel`.

Helpers puros: `server/councilOrchestration.js`
- `buildCouncilMatrix`
- `recommendedAnalystConsent`
- `operatorDebateBudget`

## Verificação
```bash
node scripts/verify-council-orchestration.mjs
```
