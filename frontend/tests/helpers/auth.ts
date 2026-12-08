// Ayudantes de prueba: API de sesión simulada, Web Locks falsos y canal entre pestañas.
// Son SIMULACIONES: no demuestran el comportamiento real entre pestañas de un navegador.
import { ApiError } from "../../src/services/api";
import {
  createSessionCoordinator,
  type ChannelLike,
  type LockManagerLike,
  type SessionApi,
} from "../../src/auth/sessionCoordinator";

export const user = {
  id: "u-1",
  fullName: "Persona Sintética",
  role: "insured",
};
export const identity = {
  ...user,
  email: "persona@example.test",
  status: "active",
  organization: null,
};

let counter = 0;
export function session(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    accessToken: `access-${counter}`,
    expiresIn: 900,
    csrfToken: "csrf-shared",
    user,
    ...overrides,
  };
}

export const httpError = (
  status: number,
  code = "ERR",
  retryAfterSeconds?: number,
) =>
  new ApiError("http", "texto del servidor", {
    status,
    code,
    retryAfterSeconds,
  });
export const transportError = (kind: "network" | "timeout") =>
  new ApiError(kind, kind);

export function makeApi(): jest.Mocked<SessionApi> {
  return {
    login: jest.fn().mockImplementation(async () => session()),
    getCsrfToken: jest.fn().mockResolvedValue({ csrfToken: "csrf-shared" }),
    refreshSession: jest.fn().mockImplementation(async () => session()),
    logout: jest.fn().mockResolvedValue(undefined),
    getMe: jest.fn().mockResolvedValue({ user: identity }),
    deleteAccount: jest
      .fn()
      .mockResolvedValue({ status: "completed", notice: "sent" }),
  };
}

/** Exclusión mutua como navigator.locks: las solicitudes se ejecutan de una en una. */
export function fakeLocks(): LockManagerLike & { request: jest.Mock } {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request: jest.fn(<T>(_name: string, callback: () => Promise<T>) => {
      const run = tail.then(() => callback());
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    }),
  };
}

/** Bus que entrega los mensajes a las demás pestañas y los registra. */
export function channelBus() {
  const channels: Array<ChannelLike & { id: number }> = [];
  const posted: unknown[] = [];
  return {
    posted,
    create(): ChannelLike {
      const channel: ChannelLike & { id: number } = {
        id: channels.length,
        onmessage: null,
        close: jest.fn(),
        postMessage(message: unknown) {
          posted.push(message);
          for (const other of channels)
            if (other !== channel)
              queueMicrotask(() => other.onmessage?.({ data: message }));
        },
      };
      channels.push(channel);
      return channel;
    },
  };
}

export function build(
  options: {
    api?: SessionApi;
    locks?: LockManagerLike | null;
    channel?: ChannelLike | null;
    now?: () => number;
  } = {},
) {
  const api = (options.api ?? makeApi()) as jest.Mocked<SessionApi>;
  const locks = options.locks === undefined ? fakeLocks() : options.locks;
  const coordinator = createSessionCoordinator({
    api,
    locks,
    channel: options.channel ?? null,
    now: options.now,
  });
  return { api, locks, coordinator };
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
