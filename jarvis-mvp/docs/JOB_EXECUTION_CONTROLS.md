# Controles de execucao de jobs

Evolucao da gestao de demandas/execucoes no cockpit.

## Adicionado

- Filtro **Travadas** (running sem update ha > 10 min)
- Badge `Travada` / `Processo ativo` na lista
- Painel **Execucoes** com processos do supervisor + botao **Cancelar travadas**
- `GET /api/jobs` agora devolve `processes`, `staleCount` e flags `stale` / `hasActiveProcess`
- `POST /api/jobs/cancel-stale` cancela jobs running stale e mata o process tree

## Validacao

```bash
node scripts/verify-job-execution-ui.mjs
npm start
```

Abra Demandas → veja o painel Execucoes e o filtro Travadas.
