import type { ArticleType, Visibility } from "../../services/knowledgeService";

export const ARTICLE_TYPES: Record<ArticleType, string> = {
  article: "Artículo",
  guide: "Guía",
  procedure: "Procedimiento",
};
export const VISIBILITIES: Record<Visibility, string> = {
  platform: "Toda la plataforma",
  organization_public: "Público de la aseguradora",
  organization_restricted: "Solo sus asegurados",
};
