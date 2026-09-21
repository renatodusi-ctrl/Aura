# Projetos, contas GitHub e atividade do Codex

## Escopo

- Contexto > Codex consulta o historico externo do aplicativo/CLI, separado das demandas criadas na AURA. Permite buscar por tarefa ou projeto e carregar mais resultados.
- Demandas > GitHub separa contas, repositorios e filas locais. Cada item preserva conta, login, repositorio, issue, descricao, pasta, tarefa local e demanda de execucao.
- A fila permite adicionar, ordenar, pausar, retomar, retirar e preparar demandas. O executor pode ser Codex, Conselho ou Codex + Conselho.
- Preparar uma demanda nao inicia o executor. A confirmacao visual e as permissoes existentes continuam obrigatorias. Nao ha consumo automatico da fila.
- Fechar ou reabrir uma issue no GitHub exige confirmacao com repositorio e conta. Concluir uma demanda local nao fecha a issue automaticamente.

## Configuracao local

O arquivo `data/project-accounts.json` e local, ignorado pelo Git e nao deve conter tokens. As raizes precisam estar dentro de `AURA_LOCAL_READ_ROOTS`.

Exemplo, substituindo os caminhos e logins pelos valores do computador:

```json
{
  "accounts": [
    { "id": "pessoal", "label": "Pessoal", "login": "login-pessoal", "root": "C:/Projetos/Pessoal/Aura", "onlyRepo": "login-pessoal/Aura" },
    { "id": "fusion", "label": "Fusion", "login": "login-fusion", "root": "C:/Projetos/Fusion" },
    { "id": "claro", "label": "Claro", "login": "login-claro", "root": "C:/Projetos/Claro" }
  ]
}
```

Configuracao deste computador: Pessoal usa `renatodusi-ctrl`, apenas AURA; Fusion usa `rdusi01`; Claro usa `rdusiclaro`. A conta pessoal permanece pendente ate sua autenticacao explicita.

O servidor solicita ao `gh` a credencial do login selecionado e confirma sua identidade pela API do GitHub. Nao troca a conta global ativa e nao tenta outro login quando a conta selecionada esta indisponivel. A credencial nao vai para o navegador, os prompts ou o banco; para executar uma demanda, e passada somente no ambiente do subprocesso selecionado. Isso e roteamento de autenticacao, nao um isolamento de sistema operacional entre empresas.

O botao Atualizar refaz o catalogo. Pastas Git sao identificadas pelo `origin` HTTPS/SSH padrao do github.com; aliases SSH personalizados nao sao resolvidos. Copias e worktrees sao pastas de projeto distintas, mesmo quando apontam para o mesmo repositorio. A busca para no repositorio, ignora links simbolicos e tem limite de profundidade 5 e 3.000 pastas visitadas; resultados parciais sao sinalizados.

## Voz e texto

Gemini Live e OpenAI Realtime recebem a ferramenta `aura_project_queue` para consultar projetos/issues/filas, adicionar uma issue, reordenar, pausar, retomar, retirar e preparar uma demanda. A ferramenta deve selecionar identificadores retornados pelo catalogo, nunca inventar o projeto. Ela nao aprova execucao nem altera o estado da issue no GitHub.

O chat local aceita comandos diretos com projeto inequivoco, por exemplo:

- `Adicione a issue 7 na fila de empresa/repositorio`
- `Pause a issue 7 na fila de empresa/repositorio`
- `Retome a issue 7 na fila de empresa/repositorio`
- `Mova a issue 7 para cima na fila de empresa/repositorio`
- `Prepare a issue 7 de empresa/repositorio`
- `Mostre o status dos trabalhos no Codex`

Nomes ambiguos exigem especificar a pasta de projeto. O chat local tem reconhecimento de comandos limitado; pedidos abertos devem ser detalhados na interface ou tratados pelo canal de IA. Tasks antigas importadas somente por titulo nao recebem uma origem presumida; importar novamente pela aba GitHub cria o vinculo explicito, preservando os registros antigos.

## Limites de observacao

A leitura do Codex usa apenas consultas do app-server: lista de tarefas e estado da ultima etapa. Ela nao retoma, cancela nem executa trabalhos no aplicativo. Uma conexao separada nao confirma o estado ao vivo do processo desktop; a tela e a voz devem apresentar o **ultimo estado registrado**, nunca afirmar que uma tarefa esta rodando apenas por esse historico.

O leitor aceita pastas nas raizes permitidas e worktrees cujo repositorio principal canonico pertence a essas raizes. Nao le mensagens completas, prompts ou arquivos de credenciais. Le ate 1.000 tarefas, busca a ultima etapa das 20 mais recentes e reutiliza o resultado por 30 segundos. Historicos inacessiveis e resultados parciais sao identificados. As demais tarefas podem aparecer sem estado recente consultado.

A consulta GitHub lista ate 30 itens por vez na interface, excluindo pull requests, e sinaliza quando pode haver mais. A importacao por numero consulta diretamente a issue. Filas e tarefas persistem no SQLite; fechar uma issue externamente e detectado ao preparar novamente a demanda.

## Verificacao

```sh
npm run verify:projects
npm run verify:project-http
npm run verify:cockpit
```

Os testes usam repositorios temporarios, banco isolado, CLIs substitutos e API GitHub simulada. Cobrem credenciais por conta, ausencia de fallback, origem da issue, duplicacao, ordenacao, pausa, preparacao sem execucao, confirmacao, chat local, leitura externa e worktrees. `node scripts/project-fixture.mjs` inicia uma instancia descartavel para E2E no browser; encerrar o processo remove seus dados. Nao conectar microfone nem provedores reais nessa instancia.
