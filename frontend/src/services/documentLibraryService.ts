// Biblioteca personal de documentos del asegurado (/api/document-library).
// Todas las llamadas llevan el token Bearer; los errores se conservan como ApiError.
import { apiRequest, apiUpload } from "./api";
import type {
  DocCategory,
  ExpedientManifest,
  LibraryDocument,
  LibraryFilters,
  LibraryList,
} from "../types/documentLibrary";

const BASE = "/api/document-library";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function query(filters: LibraryFilters & { limit?: number; offset?: number }) {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.category) params.set("category", filters.category);
  if (filters.claimId) params.set("claimId", filters.claimId);
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));
  if (filters.offset !== undefined)
    params.set("offset", String(filters.offset));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const listLibraryDocuments = (
  token: string,
  filters: LibraryFilters & { limit?: number; offset?: number } = {},
) =>
  apiRequest<LibraryList>(`${BASE}${query(filters)}`, {
    headers: auth(token),
  }).then((result) => ({
    documents: result?.documents ?? [],
    total: result?.total ?? result?.documents?.length ?? 0,
  }));

export function uploadLibraryDocument(
  file: File,
  options: { displayName?: string; docCategory?: DocCategory },
  token: string,
) {
  const form = new FormData();
  if (options.displayName) form.append("displayName", options.displayName);
  if (options.docCategory) form.append("docCategory", options.docCategory);
  // El archivo va al final: así el servidor ya conoce los campos de texto al recibirlo.
  form.append("file", file);
  return apiUpload<{ document: LibraryDocument; duplicateOf?: string }>(
    BASE,
    form,
    token,
  );
}

export const updateLibraryDocument = (
  id: string,
  changes: { displayName?: string | null; docCategory?: DocCategory | null },
  token: string,
) =>
  apiRequest<{ document: LibraryDocument }>(
    `${BASE}/${encodeURIComponent(id)}`,
    { method: "PATCH", body: changes, headers: auth(token) },
  );

export const deleteLibraryDocument = (id: string, token: string) =>
  apiRequest<{ deleted: boolean }>(`${BASE}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: auth(token),
  });

export const consolidateLibraryDocuments = (
  input: {
    generationKey: string;
    name?: string;
    manifest: ExpedientManifest;
    /** Consolidado propio al que sustituye: el nuevo queda como su siguiente versión. */
    replacesDocumentId?: string;
  },
  token: string,
) =>
  apiRequest<{ document: LibraryDocument }>(`${BASE}/consolidate`, {
    method: "POST",
    body: input,
    headers: auth(token),
  });

export const associateLibraryDocument = (
  id: string,
  input: { claimId: string; documentTypeItemId?: string },
  token: string,
) =>
  apiRequest<{
    document: LibraryDocument;
    /** Cómo quedó en el PDF del reembolso, para no repetir ni perder páginas. */
    expedient?: "included" | "already_included" | "partial_overlap";
  }>(`${BASE}/${encodeURIComponent(id)}/associate`, {
    method: "POST",
    body: input,
    headers: auth(token),
  });
