// Contratos HTTP de identidad y sesión (backend/openapi/seguria.openapi.json).
// Públicas: registro, verificación, login, recuperación y restablecimiento.
// Basadas en cookie (HttpOnly, la gestiona el navegador): csrf, refresh y logout.
// Protegidas con Bearer: me. La baja de la cuenta exige Bearer, cookie y CSRF.
// Este módulo no guarda tokens: los recibe y los devuelve a quien los custodia en memoria.
import { apiRequest } from "./api";
import {
  DELETION_PHRASE,
  type CsrfResponse,
  type GenericAcceptedResponse,
  type IdentityResponse,
  type RegistrationDocumentsResponse,
  type RegistrationRequest,
  type SessionResponse,
} from "../types/auth";

export function getRegistrationDocuments(signal?: AbortSignal) {
  return apiRequest<RegistrationDocumentsResponse>(
    "/api/legal-documents/registration",
    { signal },
  );
}

export function registerInsured(
  body: RegistrationRequest,
  signal?: AbortSignal,
) {
  return apiRequest<GenericAcceptedResponse>("/api/auth/register", {
    method: "POST",
    body,
    signal,
  });
}

export function verifyEmail(token: string, signal?: AbortSignal) {
  return apiRequest<GenericAcceptedResponse>("/api/auth/verify-email", {
    method: "POST",
    body: { token },
    signal,
  });
}

export function resendVerification(email: string, signal?: AbortSignal) {
  return apiRequest<GenericAcceptedResponse>("/api/auth/resend-verification", {
    method: "POST",
    body: { email },
    signal,
  });
}

/** El correo se normaliza igual que en el backend; la contraseña se envía tal cual. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function login(email: string, password: string, signal?: AbortSignal) {
  return apiRequest<SessionResponse>("/api/auth/login", {
    method: "POST",
    body: { email: normalizeEmail(email), password },
    signal,
  });
}

export function getCsrfToken(signal?: AbortSignal) {
  return apiRequest<CsrfResponse>("/api/auth/csrf", { signal });
}

export function refreshSession(csrfToken: string, signal?: AbortSignal) {
  return apiRequest<SessionResponse>("/api/auth/refresh", {
    method: "POST",
    headers: { "x-csrf-token": csrfToken },
    signal,
  });
}

export function logout(csrfToken: string | null, signal?: AbortSignal) {
  return apiRequest<void>("/api/auth/logout", {
    method: "POST",
    headers: csrfToken ? { "x-csrf-token": csrfToken } : {},
    signal,
  });
}

/** Baja irreversible. La frase la fija este módulo; nunca se repite automáticamente. */
export function deleteAccount(
  accessToken: string,
  csrfToken: string,
  password: string,
) {
  return apiRequest<unknown>("/api/auth/account/delete", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "x-csrf-token": csrfToken,
    },
    body: { password, confirmation: DELETION_PHRASE },
    // Incluye bcrypt, borrado de archivos y el aviso final (hasta 60 s del proveedor).
    timeoutMs: 75_000,
  });
}

export function getMe(accessToken: string, signal?: AbortSignal) {
  return apiRequest<IdentityResponse>("/api/auth/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
}

export function requestPasswordReset(email: string, signal?: AbortSignal) {
  return apiRequest<GenericAcceptedResponse>("/api/auth/forgot-password", {
    method: "POST",
    body: { email: normalizeEmail(email) },
    signal,
  });
}

/** Solo token y nueva contraseña: la confirmación nunca se envía. */
export function resetPassword(
  token: string,
  password: string,
  signal?: AbortSignal,
) {
  return apiRequest<GenericAcceptedResponse>("/api/auth/reset-password", {
    method: "POST",
    body: { token, password },
    signal,
  });
}
