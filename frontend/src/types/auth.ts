export type LegalDocumentType =
  "terms_and_conditions" | "privacy_notice" | "specific_consent";

export interface RegistrationLegalDocument {
  id: string;
  documentType: LegalDocumentType;
  slug: string;
  version: string;
  content: string;
  contentHash: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  required: boolean;
  purpose: string;
}

export interface RegistrationDocumentsResponse {
  documents: RegistrationLegalDocument[];
}

export interface RegistrationRequest {
  fullName: string;
  email: string;
  password: string;
  legalDecisions: Array<{
    legalDocumentVersionId: string;
    decision: "granted" | "declined" | "acknowledged";
  }>;
}

export interface GenericAcceptedResponse {
  message: string;
}

export const isVerificationToken = (value: string): boolean =>
  /^[A-Za-z0-9_-]{43}$/.test(value);

export function isRegistrationLegalDocument(
  value: unknown,
): value is RegistrationLegalDocument {
  if (typeof value !== "object" || value === null) return false;
  const document = value as Record<string, unknown>;
  return (
    typeof document.id === "string" &&
    typeof document.documentType === "string" &&
    typeof document.slug === "string" &&
    typeof document.version === "string" &&
    typeof document.content === "string" &&
    typeof document.contentHash === "string" &&
    typeof document.effectiveFrom === "string" &&
    (document.effectiveTo === null ||
      typeof document.effectiveTo === "string") &&
    typeof document.required === "boolean" &&
    typeof document.purpose === "string"
  );
}

export function parseRegistrationDocuments(
  value: unknown,
): RegistrationLegalDocument[] {
  if (typeof value !== "object" || value === null) {
    throw new Error("La respuesta de documentos no es válida.");
  }
  const documents = (value as Record<string, unknown>).documents;
  if (
    !Array.isArray(documents) ||
    !documents.every(isRegistrationLegalDocument)
  ) {
    throw new Error("La respuesta de documentos no es válida.");
  }
  return documents;
}
