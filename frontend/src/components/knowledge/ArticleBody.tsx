import type { KnowledgeArticle } from "../../services/knowledgeService";
import { POLICY_TYPES } from "../intelligence/labels";
import { formatDateTime } from "../../utils/format";
import { ARTICLE_TYPES, VISIBILITIES } from "./knowledgeLabels";

/** Metadatos, contenido (texto plano) y fuente de un artículo. */
export default function ArticleBody({
  article,
}: {
  article: KnowledgeArticle;
}) {
  const { source } = article;
  return (
    <>
      <p className="ds-note">
        {ARTICLE_TYPES[article.articleType]} ·{" "}
        {article.policyType
          ? POLICY_TYPES[article.policyType]
          : "Todos los seguros"}{" "}
        · Versión {article.versionNumber} · {VISIBILITIES[article.visibility]}
      </p>
      <details>
        <summary>Leer contenido</summary>
        <p className="ai-prewrap">{article.content}</p>
      </details>
      {source && (
        <p className="ds-note">
          Fuente: {source.name} ({source.publisher})
          {article.verifiedAt
            ? ` · Verificado: ${formatDateTime(article.verifiedAt)}`
            : ""}
          {source.referenceUrl?.startsWith("https://") && (
            <>
              {" · "}
              <a
                href={source.referenceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir fuente (pestaña nueva)
              </a>
            </>
          )}
        </p>
      )}
    </>
  );
}
