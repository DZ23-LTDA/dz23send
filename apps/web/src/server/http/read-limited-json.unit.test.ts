import { describe, expect, it } from "vitest";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "./read-limited-json";

describe("readLimitedJson", () => {
  it("reads a JSON request within the configured limit", async () => {
    await expect(
      readLimitedJson(
        new Request("http://localhost", {
          method: "POST",
          body: JSON.stringify({ ok: true }),
        }),
        64,
      ),
    ).resolves.toEqual({ ok: true });
  });

  it("rejects a declared body larger than the limit", async () => {
    const request = new Request("http://localhost", {
      method: "POST",
      headers: { "content-length": "65" },
      body: JSON.stringify({ ok: true }),
    });

    await expect(readLimitedJson(request, 64)).rejects.toBeInstanceOf(
      RequestBodyTooLargeError,
    );
  });

  it("rejects a chunked body after the stream crosses the limit", async () => {
    const request = new Request("http://localhost", {
      method: "POST",
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(32));
          controller.enqueue(new Uint8Array(33));
          controller.close();
        },
      }),
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    await expect(readLimitedJson(request, 64)).rejects.toBeInstanceOf(
      RequestBodyTooLargeError,
    );
  });
});
