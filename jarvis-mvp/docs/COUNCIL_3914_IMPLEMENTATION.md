# Implementacao da decisao do Conselho #3914 — 2026-09-17

## Escopo e evidencia revisada

A demanda original de 2026-08-31T16:19:31.269Z foi consultada em modo
somente leitura no SQLite local. O objetivo de reduzir interacao manual e
priorizar a presenca da AURA continua valido, considerando a evolucao do
cockpit registrada em `COCKPIT_EVOLUTION_2026-09-05.md`.

A sintese #4001 registra confianca media, 0 consensos por correspondencia
textual, 4 divergencias, 13 riscos e 28 itens nao verificados. Gemini e Grok
responderam em duas rodadas; OpenRouter falhou. Esses numeros descrevem os
artefatos, nao a validacao independente de cada afirmacao.

## Resolucao das divergencias para esta entrega

- **Evidence pack vazio / erro em context.files:** os briefs #3986 e #3989
  contem arquivos e trechos de codigo. `docs/JOBS.md` foi omitido por limite
  de evidencia, e outros arquivos sao excertos. O caminho atual passa
  `context.files` de `app.js` ao servidor e ao adaptador. Nao ha evidencia
  de que o defeito das demandas anteriores #3912/#3913 continue nesta rodada;
  portanto nao foi alterado o adaptador.
- **Remover custos/abas ou preservar acesso:** a evolucao de setembro ja
  separou conversa e superficies secundarias. O recorte escolhido reduz a
  densidade do Conselho com detalhes expansiveis, preservando o acesso a
  custos e a confirmacao visual existente.
- **Narracao automatica versus standby:** nao ha validacao de audio ao vivo
  para sustentar essa mudanca. Voz, wake word e narracao ficam fora deste
  recorte; nenhuma conclusao sobre latencia/custos reais foi inferida.
- **Memoria persistente e aprovacao automatica:** exigem decisoes distintas
  sobre continuidade e permissoes. Nao sao necessarias para corrigir a
  revisao do Conselho; a execucao continua exigindo confirmacao visual.
- **Briefing conciso versus evidencia completa:** confirmado no codigo que
  `councilBriefing.js` descartava itens depois do terceiro, enquanto `app.js`
  nem renderizava `unverified`. A entrega preserva todos os itens com suas
  fontes e exibe detalhes sob demanda, mantendo ate tres proximas acoes.

Assim, itens sem evidencia suficiente foram adiados explicitamente, sem
trata-los como resolvidos nem ampliar o escopo para voz, memoria ou custos.

## Arquivos alterados nesta entrega

- `app.js`: contador vindo do briefing, itens nao verificados, evidencias e
  plano recolhidos por padrao; abertura preservada por demanda/sintese nas
  atualizacoes. "Revisar plano" abre o proprio detalhe, sem selecionar outra
  copia oculta. "Ver artefatos" abre o inspector existente.
- `styles.css`: espacamento e affordance dos detalhes nativos acessiveis.
- `councilBriefing.js`: remove perda de evidencia depois do terceiro item e
  inclui contagem de nao verificados. Arquivo fora da lista provavel porque
  o corte ocorria neste modulo, antes de chegar ao renderer.
- `scripts/verify-council-briefing.mjs`: regressao de 4 divergencias e 28
  perguntas, incluindo o ultimo item, fontes e impacto. Fora da lista
  provavel para verificar o defeito de perda de evidencia.
- Este documento: registro de evidencia, decisoes e limites solicitado.

Alteracoes preexistentes foram preservadas. A copia inicial de `app.js` foi
mantida em `data/verification-3914/app.before.js` para distinguir este recorte
no arquivo que ja estava modificado. Nenhum commit ou push foi criado.

## Verificacao

- `node --check app.js`: passou.
- `node scripts/verify-council-briefing.mjs`: passou.
- `node scripts/verify-council-plan.mjs`: passou.
- `node scripts/verify-jobs-ui.mjs`: passou.
- `git diff --check`: passou.

- Regressao com a sintese real #4001, lida em modo somente leitura: preservados
  todos os 4 dissensos, 13 riscos e 28 itens nao verificados, incluindo o
  ultimo item de cada lista. Log: `data/verification-3914/actual-synthesis.log`.
- `npm run verify`: executado em copia isolada dentro do workspace;
  interrompido no `preverify` porque `verify-project-workspace.mjs:102`
  tenta criar um commit de fixture. Um guard de verificacao bloqueou essa
  acao para cumprir a instrucao de nao criar commits.
- `npm run verify --ignore-scripts`: verificacoes de sintaxe e 24 suites
  passaram (incluindo Codex, analistas, Conselho, voz, politica e UI); a
  execucao parou em `verify-job-smoke.mjs` com `listen EPERM`. O `preverify`
  nao esta incluido neste resultado.
- `npm run verify:cockpit`: passou separadamente na copia isolada.
- `node scripts/verify-jarvis-rubric.mjs`: nao passou, com bloqueador S5
  `noStuckProcesses`; o relatorio de soak esta ausente na copia isolada.
  `verify:project-http` e soak nao foram executados por exigirem a porta
  local bloqueada. Portanto nao se declara aprovacao integral da rubrica.

Os logs ficam em `data/verification-3914/`: `npm-verify.log`,
`npm-verify-main-bounded-tmp.log`, `verify-cockpit.log` e
`verify-jarvis-rubric.log`. As copias usam banco proprio, provedores isolados,
sem credenciais herdadas, e `TMPDIR` dentro do workspace. Uma primeira
tentativa da suite principal encontrou conflito CommonJS/ESM nas fixtures
temporarias por herdarem o `type: module` do projeto; a repeticao usou uma
fronteira de pacote somente no diretorio temporario, sem alterar os testes.

## Limites da validacao visual

A tentativa de iniciar uma instancia isolada dentro do workspace falhou com
`listen EPERM` em `127.0.0.1:5188`. O acesso do navegador a instancia existente
em `http://127.0.0.1:5173` tambem foi negado pela politica de permissoes do
navegador. Nao houve tentativa de contornar esses bloqueios.

O fluxo visual Conselho -> revisar evidencias -> revisar plano -> criar
implementacao -> confirmacao/execucao permanece pendente de validacao em um
ambiente que permita o navegador e a porta local. Os testes de modulo nao
substituem essa verificacao. Nao foi iniciada uma nova execucao real.

## Retomada: preservar a revisao no envio para execucao

A retomada encontrou as mudancas de briefing acima ja presentes, junto de
outras alteracoes locais, e as preservou. A demanda #3914 e os briefs #3986,
#3989 e a sintese #4001 foram novamente consultados em modo somente leitura.
O escopo permanece valido; o workspace historico da demanda nao foi usado
para executar comandos. Todo o trabalho ficou no workspace fixado atual.

A revisao independente encontrou uma lacuna no mesmo fluxo: o briefing
mostrava as divergencias e perguntas, mas `buildCouncilImplementationPlan`
nao as preservava. `implementationGoalFromPlan` enviava apenas a instrucao
generica de revisa-las. Uma reproducao anterior a correcao confirmou que o
texto de uma divergencia e de um item nao verificado estava ausente tanto
do plano quanto do objetivo enviado a execucao.

Arquivos alterados nesta retomada:

- `councilPlan.js`: inclui `review.dissent` e `review.unverified` no plano,
  com texto, fontes e motivo; inclui todos os textos e fontes no objetivo
  de execucao. As secoes identificam divergencias como nao aprovadas e
  itens nao verificados como dependentes de evidencia. Planos antigos sem
  `review` continuam aceitos. O arquivo esta fora da lista provavel porque
  a perda ocorre na montagem do plano/objetivo, antes de `app.js` envia-los.
- `scripts/verify-council-plan.mjs`: regressao da passagem de 4 divergencias
  e 28 itens, incluindo fontes, ultimo item, serializacao JSON, listas
  vazias e compatibilidade com planos antigos. Esta extensao do teste
  existente e necessaria para verificar a lacuna no envio.
- Este documento: evidencia, justificativa do recorte e limites atuais.

Verificacoes desta retomada:

- `node --check councilPlan.js && node --check app.js`: passou.
- `node scripts/verify-council-briefing.mjs`: passou.
- `node scripts/verify-council-plan.mjs`: passou.
- `node scripts/verify-jobs-ui.mjs`: passou.
- `git diff --check`: passou.
- Regressao com a sintese real #4001: todos os 4 dissensos, 13 riscos e 28
  itens nao verificados permanecem no briefing; os 4 dissensos e 28 itens
  chegam ao objetivo de execucao com fontes. O objetivo tem 9.790 caracteres;
  a revisao do caminho `app.js` -> servidor -> Codex nao encontrou corte.
  A politica `write` continua exigindo confirmacao visual. Evidencia:
  `data/verification-3914/handoff-regression.json`.

O `npm run verify` completo nao foi repetido: o hook `preverify` executa
`scripts/verify-project-workspace.mjs`, cuja linha 102 cria um commit de
fixture, contrariando a proibicao expressa desta execucao. Os resultados da
suite isolada descritos acima pertencem a tentativa anterior e nao sao uma
aprovacao integral desta retomada.

O acesso a aba existente `http://localhost:5173/` foi novamente rejeitado
pela politica de seguranca do navegador, com motivo de permissao negada
pelo usuario. Nao houve acesso por outra via. A validacao visual permanece
pendente; nenhuma nova demanda ou execucao real foi iniciada. Nenhum commit,
push ou comando de credenciais foi executado nesta retomada.
