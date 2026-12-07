import { useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../design-system";
import TextArea from "../intelligence/TextArea";
import { POLICY_TYPES } from "../intelligence/labels";
import { useAction } from "../../hooks/useAction";
import type { PolicyType } from "../../services/insuranceService";
import * as knowledge from "../../services/knowledgeService";
import { ARTICLE_TYPES, VISIBILITIES } from "./knowledgeLabels";
import SelectField from "./SelectField";

function validate(input: knowledge.ArticleInput): string | null {
  if (input.title.length < 3)
    return "El título requiere al menos 3 caracteres.";
  if (input.content.length < 20)
    return "El contenido requiere al menos 20 caracteres.";
  if (input.source.name.length < 3)
    return "El nombre de la fuente requiere al menos 3 caracteres.";
  if (input.source.publisher.length < 2)
    return "Indique quién publica la fuente.";
  const url = input.source.referenceUrl;
  if (url && !url.startsWith("https://"))
    return "El enlace de referencia debe empezar con https://";
  return null;
}

/** Crea un borrador; con `base` crea la siguiente versión de esa serie. */
export default function ArticleForm({
  scope,
  base,
  onCreated,
  onCancel,
}: {
  scope: knowledge.ManagementScope;
  base: knowledge.KnowledgeArticle | null;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const visibilities: knowledge.Visibility[] =
    scope === "platform"
      ? ["platform"]
      : ["organization_public", "organization_restricted"];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const input: knowledge.ArticleInput = {
      title: value("title"),
      content: value("content"),
      articleType: value("articleType") as knowledge.ArticleType,
      visibility: value("visibility") as knowledge.Visibility,
      policyType: (value("policyType") || null) as PolicyType | null,
      source: {
        name: value("sourceName"),
        publisher: value("publisher"),
        referenceUrl: value("referenceUrl") || null,
      },
      ...(base && { seriesId: base.seriesId }),
    };
    setSaved(false);
    const problem = validate(input);
    if (problem) {
      action.setError(problem);
      return;
    }
    await action.run(
      (token) => knowledge.createArticle(token, scope, input),
      "No pudimos guardar el borrador.",
      () => {
        element.reset();
        setSaved(true);
        onCreated();
      },
    );
  }

  return (
    <Card aria-labelledby="article-form-title">
      <h2 id="article-form-title">
        {base ? `Nueva versión de “${base.title}”` : "Nuevo borrador"}
      </h2>
      <form
        className="ai-stack"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <FormField
          id="article-title"
          name="title"
          label="Título"
          maxLength={160}
          required
          defaultValue={base?.title}
        />
        <TextArea
          id="article-content"
          name="content"
          label="Contenido"
          hint="De 20 a 6000 caracteres, texto plano."
          maxLength={6000}
          rows={8}
          required
          defaultValue={base?.content}
        />
        <div className="insurance-form ai-form">
          <SelectField
            id="article-type"
            name="articleType"
            label="Tipo de contenido"
            options={Object.entries(ARTICLE_TYPES)}
            defaultValue={base?.articleType}
          />
          <SelectField
            id="article-visibility"
            name="visibility"
            label="Visibilidad"
            options={visibilities.map((value) => [value, VISIBILITIES[value]])}
            defaultValue={base?.visibility}
          />
          <SelectField
            id="article-policy-type"
            name="policyType"
            label="Tipo de seguro"
            options={[
              ["", "Todos los seguros"],
              ...Object.entries(POLICY_TYPES),
            ]}
            defaultValue={base?.policyType ?? ""}
          />
          <FormField
            id="article-source"
            name="sourceName"
            label="Nombre de la fuente"
            maxLength={160}
            required
            defaultValue={base?.source?.name}
          />
          <FormField
            id="article-publisher"
            name="publisher"
            label="Entidad que publica"
            maxLength={160}
            required
            defaultValue={base?.source?.publisher}
          />
          <FormField
            id="article-url"
            name="referenceUrl"
            type="url"
            label="Enlace de referencia (opcional, https)"
            maxLength={300}
            defaultValue={base?.source?.referenceUrl ?? ""}
          />
        </div>
        <div className="insurance-actions">
          <Button type="submit" loading={action.busy}>
            Guardar borrador
          </Button>
          {base && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancelar nueva versión
            </Button>
          )}
        </div>
      </form>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {saved && (
        <Alert tone="success">
          Borrador guardado. Publíquelo desde la lista cuando esté verificado.
        </Alert>
      )}
    </Card>
  );
}
