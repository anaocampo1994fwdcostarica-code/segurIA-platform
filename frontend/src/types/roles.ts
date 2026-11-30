// Roles oficiales de SegurIA (docs/arquitectura/08-arquitectura.md §9.2).
// Se usan para declarar qué portal corresponde a cada rol.
// NO son un mecanismo de autorización: la autorización la decide el backend.
export type Role = "insured" | "insurer_manager" | "platform_admin";
