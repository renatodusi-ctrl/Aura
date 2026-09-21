export const projectQueueTool = {
  name: "aura_project_queue",
  description: "Consulta projetos mapeados, issues GitHub e filas separadas por conta. Pode adicionar issues, ordenar, pausar e preparar demandas, mas nunca executa alteracoes sem confirmacao visual. Use os identificadores retornados pelo catalogo e pela fila, sem inventar projetos.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["projects", "issues", "queue", "enqueue", "prepare", "pause", "resume", "up", "down", "remove"] },
      project_id: { type: "string", description: "Identificador do projeto retornado por projects." },
      executor: { type: "string", enum: ["codex", "council", "codex-council"], description: "Executor solicitado pelo usuario para preparar a demanda." },
      issue_number: { type: "integer", description: "Numero da issue para enqueue." },
      item_id: { type: "integer", description: "Identificador local do item da fila para preparar ou alterar sua ordem/estado." }
    },
    required: ["action"]
  }
};

export function geminiProjectQueueTool() {
  const parameters = JSON.parse(JSON.stringify(projectQueueTool.parameters));
  parameters.type = "OBJECT";
  for (const property of Object.values(parameters.properties)) property.type = property.type.toUpperCase();
  return { ...projectQueueTool, parameters };
}
