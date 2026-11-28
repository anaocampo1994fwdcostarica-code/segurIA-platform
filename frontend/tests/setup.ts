import "@testing-library/jest-dom";

import { TextDecoder, TextEncoder } from "node:util";

Object.assign(globalThis, { TextDecoder, TextEncoder });

if (!globalThis.fetch) {
  globalThis.fetch = jest.fn();
}

class TestResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: Headers;
  private readonly payload: string | null;

  constructor(payload: string | null, init: ResponseInit = {}) {
    this.payload = payload;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = new Headers(init.headers);
  }

  async json(): Promise<unknown> {
    return JSON.parse(this.payload ?? "");
  }
}

if (!globalThis.Response) Object.assign(globalThis, { Response: TestResponse });
