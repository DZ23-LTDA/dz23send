import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCall, mockUploadBlob, mockDecrypt } = vi.hoisted(() => ({
  mockCall: vi.fn(),
  mockUploadBlob: vi.fn(),
  mockDecrypt: vi.fn(() => "alice@example.test:generated-password"),
}));

vi.mock("./mailbox-store-crypto", () => ({
  decryptMailboxCredential: mockDecrypt,
}));

vi.mock("./stalwart-jmap", () => ({
  StalwartJmapClient: class MockStalwartJmapClient {
    call = mockCall;
    uploadBlob = mockUploadBlob;
  },
  jmapMethodResult: (response: { methodResponses?: Array<[string, Record<string, any>, string]> }, tag: string) => {
    const method = response.methodResponses?.find((entry) => entry[2] === tag);
    if (!method) throw new Error(`missing ${tag}`);
    return method[1];
  },
}));

import {
  compileMailboxSieveFilter,
  listMailboxSieveScripts,
  saveMailboxSieveFilter,
  saveMailboxSieveScript,
} from "./stalwart-sieve";

const mailbox = {
  storeAccountId: "account-1",
  storeCredentialCiphertext: "encrypted-credential",
};

describe("Stalwart Sieve mediation", () => {
  beforeEach(() => {
    mockCall.mockReset();
    mockUploadBlob.mockReset();
    mockDecrypt.mockClear();
  });

  it("lists scripts through the mailbox credential and Sieve capability", async () => {
    mockCall.mockResolvedValueOnce({
      methodResponses: [["SieveScript/get", { list: [{ id: "script-1", isActive: true }] }, "sieve-list"]],
    });

    await expect(listMailboxSieveScripts(mailbox)).resolves.toEqual([
      { id: "script-1", isActive: true },
    ]);
    expect(mockDecrypt).toHaveBeenCalledWith("encrypted-credential");
    expect(mockCall).toHaveBeenCalledWith(
      ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:sieve"],
      expect.any(Array),
    );
  });

  it("compiles only the supported visual filter vocabulary", () => {
    expect(
      compileMailboxSieveFilter({
        field: "subject",
        operator: "contains",
        value: 'Invoice "urgent"',
        action: "archive",
      }),
    ).toContain('if header :contains "subject" "Invoice \\"urgent\\""');
    expect(
      compileMailboxSieveFilter({
        field: "from",
        operator: "is",
        value: "billing@example.test",
        action: "trash",
      }),
    ).toContain('fileinto "Trash";');
  });

  it("validates before creating and activating a script", async () => {
    mockUploadBlob.mockResolvedValueOnce("blob-1");
    mockCall
      .mockResolvedValueOnce({ methodResponses: [["SieveScript/validate", {}, "sieve-validate"]] })
      .mockResolvedValueOnce({ methodResponses: [["SieveScript/get", { list: [] }, "sieve-existing"]] })
      .mockResolvedValueOnce({
        methodResponses: [[
          "SieveScript/set",
          { created: { newScript: { id: "script-1", isActive: true } } },
          "sieve-save",
        ]],
      });

    await expect(
      saveMailboxSieveScript(mailbox, { name: "invoices", script: "keep;" }),
    ).resolves.toMatchObject({ id: "script-1", isActive: true });
    expect(mockUploadBlob).toHaveBeenCalledWith(
      "account-1",
      Buffer.from("keep;", "utf8"),
      "application/sieve",
    );
    expect(mockCall.mock.calls[0]?.[1]?.[0]?.[0]).toBe("SieveScript/validate");
    expect(mockCall.mock.calls[1]?.[1]?.[0]?.[0]).toBe("SieveScript/get");
    expect(mockCall.mock.calls[2]?.[1]?.[0]?.[0]).toBe("SieveScript/set");
  });

  it("resolves the real store destination role before saving a visual filter", async () => {
    mockCall
      .mockResolvedValueOnce({
        methodResponses: [[
          "Mailbox/get",
          { list: [{ id: "archive-1", name: "Arquivo", role: "archive" }] },
          "sieve-destination-get",
        ]],
      })
      .mockResolvedValueOnce({ methodResponses: [["SieveScript/validate", {}, "sieve-validate"]] })
      .mockResolvedValueOnce({ methodResponses: [["SieveScript/get", { list: [] }, "sieve-existing"]] })
      .mockResolvedValueOnce({
        methodResponses: [[
          "SieveScript/set",
          { created: { newScript: { id: "script-archive-1", isActive: true } } },
          "sieve-save",
        ]],
      });
    mockUploadBlob.mockResolvedValueOnce("blob-archive-1");

    await expect(
      saveMailboxSieveFilter(mailbox, {
        name: "arquivo",
        filter: {
          field: "subject",
          operator: "contains",
          value: "invoice",
          action: "archive",
        },
      }),
    ).resolves.toMatchObject({ id: "script-archive-1", isActive: true });
    expect(mockUploadBlob).toHaveBeenCalledWith(
      "account-1",
      expect.any(Buffer),
      "application/sieve",
    );
    expect(String(mockUploadBlob.mock.calls[0]?.[1])).toContain('fileinto "Arquivo";');
  });

  it("rejects redirect-capable scripts before upload", async () => {
    await expect(
      saveMailboxSieveScript(mailbox, {
        name: "unsafe",
        script: 'redirect "attacker@example.test";',
      }),
    ).rejects.toThrow("not allowed");
    expect(mockUploadBlob).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });
});
