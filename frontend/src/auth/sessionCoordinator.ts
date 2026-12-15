// Coordinador de sesión (ADR 0010, tarea 1.5 bloque C). Sin dependencias de React.
//
// Qué guarda y dónde:
// - access token y token CSRF: SOLO en variables de este módulo (memoria). Nunca en
//   localStorage, sessionStorage, cookies accesibles ni BroadcastChannel.
// - refresh token: solo en la cookie HttpOnly que gestiona el navegador (no se lee).
//
// Riesgo R51 (rotación estricta): dos renovaciones con la misma cookie revocan la sesión.
// Defensas de este módulo:
// 1. Single-flight por pestaña: todas las solicitudes comparten UNA renovación en curso.
// 2. navigator.locks entre pestañas: el bloqueo abarca obtener el CSRF y renovar.
// 3. Sin Web Locks NO hay renovaciones automáticas (no se simula exclusión mutua):
//    el usuario vuelve a iniciar sesión.
// 4. Si el resultado de una renovación es incierto (timeout, red, respuesta ilegible) no se
//    reintenta: se suspende la sesión de esa generación y se pide iniciar sesión de nuevo.
// 5. Una "generación" invalida respuestas antiguas tras login, logout o cambio de identidad.
// 6. No hay temporizadores: la renovación ocurre solo ante una solicitud protegida real.
import { ApiError } from "../services/api";
import {
  parseAccountDeletion,
  parseCsrfToken,
  parseIdentity,
  parseSessionResponse,
  type AccountDeletion,
  type AuthenticatedUser,
  type SessionResponse,
  type SessionUser,
} from "../types/auth";

export type AuthStatus =
  | "initializing"
  | "unauthenticated"
  | "authenticated"
  | "unavailable"
  | "uncertain";

export type AuthNotice =
  "expired" | "logout-unconfirmed" | "locks-unavailable" | null;

export interface AuthState {
  status: AuthStatus;
  user: SessionUser | null;
  notice: AuthNotice;
  retryAfterSeconds: number | null;
  /** Resultado de la baja de la cuenta; sostiene la pantalla final tras cerrar la sesión. */
  accountDeletion?: AccountDeletion | null;
}

export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export interface SessionApi {
  login(email: string, password: string): Promise<unknown>;
  getCsrfToken(): Promise<unknown>;
  refreshSession(csrfToken: string): Promise<unknown>;
  logout(csrfToken: string | null): Promise<unknown>;
  getMe(accessToken: string): Promise<unknown>;
  deleteAccount(
    accessToken: string,
    csrfToken: string,
    password: string,
  ): Promise<unknown>;
}

export interface CoordinatorDeps {
  api: SessionApi;
  locks: LockManagerLike | null;
  channel: ChannelLike | null;
  now?: () => number;
}

/** Mensajes entre pestañas: solo eventos, jamás tokens ni datos personales. */
export type ChannelMessage =
  { type: "logged-out" } | { type: "identity-changed" } | { type: "uncertain" };

export const LOCK_NAME = "seguria-auth-session";
export const CHANNEL_NAME = "seguria-auth";
/** Margen para renovar antes de que el access token venza. */
const EXPIRY_MARGIN_MS = 30_000;

/** La operación ya no es relevante: hubo login, logout o cambio de identidad. */
export class StaleSessionError extends Error {
  constructor() {
    super("stale-session");
    this.name = "StaleSessionError";
  }
}
/** No hay sesión utilizable (no autenticado, cierre en curso o sin coordinación). */
export class AuthRequiredError extends Error {
  constructor() {
    super("auth-required");
    this.name = "AuthRequiredError";
  }
}
/** Una renovación anterior tuvo un resultado incierto: no se reintenta. */
export class UncertainSessionError extends Error {
  constructor() {
    super("uncertain-session");
    this.name = "UncertainSessionError";
  }
}

type Phase = "csrf" | "refresh";
class RenewError extends Error {
  readonly phase: Phase;
  readonly reason: unknown;
  constructor(phase: Phase, cause: unknown) {
    super("renew-failed");
    this.phase = phase;
    this.reason = cause;
  }
}

const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
const isCsrfRejection = (e: unknown) =>
  isApiError(e) && e.status === 403 && e.code === "CSRF_INVALID";
const isTransportFailure = (e: unknown) =>
  isApiError(e) && (e.kind === "network" || e.kind === "timeout");

export interface LogoutResult {
  /** true solo si el servidor confirmó el cierre (o ya no existía sesión). */
  confirmed: boolean;
}

export function createSessionCoordinator(deps: CoordinatorDeps) {
  const { api, locks, channel } = deps;
  const now = deps.now ?? (() => Date.now());

  let state: AuthState = {
    status: "initializing",
    user: null,
    notice: null,
    retryAfterSeconds: null,
  };
  let accessToken: string | null = null;
  let accessExpiresAt = 0;
  let csrfToken: string | null = null;
  let generation = 0;
  let uncertainGeneration = -1;
  let logoutPending = false;
  let pendingLogoutCsrf: string | null = null;
  let refreshInFlight: Promise<string> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: Partial<AuthState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const send = (message: ChannelMessage) => {
    try {
      channel?.postMessage(message);
    } catch {
      /* la coordinación entre pestañas es un complemento, no un requisito */
    }
  };
  const exclusive = <T>(task: () => Promise<T>): Promise<T> =>
    locks ? locks.request(LOCK_NAME, task) : task();

  /** Olvida todo lo sensible en memoria e invalida las respuestas pendientes. */
  function forget() {
    generation += 1;
    accessToken = null;
    accessExpiresAt = 0;
    csrfToken = null;
  }

  function toUnauthenticated(notice: AuthNotice) {
    forget();
    set({
      status: "unauthenticated",
      user: null,
      notice,
      retryAfterSeconds: null,
    });
  }

  function markUncertain() {
    forget();
    uncertainGeneration = generation;
    set({
      status: "uncertain",
      user: null,
      notice: null,
      retryAfterSeconds: null,
    });
  }

  function apply(session: SessionResponse) {
    accessToken = session.accessToken;
    accessExpiresAt = now() + session.expiresIn * 1000;
    csrfToken = session.csrfToken;
    set({
      status: "authenticated",
      accountDeletion: null,
      user: session.user,
      notice: null,
      retryAfterSeconds: null,
    });
  }

  // CSRF (si falta) y renovación. Solo se invoca dentro del bloqueo entre pestañas.
  async function renewWithCsrf(): Promise<SessionResponse> {
    const fetchCsrf = async () => {
      try {
        csrfToken = parseCsrfToken(await api.getCsrfToken());
      } catch (error) {
        throw new RenewError("csrf", error);
      }
    };
    const refreshOnce = async () => {
      try {
        return parseSessionResponse(await api.refreshSession(csrfToken ?? ""));
      } catch (error) {
        throw new RenewError("refresh", error);
      }
    };
    if (!csrfToken) await fetchCsrf();
    try {
      return await refreshOnce();
    } catch (error) {
      // 403 CSRF_INVALID se rechaza ANTES de rotar el token: reintentar una vez con un
      // CSRF recién obtenido es seguro. ORIGIN_NOT_ALLOWED y el resto no se reintentan.
      if (error instanceof RenewError && isCsrfRejection(error.reason)) {
        await fetchCsrf();
        return refreshOnce();
      }
      throw error;
    }
  }

  function handleRenewFailure(error: unknown) {
    const phase = error instanceof RenewError ? error.phase : "refresh";
    const cause = error instanceof RenewError ? error.reason : error;
    if (isApiError(cause) && cause.status === 401) {
      toUnauthenticated(state.user ? "expired" : null);
      return;
    }
    const unavailable =
      isApiError(cause) &&
      (cause.status === 503 ||
        cause.status === 429 ||
        cause.status === 403 ||
        (phase === "csrf" && isTransportFailure(cause)));
    if (unavailable) {
      // No se borra la identidad: el servicio no pudo confirmar, no negó la sesión.
      set({
        status: "unavailable",
        retryAfterSeconds: isApiError(cause) ? cause.retryAfterSeconds : null,
      });
      return;
    }
    // Timeout, red o respuesta ilegible DURANTE la renovación: el token pudo haberse
    // rotado. No se reintenta; se coordina con las demás pestañas.
    markUncertain();
    send({ type: "uncertain" });
  }

  /** Renovación única (single-flight + bloqueo entre pestañas). Devuelve el access token. */
  function refresh(): Promise<string> {
    if (logoutPending) return Promise.reject(new AuthRequiredError());
    if (!locks) {
      // Sin Web Locks no se puede excluir otras pestañas: no se renueva automáticamente.
      if (state.status !== "unauthenticated")
        toUnauthenticated(state.user ? "expired" : "locks-unavailable");
      return Promise.reject(new AuthRequiredError());
    }
    if (uncertainGeneration === generation)
      return Promise.reject(new UncertainSessionError());
    if (refreshInFlight) return refreshInFlight;
    const gen = generation;
    refreshInFlight = exclusive(async () => {
      if (gen !== generation) throw new StaleSessionError();
      if (uncertainGeneration === generation) throw new UncertainSessionError();
      let session: SessionResponse;
      try {
        session = await renewWithCsrf();
      } catch (error) {
        if (gen !== generation) throw new StaleSessionError();
        handleRenewFailure(error);
        throw error instanceof RenewError ? error.reason : error;
      }
      if (gen !== generation) throw new StaleSessionError();
      apply(session);
      return session.accessToken;
    }).finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  /** Recupera la sesión tras recargar (CSRF → refresh). No hace nada si no hay cookie. */
  async function restore(): Promise<void> {
    if (logoutPending || state.status === "authenticated") return;
    if (state.status !== "initializing" && state.status !== "unavailable")
      return;
    if (state.status === "unavailable") set({ retryAfterSeconds: null });
    try {
      await refresh();
    } catch {
      /* el estado ya refleja el resultado */
    }
  }

  async function login(email: string, password: string): Promise<SessionUser> {
    logoutPending = false;
    pendingLogoutCsrf = null;
    if (state.accountDeletion) set({ accountDeletion: null });
    const gen = (generation += 1);
    const session = parseSessionResponse(
      await exclusive(() => api.login(email, password)),
    );
    if (gen !== generation) throw new StaleSessionError();
    apply(session);
    send({ type: "identity-changed" });
    return session.user;
  }

  async function ensureAccessToken(): Promise<string> {
    if (state.status === "uncertain") throw new UncertainSessionError();
    if (state.status !== "authenticated" && state.status !== "unavailable")
      throw new AuthRequiredError();
    if (accessToken && now() < accessExpiresAt - EXPIRY_MARGIN_MS)
      return accessToken;
    return refresh();
  }

  /**
   * Ejecuta una solicitud protegida con Bearer. Ante 401 renueva UNA vez (compartida con
   * las demás solicitudes) y repite solo si `safeToRepeat`; una operación no idempotente
   * nunca se repite automáticamente.
   */
  async function authorized<T>(
    operation: (token: string) => Promise<T>,
    options: { safeToRepeat?: boolean } = {},
  ): Promise<T> {
    const { safeToRepeat = true } = options;
    const gen = generation;
    const token = await ensureAccessToken();
    try {
      const result = await operation(token);
      if (gen !== generation) throw new StaleSessionError();
      return result;
    } catch (error) {
      if (!(isApiError(error) && error.status === 401) || gen !== generation)
        throw error;
      const renewed = await refresh();
      if (!safeToRepeat) throw error;
      const result = await operation(renewed);
      if (gen !== generation) throw new StaleSessionError();
      return result;
    }
  }

  async function fetchIdentity(): Promise<AuthenticatedUser> {
    return parseIdentity(await authorized((token) => api.getMe(token)));
  }

  async function remoteLogout(csrf: string | null): Promise<LogoutResult> {
    return exclusive(async () => {
      let token = csrf;
      try {
        if (!token) token = parseCsrfToken(await api.getCsrfToken());
        try {
          await api.logout(token);
        } catch (error) {
          if (!isCsrfRejection(error)) throw error;
          // Rechazado antes de revocar: se repite una vez con un CSRF nuevo.
          token = parseCsrfToken(await api.getCsrfToken());
          await api.logout(token);
        }
        return { confirmed: true };
      } catch (error) {
        // 401: ya no existe sesión que cerrar.
        if (isApiError(error) && error.status === 401)
          return { confirmed: true };
        pendingLogoutCsrf = token;
        return { confirmed: false };
      }
    });
  }

  async function finishLogout(result: LogoutResult): Promise<LogoutResult> {
    if (result.confirmed) {
      logoutPending = false;
      pendingLogoutCsrf = null;
      set({ notice: null });
    } else {
      set({ notice: "logout-unconfirmed" });
    }
    return result;
  }

  /** Oculta de inmediato lo privado, espera la renovación en curso y revoca en el servidor. */
  async function logout(): Promise<LogoutResult> {
    logoutPending = true;
    const csrf = csrfToken;
    const pending = refreshInFlight;
    forget();
    set({
      status: "unauthenticated",
      user: null,
      notice: null,
      retryAfterSeconds: null,
    });
    send({ type: "logged-out" });
    if (pending) await pending.catch(() => undefined);
    return finishLogout(await remoteLogout(csrf));
  }

  async function retryLogout(): Promise<LogoutResult> {
    if (!logoutPending) return { confirmed: true };
    return finishLogout(await remoteLogout(pendingLogoutCsrf));
  }

  /**
   * Baja de la cuenta. Va bajo el mismo bloqueo que la renovación (usa cookie y CSRF) y NUNCA
   * se repite: ante 401 renueva la sesión y ante CSRF_INVALID descarta el token, pero es la
   * persona quien decide volver a enviarla. Si el servidor la acepta, limpia la sesión local
   * sin llamar a logout.
   */
  async function deleteAccount(password: string): Promise<AccountDeletion> {
    const gen = generation;
    const token = await ensureAccessToken();
    try {
      return await exclusive(async () => {
        if (gen !== generation) throw new StaleSessionError();
        csrfToken ??= parseCsrfToken(await api.getCsrfToken());
        const result = parseAccountDeletion(
          await api.deleteAccount(accessToken ?? token, csrfToken, password),
        );
        if (!result)
          throw new ApiError("invalid_response", "Respuesta no reconocida.");
        // Dentro del bloqueo: una renovación en cola queda invalidada.
        forget();
        set({
          status: "unauthenticated",
          user: null,
          notice: null,
          retryAfterSeconds: null,
          accountDeletion: result,
        });
        send({ type: "logged-out" });
        return result;
      });
    } catch (error) {
      if (gen === generation) {
        if (isCsrfRejection(error)) csrfToken = null;
        else if (isApiError(error) && error.status === 401)
          await refresh().catch(() => undefined);
      }
      throw error;
    }
  }

  /** Limpieza local (p. ej. tras restablecer la contraseña): no llama al servidor. */
  function clearLocalState() {
    toUnauthenticated(null);
  }

  /** Refleja en la sesión visible un nombre ya confirmado por el servidor (RF-15). */
  function updateUserName(fullName: string) {
    if (state.user) set({ user: { ...state.user, fullName } });
  }

  if (channel) {
    channel.onmessage = (event) => {
      const data = event.data as Partial<ChannelMessage> | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "logged-out") toUnauthenticated(null);
      else if (data.type === "uncertain") markUncertain();
      else if (data.type === "identity-changed") {
        // Otra pestaña inició sesión: se descarta lo local y se restaura con la cookie nueva.
        forget();
        set({
          status: "initializing",
          user: null,
          notice: null,
          retryAfterSeconds: null,
        });
      }
    };
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore,
    login,
    logout,
    retryLogout,
    refresh,
    authorized,
    fetchIdentity,
    deleteAccount,
    clearLocalState,
    updateUserName,
    dispose() {
      if (channel) {
        channel.onmessage = null;
        channel.close();
      }
      listeners.clear();
    },
  };
}

export type SessionCoordinator = ReturnType<typeof createSessionCoordinator>;
