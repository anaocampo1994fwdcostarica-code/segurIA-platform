// Gestión de Knowledge: plataforma (administrador) u organización (gestor).
import { useCallback, useState } from "react";
import { Alert, Badge, Button, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import ArticleBody from "../../components/knowledge/ArticleBody";
import ArticleForm from "../../components/knowledge/ArticleForm";
import { useAuth } from "../../auth/useAuth";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as knowledge from "../../services/knowledgeService";

const STATUS = {
  draft: { label: "Borrador", tone: "warning" },
  published: { label: "Publicado", tone: "success" },
  archived: { label: "Archivado", tone: "info" },
} as const;

export default function KnowledgeAdminPage() {
  const { user } = useAuth();
  const scope: knowledge.ManagementScope =
    user?.role === "platform_admin" ? "platform" : "organization";
  const load = useCallback(
    (token: string) => knowledge.listManagedArticles(token, scope),
    [scope],
  );
  const list = useResource(load, "No pudimos cargar los artículos.");
  const action = useAction();
  const [base, setBase] = useState<knowledge.KnowledgeArticle | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const articles = list.data?.articles;

  async function publish(article: knowledge.KnowledgeArticle) {
    setPublished(null);
    await action.run(
      (token) => knowledge.publishArticle(token, scope, article.id),
      "No pudimos publicar el artículo.",
      () => {
        setPublished(article.title);
        void list.reload();
      },
    );
  }

  return (
    <div className="insurance-page ai-page">
      <header>
        <p className="private-portal__eyebrow">
          {scope === "platform" ? "Administración" : "Portal de aseguradora"}
        </p>
        <h1>Gestión de conocimiento</h1>
        <p>
          Al publicar, usted deja constancia de que verificó la fuente. La
          versión publicada anterior se archiva.
        </p>
      </header>
      <ArticleForm
        key={base?.id ?? "new"}
        scope={scope}
        base={base}
        onCreated={() => void list.reload()}
        onCancel={() => setBase(null)}
      />
      <section aria-labelledby="articles-title" className="ai-stack">
        <h2 id="articles-title">Artículos</h2>
        {action.error && <Alert tone="error">{action.error}</Alert>}
        {published && <Alert tone="success">Se publicó “{published}”.</Alert>}
        {!articles ? (
          <LoadState
            error={list.error}
            label="Cargando artículos"
            onRetry={() => void list.reload()}
          />
        ) : articles.length === 0 ? (
          <Card>
            <p>Aún no hay artículos.</p>
          </Card>
        ) : (
          articles.map((article) => (
            <Card key={article.id}>
              <h3>{article.title}</h3>
              <Badge tone={STATUS[article.status].tone}>
                {STATUS[article.status].label}
              </Badge>
              <ArticleBody article={article} />
              <div className="insurance-actions">
                {article.status === "draft" && (
                  <Button
                    type="button"
                    disabled={action.busy}
                    aria-label={`Publicar ${article.title}`}
                    onClick={() => void publish(article)}
                  >
                    Publicar
                  </Button>
                )}
                {article.status === "published" && (
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Crear nueva versión de ${article.title}`}
                    onClick={() => setBase(article)}
                  >
                    Crear nueva versión
                  </Button>
                )}
              </div>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
