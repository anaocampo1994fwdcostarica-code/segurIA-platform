// M10 SegurIA Knowledge: lectura del asegurado y gestión de plataforma u organización.
// El alcance (organización o plataforma) lo decide el backend según el rol autenticado.
import { apiRequest } from "./api";
import type { PolicyType } from "./insuranceService";

export type ArticleType = "article" | "guide" | "procedure";
export type Visibility =
  "platform" | "organization_public" | "organization_restricted";

export interface KnowledgeArticle {
  id: string;
  seriesId: string;
  versionNumber: number;
  title: string;
  content: string;
  articleType: ArticleType;
  visibility: Visibility;
  policyType: PolicyType | null;
  status: "draft" | "published" | "archived";
  verifiedAt: string | null;
  source: {
    name: string;
    publisher: string;
    referenceUrl: string | null;
    verifiedAt: string | null;
  } | null;
}
export interface ArticleInput {
  title: string;
  content: string;
  articleType: ArticleType;
  visibility: Visibility;
  policyType: PolicyType | null;
  source: { name: string; publisher: string; referenceUrl: string | null };
  seriesId?: string;
}
export type ManagementScope = "platform" | "organization";

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const base = (scope: ManagementScope) =>
  scope === "platform"
    ? "/api/admin/knowledge"
    : "/api/organizations/current/knowledge";

export const listKnowledge = (token: string, policyType?: PolicyType) =>
  apiRequest<{ articles: KnowledgeArticle[] }>(
    `/api/knowledge${policyType ? `?policyType=${policyType}` : ""}`,
    { headers: bearer(token) },
  );
export const listManagedArticles = (token: string, scope: ManagementScope) =>
  apiRequest<{ articles: KnowledgeArticle[] }>(base(scope), {
    headers: bearer(token),
  });
export const createArticle = (
  token: string,
  scope: ManagementScope,
  input: ArticleInput,
) =>
  apiRequest<{ article: KnowledgeArticle }>(base(scope), {
    method: "POST",
    body: input,
    headers: bearer(token),
  });
export const publishArticle = (
  token: string,
  scope: ManagementScope,
  articleId: string,
) =>
  apiRequest<{ article: KnowledgeArticle }>(
    `${base(scope)}/${encodeURIComponent(articleId)}/publish`,
    { method: "POST", body: {}, headers: bearer(token) },
  );
