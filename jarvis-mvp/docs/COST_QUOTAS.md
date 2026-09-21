# Limites semanais de custo (Carteira de IAs)

Implementacao local da evolucao do Controle de Custos.

## O que foi adicionado

- `server/costQuotas.js` — quotas semanais por provedor (`openai`, `gemini`, `grok`, `openrouter`, `codex`)
- Persistencia em `data/cost-quotas.json` (criado ao salvar)
- `GET/PUT /api/costs/quotas`
- `GET /api/costs` agora inclui `wallet`, `quotas` e `weekWindow`
- UI: carteira com % do limite, alertas 80%/100%, badge de cobertura de medicao, editor de limites, tabela de preco por modelo
- `scripts/verify-cost-quotas.mjs`

## Como validar

```bash
cd jarvis-mvp
node scripts/verify-cost-quotas.mjs
npm start
```

Abra `http://127.0.0.1:5173` → **Controle de Custos**.

## Notas

- A carteira usa sempre a janela semanal local; filtros do painel afetam totais/tabelas abaixo.
- Limites sao locais (nao sincronizam com fatura OpenAI/Google/xAI).
- CLI sem usage continua como "Sem medicao" / "Sem preco", nunca $0 inventado.

## Fase C — Instrumentacao

- `server/costTelemetry.js` extrai usage de JSON de CLI quando existir.
- Conselho (`analystAdapter`) registra custo a cada resposta Gemini/Grok/OpenRouter.
- Codex ask/implement registram custo ao terminar.
- Sem usage parseavel: evento `cli-unmetered` (preco indisponivel), nao $0 falso.
