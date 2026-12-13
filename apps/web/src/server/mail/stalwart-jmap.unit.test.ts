import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decryptMailboxCredential,
  encryptMailboxCredential,
} from "./mailbox-store-crypto";
import { StalwartJmapClient } from "./stalwart-jmap";
import { syncStalwartMailbox } from "./stalwart-mailbox-sync";

const servers: http.Server[] = [];

afterEach(async () => {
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
            ? { methodResponses: [["x:Domain/get", { list: [] }, "domain-get"]] }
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
                      methodResponses: [["Email/set", { updated: {} }, "email-update"]],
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
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("server did not start");

    const client = new StalwartJmapClient(
      "admin:password",
      `http://127.0.0.1:${address.port}`,
    );
    const account = await client.provisionAccount(
      "alice@example.test",
      BigInt(1024),
    );
    await client.updateEmail("account-1", "email-1", {
      keywords: { "$seen": true },
    });
    await client.deleteAccount(account.accountId);

    expect(account.accountId).toBe("account-1");
    expect(account.credential).toMatch(/^alice@example\.test:/);
    expect(requests.map((request) => request.methodCalls[0][0])).toEqual([
      "x:Domain/get",
      "x:Domain/set",
      "x:Account/set",
      "Email/set",
      "x:Account/set",
    ]);
  });

  it("projects JMAP mail into the tenant-scoped mailbox projection", async () => {
    const server = http.createServer((request, response) => {
      const finish = (body: unknown) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
      };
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
                      threadId: "thread-1",
                      mailboxIds: { "inbox-1": true },
                      keywords: { "$seen": true },
                      from: [{ email: "sender@example.test" }],
                      to: [{ email: "alice@example.test" }],
                      subject: "Ação recebida",
                      receivedAt: "2026-12-13T00:00:00.000Z",
                      size: 42,
                      bodyValues: { "1": { type: "text/plain", value: "corpo" } },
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
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("server did not start");

    const upsert = vi.fn();
    const count = await syncStalwartMailbox(
      { mailboxMessage: { upsert } } as any,
      {
        id: "c-mailbox",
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
          folder: "INBOX",
          from: "sender@example.test",
          text: "corpo",
          isRead: true,
        }),
      }),
    );
  });
});
