import { apiRequest } from "./api";
import type {
  GenericAcceptedResponse,
  RegistrationDocumentsResponse,
  RegistrationRequest,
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
