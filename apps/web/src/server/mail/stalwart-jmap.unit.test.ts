import http from "node:http";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const { mockUploadUrl } = vi.hoisted(() => ({
  mockUploadUrl: vi.fn(async () => "http://storage.test/upload"),
}));

vi.mock("~/server/service/storage-service", () => ({
  getDocumentUploadUrl: mockUploadUrl,
}));
import {
  decryptMailboxCredential,
  encryptMailboxCredential,
} from "./mailbox-store-crypto";
import { StalwartJmapClient } from "./stalwart-jmap";
import { syncStalwartMailbox } from "./stalwart-mailbox-sync";
import {
  mailboxLabelIdFromStalwartKeyword,
  stalwartLabelKeyword,
} from "./stalwart-labels";

const servers: http.Server[] = [];

describe("Stalwart label keywords", () => {
  it("round-trips DZ23 label ids and ignores unrelated keywords", () => {
    expect(stalwartLabelKeyword("clabel123")).toBe("dz23-label-clabel123");
    expect(mailboxLabelIdFromStalwartKeyword("dz23-label-clabel123")).toBe(
      "clabel123",
    );
    expect(mailboxLabelIdFromStalwartKeyword("$flagged")).toBeNull();
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

describe("mailbox store credentials", () => {
  it("round-trips encrypted credentials without storing them in plaintext", () => {
    const plaintext = "alice@example.test:generated-password";
    const ciphertext = encryptMailboxCredential(plaintext);

    expect(ciphertext).not.toContain(plaintext);
    expect(decryptMailboxCredential(ciphertext)).toBe(plaintext);
  });
});

describe("StalwartJmapClient", () => {
  it("provisions and destroys an account through mediated JMAP", async () => {
    const requests: Array<Record<string, any>> = [];
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = chunks.length
          ? (JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              methodCalls: Array<[string, Record<string, any>, string]>;
            })
          : undefined;
        if (body) requests.push(body);
        const call = body?.methodCalls[0];
        const method = call?.[0];
        const responseBody =
          method === "x:Domain/get"
            ? {
                methodResponses: [["x:Domain/get", { list: [] }, "domain-get"]],
              }
            : method === "x:Domain/set"
              ? {
                  methodResponses: [
                    [
                      "x:Domain/set",
                      { created: { newDomain: { id: "domain-1" } } },
                      "domain-create",
                    ],
                  ],
                }
              : method === "x:Account/query"
                ? {
                    methodResponses: [
                      ["x:Account/query", { ids: [] }, "account-query"],
                    ],
                  }
                : method === "x:Account/set" && call?.[1].create
                  ? {
                      methodResponses: [
                        [
                          "x:Account/set",
                          { created: { newAccount: { id: "account-1" } } },
                          "account-create",
                        ],
                      ],
                    }
                  : method === "Email/set"
                    ? {
                        methodResponses: [
                          ["Email/set", { updated: {} }, "email-update"],
                        ],
                      }
                    : {
                        methodResponses: [
                          ["x:Account/set", {}, "account-destroy"],
                        ],
                      };
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(responseBody));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );
    const account = await client.provisionAccount(
      "alice@example.test",
      BigInt(1024),
    );
    await client.updateEmail("account-1", "email-1", {
      keywords: { $seen: true },
    });
    await client.deleteAccount(account.accountId);

    expect(account.accountId).toBe("account-1");
    expect(account.credential).toMatch(/^alice@example\.test:/);
    expect(requests.map((request) => request.methodCalls[0][0])).toEqual([
      "x:Domain/get",
      "x:Domain/set",
      "x:Account/query",
      "x:Account/set",
      "Email/set",
      "x:Account/set",
    ]);
  });

  it("rejects an existing account before issuing a duplicate create", async () => {
    const methods: string[] = [];
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          methodCalls: Array<[string, Record<string, any>, string]>;
        };
        const call = body.methodCalls[0];
        if (!call) throw new Error("missing JMAP method call");
        methods.push(call[0]);
        const isDomainGet = call[0] === "x:Domain/get";
        const methodName = isDomainGet ? "x:Domain/get" : "x:Account/query";
        const payload = isDomainGet
          ? { list: [{ id: "domain-1", name: "example.test" }] }
          : { ids: ["existing-account"] };
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({ methodResponses: [[methodName, payload, call[2]]] }),
        );
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );

    await expect(
      client.provisionAccount("alice@example.test", BigInt(1024)),
    ).rejects.toMatchObject({
      name: "StalwartJmapError",
      message: "Stalwart account already exists",
    });
    expect(methods).toEqual(["x:Domain/get", "x:Account/query"]);
  });

  it("recovers a matching saga account without creating a duplicate", async () => {
    const methods: string[] = [];
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          methodCalls: Array<[string, Record<string, any>, string]>;
        };
        const call = body.methodCalls[0];
        if (!call) throw new Error("missing JMAP method call");
        methods.push(call[0]);
        const responseBody =
          call[0] === "x:Domain/get"
            ? {
                methodResponses: [
                  [
                    "x:Domain/get",
                    { list: [{ id: "domain-1", name: "example.test" }] },
                    call[2],
                  ],
                ],
              }
            : call[0] === "x:Account/query"
              ? {
                  methodResponses: [
                    ["x:Account/query", { ids: ["account-1"] }, call[2]],
                  ],
                }
              : call[0] === "x:Account/get"
                ? {
                    methodResponses: [
                      [
                        "x:Account/get",
                        {
                          list: [
                            {
                              id: "account-1",
                              description: `DZ23 mailbox ${createHash("sha256").update("saga-key").digest("hex")}`,
                            },
                          ],
                        },
                        call[2],
                      ],
                    ],
                  }
                : {
                    methodResponses: [
                      [
                        "x:Account/set",
                        { updated: { "account-1": {} } },
                        call[2],
                      ],
                    ],
                  };
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(responseBody));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );
    const account = await client.provisionAccount(
      "alice@example.test",
      BigInt(1024),
      "saga-key",
    );

    expect(account.accountId).toBe("account-1");
    expect(account.credential).toMatch(/^alice@example\.test:/);
    expect(methods).toEqual([
      "x:Domain/get",
      "x:Account/query",
      "x:Account/get",
      "x:Account/set",
    ]);
  });

  it("rejects a JMAP account deletion error returned with HTTP 200", async () => {
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          methodResponses: [
            ["error", { type: "accountNotFound" }, "account-destroy"],
          ],
        }),
      );
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );

    await expect(client.deleteAccount("account-1")).rejects.toMatchObject({
      name: "StalwartJmapError",
      message: "Stalwart JMAP error for account-destroy",
    });
  });

  it("suspends and restores an account without destroying its data", async () => {
    const calls: Array<[string, Record<string, any>, string]> = [];
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          methodCalls: Array<[string, Record<string, any>, string]>;
        };
        const call = body.methodCalls[0];
        if (!call) throw new Error("missing JMAP method call");
        calls.push(call);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            methodResponses: [
              ["x:Account/set", { updated: { "account-1": {} } }, call[2]],
            ],
          }),
        );
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );
    await client.suspendAccount("account-1");
    await client.restoreAccount("account-1");

    expect(calls).toHaveLength(2);
    const [suspendCall, restoreCall] = calls;
    if (!suspendCall || !restoreCall) throw new Error("missing account calls");
    expect(suspendCall[1].update).toEqual({
      "account-1": {
        permissions: {
          "@type": "Merge",
          enabledPermissions: {},
          disabledPermissions: {
            authenticate: true,
            emailReceive: true,
            emailSend: true,
          },
        },
      },
    });
    expect(restoreCall[1].update).toEqual({
      "account-1": { permissions: { "@type": "Inherit" } },
    });
  });

  it("projects JMAP mail into the tenant-scoped mailbox projection", async () => {
    const server = http.createServer((request, response) => {
      const finish = (body: unknown) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (request.method === "GET" && request.url?.includes("/download/")) {
        response.writeHead(200, { "content-type": "application/octet-stream" });
        response.end(Buffer.from("attachment-bytes"));
        return;
      }
      if (request.method === "GET") {
        finish({
          primaryAccounts: { "urn:ietf:params:jmap:mail": "account-1" },
        });
        return;
      }
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          methodCalls: Array<[string, Record<string, any>, string]>;
        };
        const method = body.methodCalls[0]?.[0];
        if (method === "Mailbox/get") {
          finish({
            methodResponses: [
              [
                "Mailbox/get",
                { list: [{ id: "inbox-1", role: "inbox", name: "Inbox" }] },
                "mailboxes",
              ],
            ],
          });
        } else if (method === "Email/query") {
          finish({
            methodResponses: [["Email/query", { ids: ["email-1"] }, "query"]],
          });
        } else {
          finish({
            methodResponses: [
              [
                "Email/get",
                {
                  list: [
                    {
                      id: "email-1",
                      messageId: ["<message-1@example.test>"],
                      threadId: "thread-1",
                      mailboxIds: { "inbox-1": true },
                      keywords: { $seen: true, "dz23-label-clabel123": true },
                      from: [{ email: "sender@example.test" }],
                      to: [{ email: "alice@example.test" }],
                      subject: "Ação recebida",
                      receivedAt: "2026-12-13T00:00:00.000Z",
                      size: 42,
                      bodyValues: {
                        "1": { type: "text/plain", value: "corpo" },
                      },
                      bodyStructure: {
                        type: "multipart/mixed",
                        subParts: [
                          { type: "text/plain" },
                          {
                            type: "text/plain",
                            blobId: "blob-1",
                            name: "report.txt",
                            disposition: "attachment",
                            size: 16,
                          },
                        ],
                      },
                    },
                  ],
                },
                "emails",
              ],
            ],
          });
        }
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    const upsert = vi.fn().mockResolvedValue({ id: "c-projected" });
    const findUnique = vi.fn().mockResolvedValue(null);
    const deleteMany = vi.fn();
    const create = vi.fn();
    const labelFindMany = vi.fn().mockResolvedValue([{ id: "clabel123" }]);
    const messageLabelDeleteMany = vi.fn();
    const messageLabelCreate = vi.fn();
    const count = await syncStalwartMailbox(
      {
        $executeRaw: vi.fn().mockResolvedValue(1),
        $transaction: vi.fn(async (operations: unknown) =>
          typeof operations === "function"
            ? operations({
                $executeRaw: vi.fn().mockResolvedValue(1),
                mailboxMessage: { upsert },
                mailboxMessageAttachment: { deleteMany, createMany: create },
                mailboxMessageLabel: {
                  deleteMany: messageLabelDeleteMany,
                  create: messageLabelCreate,
                },
              })
            : Promise.all(operations as Promise<unknown>[]),
        ),
        mailboxMessage: { findUnique, upsert },
        mailboxMessageAttachment: { deleteMany, createMany: create },
        mailboxLabel: { findMany: labelFindMany },
        mailboxMessageLabel: {
          deleteMany: messageLabelDeleteMany,
          create: messageLabelCreate,
        },
      } as any,
      {
        id: "c-mailbox",
        teamId: 7,
        storeAccountId: "account-1",
        storeCredentialCiphertext: encryptMailboxCredential(
          "alice@example.test:password",
        ),
      },
      `http://127.0.0.1:${address.port}`,
    );

    expect(count).toBe(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { storeEmailId: "email-1" },
        create: expect.objectContaining({
          mailboxId: "c-mailbox",
          storeMessageId: "<message-1@example.test>",
          folder: "INBOX",
          from: "sender@example.test",
          text: "corpo",
          isRead: true,
        }),
      }),
    );
    expect(mockUploadUrl).toHaveBeenCalledWith(
      expect.stringContaining("store-email-1"),
      "text/plain",
    );
    expect(create).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          messageId: "c-projected",
          filename: "report.txt",
          sizeBytes: 16,
          storageKey: expect.stringContaining("store-email-1"),
        }),
      ],
    });
    expect(messageLabelDeleteMany).toHaveBeenCalledWith({
      where: { messageId: "c-projected" },
    });
    expect(messageLabelCreate).toHaveBeenCalledWith({
      data: {
        messageId: "c-projected",
        labelId: "clabel123",
        mailboxId: "c-mailbox",
      },
    });
  });

  it("downloads a protected JMAP blob through the server-side client", async () => {
    const server = http.createServer((request, response) => {
      expect(request.url).toContain(
        "/jmap/download/account-1/blob-1/report.txt",
      );
      response.writeHead(200, { "content-type": "application/octet-stream" });
      response.end(Buffer.from("attachment-bytes"));
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "alice@example.test:password",
      `http://127.0.0.1:${address.port}`,
    );
    await expect(
      client.downloadBlob("account-1", "blob-1", "report.txt"),
    ).resolves.toEqual(Buffer.from("attachment-bytes"));
  });

  it("uploads a blob and creates an email through mediated JMAP", async () => {
    const received = {
      bytes: Buffer.alloc(0),
      email: undefined as Record<string, any> | undefined,
    };
    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        if (request.url?.includes("/jmap/upload/")) {
          received.bytes = Buffer.concat(chunks);
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ blobId: "blob-uploaded" }));
          return;
        }
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          methodCalls: Array<[string, Record<string, any>, string]>;
        };
        received.email = body.methodCalls[0]?.[1].create?.newEmail;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            methodResponses: [
              [
                "Email/set",
                { created: { newEmail: { id: "email-created" } } },
                "email-create",
              ],
            ],
          }),
        );
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const serverAddress = server.address();
    if (!serverAddress || typeof serverAddress === "string")
      throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "alice@example.test:password",
      `http://127.0.0.1:${serverAddress.port}`,
    );
    const blobId = await client.uploadBlob(
      "account-1",
      Buffer.from("file"),
      "text/plain",
    );
    const result = await client.createEmail("account-1", {
      bodyStructure: { type: "text/plain", partId: "1" },
      bodyValues: { "1": { value: "body" } },
      attachments: [{ blobId }],
    });

    expect(received.bytes).toEqual(Buffer.from("file"));
    expect(received.email).toMatchObject({
      attachments: [{ blobId: "blob-uploaded" }],
    });
    expect(
      (result.created as Record<string, { id: string }>).newEmail?.id,
    ).toBe("email-created");
  });
});
