// Tipos de la biblioteca «Mis documentos» (API /api/document-library).
import type {
  ExpedientManifest,
  ExpedientPage,
} from "../services/claimsService";

export type { ExpedientManifest, ExpedientPage };

export const DOC_CATEGORIES = [
  "factura",
  "informe",
  "receta",
  "resultado",
  "otro",
  "consolidado",
] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];

export const DOC_CATEGORY_LABELS: Record<DocCategory, string> = {
  factura: "Factura",
  informe: "Informe",
  receta: "Receta",
  resultado: "Resultado",
  otro: "Otro",
  consolidado: "Expedientes consolidados",
};

export interface LibraryClaimRef {
  id: string;
  reference: string | null;
  careLabel: string;
  statusLabel: string;
}

export interface LibraryDocument {
  id: string;
  displayName: string | null;
  docCategory: DocCategory | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  status: string;
  sha256: string;
  createdAt: string;
  isConsolidated: boolean;
  /** Versión del expediente consolidado; null si no lo es. */
  versionNumber: number | null;
  claims: LibraryClaimRef[];
}

export interface LibraryFilters {
  q?: string;
  category?: DocCategory | "";
  claimId?: string;
}

export interface LibraryList {
  documents: LibraryDocument[];
  total: number;
}
