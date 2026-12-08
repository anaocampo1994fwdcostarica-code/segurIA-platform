// RF-15: perfil propio. El backend toma el titular de la sesión, nunca de la petición.
import { apiRequest } from "./api";
import type { UserRole } from "../types/auth";

export interface Profile {
  fullName: string;
  email: string;
  role: UserRole;
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export const getProfile = (token: string) =>
  apiRequest<{ profile: Profile }>("/api/account/profile", {
    headers: auth(token),
  });
export const updateProfile = (token: string, fullName: string) =>
  apiRequest<{ profile: Profile }>("/api/account/profile", {
    method: "PATCH",
    body: { fullName },
    headers: auth(token),
  });
