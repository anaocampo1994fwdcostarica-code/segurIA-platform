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

export type UserRole = "insured" | "insurer_manager" | "platform_admin";

export interface SessionUser {
  id: string;
  fullName: string;
  role: UserRole;
}

/** Respuesta de login y refresh. El refresh token NUNCA viaja en el cuerpo (cookie HttpOnly). */
export interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  csrfToken: string;
  user: SessionUser;
}

export interface CsrfResponse {
  csrfToken: string;
}

/** Metadatos de la aseguradora del gestor (tarea 1.6). Nunca datos de asegurados. */
export interface UserOrganization {
  id: string;
  name: string;
  isActive: boolean;
}

/** Identidad actual (GET /api/auth/me), leída de la base de datos. */
export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: string;
  /** Solo para insurer_manager con membresía; null en los demás casos. */
  organization: UserOrganization | null;
}

function parseOrganization(value: unknown): UserOrganization | null {
  if (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.isActive === "boolean"
  )
    return { id: value.id, name: value.name, isActive: value.isActive };
  return null;
}

export interface IdentityResponse {
  user: AuthenticatedUser;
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

/** Token de recuperación: mismo formato que el opaco del backend (32 bytes en base64url). */
export const isResetToken = isVerificationToken;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const ROLES: readonly string[] = [
  "insured",
  "insurer_manager",
  "platform_admin",
];

export function parseSessionResponse(value: unknown): SessionResponse {
  if (isRecord(value) && isRecord(value.user)) {
    const { accessToken, expiresIn, csrfToken, user } = value as Record<
      string,
      unknown
    > & { user: Record<string, unknown> };
    if (
      typeof accessToken === "string" &&
      typeof expiresIn === "number" &&
      typeof csrfToken === "string" &&
      typeof user.id === "string" &&
      typeof user.fullName === "string" &&
      typeof user.role === "string" &&
      ROLES.includes(user.role)
    ) {
      return {
        accessToken,
        expiresIn,
        csrfToken,
        user: {
          id: user.id,
          fullName: user.fullName,
          role: user.role as UserRole,
        },
      };
    }
  }
  throw new Error("La respuesta de sesión no es válida.");
}

export function parseIdentity(value: unknown): AuthenticatedUser {
  if (isRecord(value) && isRecord(value.user)) {
    const user = value.user;
    if (
      typeof user.id === "string" &&
      typeof user.fullName === "string" &&
      typeof user.email === "string" &&
      typeof user.role === "string" &&
      ROLES.includes(user.role) &&
      typeof user.status === "string"
    ) {
      return {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role as UserRole,
        status: user.status,
        organization: parseOrganization(user.organization),
      };
    }
  }
  throw new Error("La respuesta de identidad no es válida.");
}

export function parseCsrfToken(value: unknown): string {
  if (isRecord(value) && typeof value.csrfToken === "string" && value.csrfToken)
    return value.csrfToken;
  throw new Error("La respuesta CSRF no es válida.");
}

/** Frase exacta que exige el backend para la baja de la cuenta. */
export const DELETION_PHRASE = "ELIMINAR MI CUENTA";

const DELETION_NOTICES = ["sent", "simulated", "disabled", "not_sent"] as const;
export type DeletionNotice = (typeof DELETION_NOTICES)[number];

/** 200 "completed" (con el resultado del aviso) o 202 "pending". */
export type AccountDeletion =
  | { status: "completed"; notice: DeletionNotice | null }
  | { status: "pending" };

export function parseAccountDeletion(value: unknown): AccountDeletion | null {
  if (!isRecord(value)) return null;
  if (value.status === "pending") return { status: "pending" };
  if (value.status !== "completed") return null;
  // Un aviso desconocido no permite afirmar nada sobre el correo.
  const notice = DELETION_NOTICES.find((item) => item === value.notice);
  return { status: "completed", notice: notice ?? null };
}
