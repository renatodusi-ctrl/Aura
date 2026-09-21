# Evolucao do cockpit AURA - 2026-09-05

Implementacao da revisao registrada em `COCKPIT_REVIEW_2026-09-05.md`.
Esta rodada foi executada pelo Codex, sem uma nova consulta ao Conselho.

## Interface implementada

- Cockpit dedicado a presenca da AURA e conversa, com compositor acessivel na
  primeira tela. Nucleo de 360 px no desktop e composicao compacta no celular.
- Navegacao superior para Demandas, Conselho, Contexto, Custos e Ajustes.
  A troca de vista preserva o rascunho e nao recria a instancia de voz.
- Demandas e tarefas em area ampla; detalhes em painel lateral expansivel.
  A aba Execucao preserva plano, confirmacao visual e controles existentes.
- Busca nas demandas carregadas, canceladas separadas de falhas, demonstracoes
  filtraveis e escolha de executor por tarefa preservada durante atualizacoes.
- Conselho com sintese antes dos detalhes individuais. Diagnosticos tecnicos,
  terminal e configuracoes ficam fora da conversa principal.
- Estados separados para microfone e trabalho. Demandas em execucao sem
  atualizacao ha mais de dez minutos recebem um aviso, sem afirmar falha.
- Controle de silenciar o microfone. O carrossel inferior mantem a identidade
  existente, com pausa manual, pausa por foco e respeito a movimento reduzido.
- Icones Lucide locais, sem dependencia de CDN durante o uso. Regeneracao por
  `npm run build:icons`; licenca incluida em `assets/icons`.

## Medicao de custos

- Uma linha por IA, com identificador normalizado, tokens de entrada/saida e
  estimativa em USD. Ausencia de medicao e preco desconhecido nao aparecem como
  consumo zero. Valores parciais sao identificados.
- Filtros de periodo, projeto e demonstracoes aplicados a todos os totais,
  agrupamentos e series. O limite de eventos recentes nao limita os totais.
- Cobertura de precificacao e identificacao de demonstracoes. Barras monetarias
  representam apenas valores monetarios, nunca usam tokens como substituto.
- Respostas atrasadas de consultas nao sobrescrevem o filtro mais recente.

Os valores sao a telemetria registrada pela AURA, nao uma fatura consolidada das
contas externas. Uso sem instrumentacao do provedor continua sem medicao.
Projeto depende dos metadados do evento ou da demanda; caso contrario aparece
como Nao informado.

## Validacao

- `npm run verify`: suite completa aprovada em copia temporaria isolada, sem
  gravar fixtures no banco do operador.
- `npm run verify:cockpit`: testes de filtros, estados de voz, cancelamentos,
  normalizacao de provedores, precos ausentes/parciais e agregacao SQLite.
- Browser: navegacao, preservacao de rascunho, detalhes/artefatos, painel
  expansivel, sintese do conselho, custos e filtros de projeto/demonstracao.
- Instancia isolada: demanda aguardando confirmacao, falha, cancelamento,
  custos com e sem preco e fallback de voz sem chave. Nenhum executor real foi
  acionado; a aprovacao visual foi inspecionada, mas nao confirmada.
- Matriz responsiva com demanda aguardando aprovacao e mensagens de fallback:

| Viewport | Altura da conversa | Nucleo | Overflow horizontal |
| --- | --- | --- | --- |
| 390 x 844 | 311 px | 92 px | Nao |
| 900 x 800 | 264 px | 92 px | Nao |
| 1280 x 720 | 232 px | 360 px | Nao |
| 1440 x 900 | 412 px | 360 px | Nao |
| 1920 x 1080 | 592 px | 360 px | Nao |

O campo de mensagem ficou acima do rodape nos cinco tamanhos. O canvas foi
inspecionado visualmente e suas dimensoes medidas; nao houve leitura automatica
dos pixels. Nao foram observados erros nos logs de navegador consultados.

## Limites desta rodada

- `realtime.js` e o processamento de audio nao foram alterados. Uma chamada real
  prolongada, com microfone e troca de abas, ainda precisa de validacao humana.
- A representacao visual nao mostra uma rede neural interna real nem pretende
  medir a amplitude do audio; acompanha estados de interface.
- Historico e busca usam as demandas carregadas, nao uma pesquisa integral no
  banco. Paginacao e busca no servidor continuam como evolucao futura.
- Sem commit, push ou fechamento de issues nesta rodada.
