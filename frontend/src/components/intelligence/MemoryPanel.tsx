// Lo que SegurIA recuerda de sus consultas: consultar y borrar (uno o todo).
import { useRef, useState } from "react";
import { Alert, Badge, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import type { useResource } from "../../hooks/useResource";
import { ApiError } from "../../services/api";
import * as ai from "../../services/intelligenceService";
import ConfirmButton from "./ConfirmButton";
import LoadState from "./LoadState";
import { areaLabel } from "./labels";
import { formatDateTime } from "../../utils/format";

/** Resumen legible: nunca se vuelca `content.data`. */
function Summary({ content }: { content: ai.AgentMemory["content"] }) {
  if (content.statements?.length)
    return (
      <ul>
        {content.statements.map((statement, index) => (
          <li key={index}>{statement}</li>
        ))}
      </ul>
    );
  return (
    <span>
      {content.topics?.length
        ? `Temas: ${content.topics.join(", ")}`
        : "Sin resumen disponible."}
    </span>
  );
}

export default function MemoryPanel({
  memory,
}: {
  memory: ReturnType<typeof useResource<{ memories: ai.AgentMemory[] }>>;
}) {
  const action = useAction();
  const [done, setDone] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const memories = memory.data?.memories;

  const erase = (
    operation: (token: string) => Promise<void>,
    remaining: ai.AgentMemory[],
    message: string,
  ) => {
    setDone("");
    void action.run(operation, "No pudimos borrar lo guardado.", () => {
      memory.setData({ memories: remaining });
      setDone(message);
      title.current?.focus();
    });
  };

  const eraseOne = (item: ai.AgentMemory) =>
    erase(
      async (token) => {
        try {
          await ai.deleteMemory(token, item.id);
        } catch (error) {
          // 404: ya no existe, que es justo lo que se pidió.
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
      },
      (memories ?? []).filter((other) => other.id !== item.id),
      "Recuerdo borrado.",
    );

  return (
    <Card aria-labelledby="memory-title">
      <h2 id="memory-title" ref={title} tabIndex={-1}>
        Lo que SegurIA recuerda
      </h2>
      <p>
        Datos de contexto que SegurIA conserva de sus consultas para responderle
        mejor. Si revoca la autorización de IA, esta memoria también se borra.
      </p>
      <div role="status">{done && <p>{done}</p>}</div>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {!memories ? (
        <LoadState
          error={memory.error}
          label="Cargando memoria"
          onRetry={() => void memory.reload()}
        />
      ) : (
        <div className="ai-stack ai-memory">
          {memory.error && (
            <LoadState
              error={memory.error}
              label="Cargando memoria"
              onRetry={() => void memory.reload()}
            />
          )}
          {memories.length === 0 ? (
            <p>SegurIA no tiene nada guardado de sus consultas.</p>
          ) : (
            <>
              <ul className="ai-list" aria-label="Recuerdos guardados">
                {memories.map((item) => {
                  const agent = areaLabel(item.agent);
                  const date = formatDateTime(item.createdAt);
                  return (
                    <li key={item.id}>
                      <strong>{agent}</strong>
                      <Badge tone={item.valid ? "success" : "warning"}>
                        {item.valid ? "Vigente" : "Invalidada o vencida"}
                      </Badge>
                      <span className="ds-note">Guardada: {date}</span>
                      <Summary content={item.content} />
                      <ConfirmButton
                        label="Borrar"
                        ariaLabel={`Borrar recuerdo de ${agent} del ${date}`}
                        question="¿Borrar este recuerdo? No se puede deshacer."
                        confirmLabel="Confirmar borrado"
                        busy={action.busy}
                        onConfirm={() => eraseOne(item)}
                      />
                    </li>
                  );
                })}
              </ul>
              <ConfirmButton
                label="Borrar todo lo que SegurIA recuerda"
                question="¿Borrar todo lo que SegurIA recuerda? No se puede deshacer."
                confirmLabel="Confirmar borrado total"
                busy={action.busy}
                onConfirm={() =>
                  erase(ai.deleteAllMemories, [], "Se borró toda la memoria.")
                }
              />
            </>
          )}
        </div>
      )}
    </Card>
  );
}
