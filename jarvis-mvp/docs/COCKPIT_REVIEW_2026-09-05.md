# Revisao do cockpit AURA - 2026-09-05

## Escopo e evidencias

Revisao visual e de codigo realizada pelo Codex sobre o commit `02136fb`, com a
aplicacao local em `http://127.0.0.1:5173/`. Esta avaliacao nao representa uma nova
rodada do Conselho de IAs. A revisao anterior do Conselho foi consultada como
contexto historico, nao como evidencia do comportamento atual.

Foram inspecionados o cockpit, a navegacao para custos, o retorno ao cockpit,
as dimensoes dos elementos e o comportamento responsivo em 1280 x 720,
1920 x 1080 e 390 x 844. Nao foram iniciadas chamadas de voz, execucoes de
demandas ou consultas pagas aos provedores. Nao houve erros ou avisos nos logs
do navegador consultados. Isso nao valida audio, execucao ou conexoes externas.

O mock antigo em `/Users/rdusi/Downloads/aura-cockpit-mock/` nao estava disponivel.
A referencia concreta desta rodada e a interface implementada.

## Diagnostico

A identidade da AURA ja existe, mas a distribuicao do espaco favorece titulos,
filtros e paineis permanentes. A conversa, as tarefas e as decisoes precisam
disputar o espaco que sobra. A direcao J.A.R.V.I.S. deve priorizar presenca,
contexto relevante e resposta clara a cada comando.

### 1. P1 - Conteudo principal cortado no desktop e no celular

- Em 1280 x 720, o painel de voz tem 466 px de altura, mas a moldura da conversa
  recebe apenas 67 px. A conversa interna exige pelo menos 100 px e e recortada.
- A fila recebe 220 px, mas a lista comeca abaixo do limite visivel do painel.
- As dez abas de contexto usam 208 px de um painel de 260 px, antes dos
  indicadores e das tarefas. Em 1920 x 1080, as tarefas ainda comecam fora da
  area visivel do painel, exigindo rolagem para aparecer.
- Em 390 x 844, a missao fica em uma coluna estreita e o formulario de mensagem
  comeca aproximadamente em y=2041 px. Nao houve overflow horizontal da pagina,
  mas ha uma quebra de composicao e de ordem de leitura.

Causas: grid de tres colunas, altura fixa da shell, subdivisoes com alturas
minimas e overflow interno; `.voice-panel` conserva `grid-column: 2` e
`grid-row: 4` no breakpoint mobile, criando trilhas implicitas.

Referencias: `styles.css:70`, `styles.css:566`, `styles.css:666`,
`styles.css:1598`, `styles.css:2441`, `styles.css:3131`.

### 2. P1 - Dashboard duplica provedores e confunde custo desconhecido com zero

Gemini/gemini e OpenRouter/openrouter aparecem em cards separados com os mesmos
tokens e valores. O conjunto de nomes e deduplicado antes de normalizar
maiusculas e minusculas. O total geral nao foi observado duplicado, mas a soma
visual dos cards repete consumo.

O Gemini mostra US$ 0,0000 mesmo com evento sem tabela de preco. Provedores sem
telemetria tambem mostram zero. A tela deve diferenciar custo estimado conhecido,
uso sem preco, ausencia de medicao e consumo efetivamente zero. Os eventos
visiveis desta amostra incluem `voice.demo` e `council.demo`; precisam de
identificacao e filtro para nao sugerirem faturamento real.

Referencias: `app.js:3916`, `app.js:4027`, `app.js:4057`.

### 3. P2 - A tela nao distingue claramente voz, trabalho e conexao

O topo informa execucao da demanda #3772, o nucleo exibe Standby e o Conselho
informa Codex executando. O estado do nucleo deriva do canal de voz, sem
representar a atividade das demandas. Os estados podem coexistir, mas os
rotulos atuais nao explicam essa diferenca.

A demanda selecionada e uma DEMO atualizada em 31/08, ainda apresentada como
rodando em 05/09. Esta revisao nao confirmou um processo executor ativo. Antes
de afirmar que a AURA esta trabalhando, verificar atividade recente e mostrar
ultima atualizacao, ou sinalizar estado nao confirmado apos reinicio.

Referencias: `app.js:675`, `app.js:5383`, `app.js:5402`.

### 4. P2 - Repeticao e mensagens tecnicas competem com a conversa

Proximo passo, Agora, Missao e Conselho repetem a mesma execucao. O Conselho
ocupa espaco mesmo sem consulta em andamento. Uma falha do OpenRouter mostra
o texto completo de ajuda do CLI; a missao exibe a frase tecnica "CTA
sincronizada com o estado Agora do cockpit".

O resumo da fila concatena numeros e rotulos sem separacao visual. Canceladas
sao contabilizadas como falhas, produzindo um indicador de 15 falhas na amostra
com diversas demandas canceladas. DEMOs e E2Es aparecem junto do trabalho real.

Referencias: `index.html:17`, `index.html:97`, `index.html:110`,
`app.js:1402`, `app.js:1712`, `app.js:1744`, `app.js:1990`.

### 5. P2 - Nucleo visual discreto e movimento sem informacao suficiente

O nucleo tem limite de 184 px mesmo no desktop amplo e baixo contraste em
standby. Ele parece um indicador secundario. A animacao usa o estado de voz
e ondas sinteticas; nao acompanha a amplitude real da fala nem os passos da
execucao. Deve ser tratado como representacao visual do assistente, nao como
visualizacao de uma rede neural interna real.

O carrossel do rodape deve ser preservado, conforme a preferencia do produto,
mas precisa pausar por teclado e respeitar movimento reduzido. Hoje a pausa
do ticker depende de hover; o nucleo ja consulta movimento reduzido.

Referencias: `styles.css:472`, `styles.css:718`, `app.js:5225`, `app.js:5253`.

## Proposta de experiencia

### Cockpit principal

- Cabecalho de uma linha com marca, projeto selecionado e estado explicito do
  microfone. Navegacao estavel: Cockpit, Demandas, Conselho, Custos e Ajustes.
- Centro amplo e sem moldura decorativa para a presenca da AURA, com nucleo
  entre 280 e 360 px em monitores amplos e dimensao ajustada ao espaco util.
- Conversa como conteudo principal, com ultima resposta legivel e compositor
  sempre acessivel. Aumentar o nucleo exige redistribuir o layout, nao apenas
  ampliar o canvas dentro do painel atual.
- Uma faixa contextual resume a demanda, o passo atual e a decisao necessaria.
  Aprovacoes aparecem quando ha uma acao concreta a confirmar.
- Detalhes, artefatos e progresso abrem em painel lateral redimensionavel, com
  opcao de ampliar. No mobile, usar uma vista dedicada em vez de tres colunas.
- O rodape mantem o carrossel compacto. Erros que exigem acao tambem ficam
  acessiveis em um indicador fixo, sem depender de esperar o ticker passar.

### Demandas e contexto

Demandas ganham uma vista ampla com lista ou quadro, busca, filtros compactos,
executor por tarefa e detalhes ao selecionar. Historico, canceladas e dados
de demonstracao ficam filtraveis. Arquivos, memoria, GitHub e atividade do
Codex abrem como contexto do projeto; Terminal e diagnosticos ficam em Ajustes.

### Conselho

Mostrar a sintese da AURA primeiro: recomendacao, divergencia relevante e
proxima acao. As contribuicoes individuais abrem sob demanda. Durante uma
consulta, indicar participantes e respostas recebidas a partir de eventos
reais, sem uma grade permanente de provedores ociosos no cockpit.

### Voz e presenca

Representar separadamente microfone desligado, aguardando "Aura", ouvindo,
respondendo e reconectando. Trabalho em andamento e um segundo estado,
acompanhado do passo real. Expor silenciar e encerrar a chamada com controles
claros. A animacao pode responder ao nivel de audio e a eventos de trabalho,
com custo de renderizacao limitado e sem prejudicar o audio.

Preservar a base escura, texto claro, ciano para interacao e dourado pontual
para identidade. Reservar vermelho para falhas acionaveis. Reduzir bordas e
caixas aninhadas. Usar icones familiares com nomes acessiveis nos controles.

### Custos

Uma linha por provedor, filtros de periodo e projeto, entrada/saida de tokens,
custo estimado conhecido e cobertura da medicao. Mostrar "Sem medicao" e
"Preco indisponivel" onde aplicavel. Evoluir depois para serie temporal e
detalhamento por demanda. Credencial configurada nao comprova uma conexao ativa
nem que o consumo do CLI esteja sendo medido.

## Ordem de implementacao e aceite

1. Corrigir layout responsivo e espaco util: em 1280 x 720 e 390 x 844, campo de
   comando acessivel na primeira tela; conversa sem recorte; nenhuma coluna
   implicita no mobile; decisoes sem sobreposicao. Na vista Demandas, mostrar
   itens de trabalho antes de exigir rolagem, nao apenas filtros.
2. Corrigir a apresentacao dos dados: um provedor por identificador normalizado;
   total consistente com valores conhecidos; desconhecido diferente de zero;
   canceladas separadas de falhas; DEMOs identificadas e filtraveis.
3. Introduzir navegacao e cockpit com foco na conversa: preservar texto digitado,
   selecao da demanda e sessao de voz ao mudar de aba. Custos continua no topo.
4. Ampliar a presenca da AURA: estados de voz e trabalho explicitos, nucleo
   dimensionado por modo e feedback associado a eventos reais. Validar durante
   fala prolongada, atualizacao de tarefas e abertura de paineis.
5. Refinar Conselho, resultados e movimento: sintese antes de detalhes, artefatos
   acionaveis, foco visivel, navegacao por teclado e ticker pausavel.

Validar as proximas alteracoes em 390 x 844, 900 x 800, 1280 x 720,
1440 x 900 e 1920 x 1080, incluindo estados vazio, executando, aguardando
aprovacao, falha e lista extensa. Essa matriz e um criterio futuro; apenas os
tres tamanhos descritos no escopo foram inspecionados nesta revisao.

Esta rodada altera somente este documento. Nenhuma mudanca de interface,
issue no GitHub, commit, push ou nova consulta ao Conselho foi realizada.
