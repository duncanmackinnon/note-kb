import { afterEach, describe, expect, it } from "vitest";

import { createBrowserId } from "./browser-id";

const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");

afterEach(() => {
  if (originalCryptoDescriptor) {
    Object.defineProperty(globalThis, "crypto", originalCryptoDescriptor);
  }
});

describe("createBrowserId", () => {
  it("uses randomUUID when the browser exposes it", () => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        randomUUID: () => "11111111-1111-4111-8111-111111111111",
      },
    });

    expect(createBrowserId()).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("falls back to getRandomValues when randomUUID is unavailable", () => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        getRandomValues: (bytes: Uint8Array) => {
          for (let index = 0; index < bytes.length; index += 1) {
            bytes[index] = index;
          }
          return bytes;
        },
      },
    });

    expect(createBrowserId()).toMatch(
      /^00010203-0405-4607-8809-0a0b0c0d0e0f$/,
    );
  });
});
