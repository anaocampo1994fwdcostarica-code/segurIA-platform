import { apiRequest } from "./api";

export type CatalogCode =
  | "product_category"
  | "provider_category"
  | "specialty"
  | "service"
  | "province"
  | "canton"
  | "district"
  | "document_type"
  | "procedure_type"
  | "expense_category"
  | "payment_method"
  | "public_faq"
  | "public_contact";

export interface CatalogSource {
  name: string;
  url: string | null;
  updatedAt: string | null;
}
export interface PublicCatalogItem {
  code: string;
  label: string;
  value: string | null;
  source: CatalogSource | null;
}
export interface CatalogItem extends PublicCatalogItem {
  id: string;
  catalogCode: CatalogCode;
  scope: "global" | "organization";
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
}
/** `admin`: globales (SegurIA). `organization`: los de la aseguradora de la sesión. */
export type CatalogArea = "admin" | "organization";

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const managed = (area: CatalogArea, catalog: CatalogCode) =>
  area === "admin"
    ? `/api/admin/catalogs/${catalog}`
    : `/api/organizations/current/catalogs/${catalog}`;

export const getPublicCatalog = (
  catalog: "public_faq" | "public_contact",
  signal?: AbortSignal,
) =>
  apiRequest<{ items: PublicCatalogItem[] }>(
    `/api/public/catalogs/${catalog}`,
    { signal },
  );
export const listCatalog = (token: string, catalog: CatalogCode) =>
  apiRequest<{ items: CatalogItem[] }>(`/api/catalogs/${catalog}`, {
    headers: bearer(token),
  });
export const listManagedCatalog = (
  token: string,
  area: CatalogArea,
  catalog: CatalogCode,
) =>
  apiRequest<{ items: CatalogItem[] }>(managed(area, catalog), {
    headers: bearer(token),
  });
export const createCatalogItem = (
  token: string,
  area: CatalogArea,
  catalog: CatalogCode,
  input: Record<string, unknown>,
) =>
  apiRequest<{ item: CatalogItem }>(managed(area, catalog), {
    method: "POST",
    body: input,
    headers: bearer(token),
  });
export const updateCatalogItem = (
  token: string,
  area: CatalogArea,
  catalog: CatalogCode,
  id: string,
  input: Record<string, unknown>,
) =>
  apiRequest<{ item: CatalogItem }>(
    `${managed(area, catalog)}/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, headers: bearer(token) },
  );
