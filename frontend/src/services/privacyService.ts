// Contratos del Centro de Privacidad (tarea 1.7, backend/openapi/seguria.openapi.json).
// Todas las rutas son Bearer: el token lo aporta el coordinador de sesión (authorized).
// Nunca se envía userId, rol ni versión legal: el backend decide el titular y la versión.
import { apiRequest } from "./api";

export type PrivacyRequestType =
  "access" | "rectification" | "export" | "deletion";
export type PrivacyRequestStatus =
  "received" | "in_review" | "completed" | "rejected" | "cancelled";

export interface PrivacyAccount {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  emailVerifiedAt: string | null;
  createdAt: string;
}
export interface ConsentEvent {
  id: string;
  purpose: string;
  decision: "granted" | "revoked" | "presented";
  recordedAt: string;
  documentType: string | null;
  documentVersion: string | null;
}
export interface PrivacyRequestItem {
  id: string;
  requestType: PrivacyRequestType | "consent_revocation";
  status: PrivacyRequestStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}
export interface PersonalData {
  account: PrivacyAccount;
  consents: { current: ConsentEvent[]; history: ConsentEvent[] };
  privacyRequests: PrivacyRequestItem[];
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const getMyData = (token: string) =>
  apiRequest<PersonalData>("/api/privacy/me", { headers: bearer(token) });

export const exportMyData = (token: string) =>
  apiRequest<PersonalData & { format: string; generatedAt: string }>(
    "/api/privacy/export",
    { headers: bearer(token) },
  );

export const rectifyName = (token: string, fullName: string) =>
  apiRequest<{ account: PrivacyAccount }>("/api/privacy/me", {
    method: "PATCH",
    headers: bearer(token),
    body: { fullName },
  });

export const setSpecificConsent = (
  token: string,
  decision: "granted" | "revoked",
) =>
  apiRequest<{ consent: ConsentEvent }>(
    "/api/privacy/consents/specific_consent",
    { method: "PUT", headers: bearer(token), body: { decision } },
  );

export const createPrivacyRequest = (
  token: string,
  // La baja no se registra aquí: la ejecuta el titular en /cuenta/eliminar.
  requestType: Exclude<PrivacyRequestType, "deletion">,
) =>
  apiRequest<{ request: PrivacyRequestItem }>("/api/privacy/requests", {
    method: "POST",
    headers: bearer(token),
    body: { requestType },
  });

export const cancelPrivacyRequest = (token: string, id: string) =>
  apiRequest<{ request: PrivacyRequestItem }>(
    `/api/privacy/requests/${encodeURIComponent(id)}/cancel`,
    { method: "POST", headers: bearer(token) },
  );
