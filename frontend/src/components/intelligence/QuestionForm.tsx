// CoverageAI y ExclusionAI sobre una versión con cláusulas confirmadas.
import { useState, type FormEvent } from "react";
import { Alert, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import * as ai from "../../services/intelligenceService";
import AnswerResult from "./AnswerResult";
import TextArea from "./TextArea";

export default function QuestionForm({ target }: { target: ai.Target }) {
  const [kind, setKind] = useState<"coverage" | "exclusions">("coverage");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<ai.Answer | null>(null);
  const action = useAction();
  const max = kind === "coverage" ? 500 : 800;

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 5 || trimmed.length > max) {
      action.setError(`Escriba una pregunta de 5 a ${max} caracteres.`);
      return;
    }
    setAnswer(null);
    void action.run(
      (token) => ai.askQuestion(token, kind, { ...target, question: trimmed }),
      "No pudimos responder su consulta.",
      setAnswer,
    );
  }

  return (
    <Card aria-labelledby="ai-question-title">
      <h2 id="ai-question-title">Consultar cobertura o exclusiones</h2>
      <form className="ai-stack" onSubmit={submit} noValidate>
        <div className="ds-field">
          <label htmlFor="ai-question-kind">Tipo de consulta</label>
          <select
            id="ai-question-kind"
            className="ds-input"
            value={kind}
            disabled={action.busy}
            onChange={(event) => {
              setKind(event.target.value as typeof kind);
              setAnswer(null);
            }}
          >
            <option value="coverage">Cobertura (CoverageAI)</option>
            <option value="exclusions">Exclusiones (ExclusionAI)</option>
          </select>
        </div>
        <TextArea
          id="ai-question"
          label="Su pregunta"
          hint={`De 5 a ${max} caracteres. No incluya datos personales.`}
          maxLength={max}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button type="submit" loading={action.busy}>
          {action.busy ? "Consultando" : "Consultar"}
        </Button>
      </form>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      <div aria-live="polite">
        {answer && <AnswerResult answer={answer} target={target} />}
      </div>
    </Card>
  );
}
