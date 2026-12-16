// M10 SegurIA Knowledge: contenido publicado y verificado visible para el asegurado.
import { useCallback, useState } from "react";
import { Card, ScreenHeader } from "../../components/design-system";
import Icon from "../../components/private/Icon";
import LoadState from "../../components/intelligence/LoadState";
import { POLICY_TYPES } from "../../components/intelligence/labels";
import ArticleBody from "../../components/knowledge/ArticleBody";
import { useResource } from "../../hooks/useResource";
import type { PolicyType } from "../../services/insuranceService";
import { listKnowledge } from "../../services/knowledgeService";

export default function KnowledgePage() {
  const [policyType, setPolicyType] = useState<PolicyType | "">("");
  const load = useCallback(
    (token: string) => listKnowledge(token, policyType || undefined),
    [policyType],
  );
  const knowledge = useResource(load, "No pudimos cargar el contenido.");
  const articles = knowledge.data?.articles;
  return (
    <div className="insurance-page ai-page">
      <ScreenHeader
        title="Centro de ayuda"
        description="Consulte contenido publicado con su fuente sobre sus seguros."
        icon={<Icon name="knowledge" />}
      />
      <div className="ds-field">
        <label htmlFor="knowledge-type">Tipo de seguro</label>
        <select
          id="knowledge-type"
          className="ds-input"
          value={policyType}
          onChange={(event) =>
            setPolicyType(event.target.value as PolicyType | "")
          }
        >
          <option value="">Todos</option>
          {Object.entries(POLICY_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {!articles ? (
        <LoadState
          error={knowledge.error}
          label="Cargando contenido"
          onRetry={() => void knowledge.reload()}
        />
      ) : articles.length === 0 ? (
        <Card>
          <p role="status">Aún no hay contenido publicado para este filtro.</p>
        </Card>
      ) : (
        articles.map((article) => (
          <Card key={article.id}>
            <h2>{article.title}</h2>
            <ArticleBody article={article} />
          </Card>
        ))
      )}
    </div>
  );
}
