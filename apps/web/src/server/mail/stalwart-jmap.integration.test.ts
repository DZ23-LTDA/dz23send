import tls from "node:tls";
import { describe, expect, it } from "vitest";
import { env } from "~/env";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { encryptMailboxCredential } from "./mailbox-store-crypto";
import { saveMailboxSieveFilter } from "./stalwart-sieve";
import { runMailboxProvisioningSaga } from "./mailbox-provisioning-saga";
import { db } from "~/server/db";

const enabled = process.env.DZ23_STALWART_E2E === "true";

class ImapTlsProbe {
  private buffer = "";
  private readonly lines: string[] = [];
  private readonly socket: tls.TLSSocket;

  private constructor(socket: tls.TLSSocket) {
    this.socket = socket;
    socket.setEncoding("ascii");
    socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      while (this.buffer.includes("\r\n")) {
        const separator = this.buffer.indexOf("\r\n");
        this.lines.push(this.buffer.slice(0, separator));
        this.buffer = this.buffer.slice(separator + 2);
      }
    });
  }

  static connect(port: number) {
    return new Promise<ImapTlsProbe>((resolve, reject) => {
      const socket = tls.connect({
        host: "127.0.0.1",
        port,
        rejectUnauthorized: false,
      });
      socket.once("secureConnect", () => resolve(new ImapTlsProbe(socket)));
      socket.once("error", reject);
    });
  }

  async readUntil(predicate: (line: string) => boolean, timeoutMs = 8_000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const matchIndex = this.lines.findIndex(predicate);
      if (matchIndex >= 0) return this.lines.splice(0, matchIndex + 1).at(-1)!;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`IMAP response timeout; buffered=${this.lines.join(" | ")}`);
  }

  send(command: string) {
    this.socket.write(`${command}\r\n`);
  }

  close() {
    this.socket.destroy();
  }
}

describe.skipIf(!enabled)("Stalwart JMAP runtime", () => {
  it("lists provisioned mailbox accounts for control-plane reconciliation", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const address = `reconcile-${Date.now()}@probe.example.test`;
    const account = await admin.provisionAccount(address, BigInt(1024 * 1024));
    try {
      await expect(admin.listAccounts()).resolves.toContainEqual({
        accountId: account.accountId,
        address,
      });
    } finally {
      await admin.deleteAccount(account.accountId);
    }
  });

  it("compensates a real Stalwart account after a real Postgres persistence failure", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const address = `saga-fk-${Date.now()}@probe.example.test`;

    await expect(
      runMailboxProvisioningSaga({
        store: admin,
        address,
        quotaBytes: BigInt(1024 * 1024),
        persist: () =>
          db.mailbox.create({
            data: {
              teamId: 2147483647,
              address,
              quota: { create: { quotaBytes: BigInt(1024 * 1024) } },
            },
          }),
      }),
    ).rejects.toBeInstanceOf(Error);

    await expect(admin.listAccounts()).resolves.not.toContainEqual(
      expect.objectContaining({ address }),
    );
  });

  it("provisions, stores, searches, updates, and destroys a mailbox", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const address = `e2e-${Date.now()}@probe.example.test`;
    const account = await admin.provisionAccount(address, BigInt(1024 * 1024));
    try {
      const user = new StalwartJmapClient(account.credential);
      const session = await user.session();
      const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"] as
        | string
        | undefined;
      expect(accountId).toBe(account.accountId);
      if (!accountId) throw new Error("Stalwart did not return a mail account id");
      const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
      const sieveUsing = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:sieve"];
      const sieveScript = [
        'require ["fileinto"];',
        'if header :contains "subject" "Sieve" {',
        '  fileinto "Archive";',
        "}",
        "",
      ].join("\r\n");
      const sieveBlobId = await user.uploadBlob(
        accountId,
        Buffer.from(sieveScript, "utf8"),
        "application/sieve",
      );
      await expect(
        user.call(sieveUsing, [
          ["SieveScript/validate", { accountId, blobId: sieveBlobId }, "sieve-validate"],
        ]),
      ).resolves.toBeDefined();
      const sieveSet = jmapMethodResult(
        await user.call(sieveUsing, [
          [
            "SieveScript/set",
            {
              accountId,
              create: {
                dz23Filter: { name: "dz23-e2e-filter", blobId: sieveBlobId },
              },
              onSuccessActivateScript: "#dz23Filter",
            },
            "sieve-set",
          ],
        ]),
        "sieve-set",
      );
      const sieveId = (sieveSet.created as Record<string, { id?: string }>).dz23Filter?.id;
      expect(sieveId).toBeTruthy();
      const sieveFetched = jmapMethodResult(
        await user.call(sieveUsing, [
          [
            "SieveScript/get",
            { accountId, ids: [sieveId], properties: ["id", "name", "isActive"] },
            "sieve-get",
          ],
        ]),
        "sieve-get",
      ).list as Array<{ id: string; name?: string; isActive?: boolean }>;
      expect(sieveFetched[0]).toMatchObject({
        id: sieveId,
        name: "dz23-e2e-filter",
        isActive: true,
      });
      await expect(
        user.call(sieveUsing, [
          [
            "SieveScript/set",
            { accountId, onSuccessDeactivateScript: true, destroy: [sieveId] },
            "sieve-cleanup",
          ],
        ]),
      ).resolves.toBeDefined();
      const mailboxes = jmapMethodResult(
        await user.call(using, [
          ["Mailbox/get", { accountId, ids: null, properties: ["id", "role"] }, "mailboxes"],
        ]),
        "mailboxes",
      ).list as Array<{ id: string; role?: string }>;
      const inbox = mailboxes.find((mailbox) => mailbox.role === "inbox");
      const sent = mailboxes.find((mailbox) => mailbox.role === "sent");
      expect(inbox).toBeDefined();
      expect(sent).toBeDefined();
      const created = jmapMethodResult(
        await user.call(using, [
          [
            "Email/set",
            {
              accountId,
              create: {
                e2e: {
                  mailboxIds: { [inbox!.id]: true },
                  keywords: {},
                  from: [{ email: address }],
                  to: [{ email: address }],
                  subject: "DZ23 JMAP e2e",
                  bodyStructure: { type: "text/plain", partId: "1" },
                  bodyValues: { "1": { value: "mensagem e2e" } },
                },
              },
            },
            "create",
          ],
        ]),
        "create",
      );
      const emailId = (created.created as Record<string, { id?: string }>).e2e?.id;
      if (!emailId) throw new Error("Stalwart did not return the created email id");
      const attachmentBlobId = await user.uploadBlob(
        accountId,
        Buffer.from("attachment from real Stalwart"),
        "text/plain",
      );
      const attachmentEmail = await user.createEmail(accountId, {
        mailboxIds: { [inbox!.id]: true },
        keywords: { "$seen": true },
        from: [{ email: address }],
        to: [{ email: address }],
        subject: "DZ23 MIME attachment e2e",
        bodyStructure: {
          type: "multipart/mixed",
          subParts: [
            { type: "text/plain", partId: "1" },
            {
              type: "text/plain",
              name: "attachment.txt",
              disposition: "attachment",
              blobId: attachmentBlobId,
              size: Buffer.byteLength("attachment from real Stalwart"),
            },
          ],
        },
        bodyValues: { "1": { value: "body with attachment" } },
      });
      const attachmentEmailId = (attachmentEmail.created as Record<string, { id?: string }>).newEmail?.id;
      if (!attachmentEmailId) throw new Error("Stalwart did not return MIME email id");
      await expect(user.downloadBlob(accountId, attachmentBlobId, "attachment.txt")).resolves.toEqual(
        Buffer.from("attachment from real Stalwart"),
      );
      const original = jmapMethodResult(
        await user.call(using, [
          ["Email/get", { accountId, ids: [emailId], properties: ["id", "threadId", "messageId"] }, "original"],
        ]),
        "original",
      ).list as Array<{ id: string; threadId?: string; messageId?: string[] }>;
      const originalEmail = original[0];
      expect(originalEmail?.messageId?.[0]).toBeTruthy();
      const reply = await user.createEmail(accountId, {
        mailboxIds: { [inbox!.id]: true },
        keywords: { "$seen": true },
        from: [{ email: address }],
        to: [{ email: address }],
        subject: "Re: DZ23 JMAP e2e",
        inReplyTo: [originalEmail!.messageId![0]!],
        bodyStructure: { type: "text/plain", partId: "1" },
        bodyValues: { "1": { value: "reply body" } },
      });
      const replyId = (reply.created as Record<string, { id?: string }>).newEmail?.id;
      if (!replyId) throw new Error("Stalwart did not return reply id");
      const replyFetched = jmapMethodResult(
        await user.call(using, [
          [
            "Email/get",
            { accountId, ids: [replyId], properties: ["threadId", "inReplyTo"] },
            "reply-get",
          ],
        ]),
        "reply-get",
      ).list as Array<{ threadId?: string; inReplyTo?: string[] }>;
      expect(replyFetched[0]?.threadId).toBe(originalEmail?.threadId);
      expect(replyFetched[0]?.inReplyTo).toContain(originalEmail?.messageId?.[0]);

      const referenceMessageId = `<dz23-reference-reply-${Date.now()}@example.test>`;
      const referenceRaw = Buffer.from(
        [
          `From: ${address}`,
          `To: ${address}`,
          "Subject: Re: DZ23 JMAP e2e",
          `Message-ID: ${referenceMessageId}`,
          `In-Reply-To: ${originalEmail!.messageId![0]!}`,
          `References: ${originalEmail!.messageId![0]!}`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "",
          "reply imported with explicit References",
          "",
        ].join("\r\n"),
        "utf8",
      );
      const referenceBlob = await user.uploadBlob(accountId, referenceRaw, "message/rfc822");
      const referenceState = await user.emailState(accountId);
      if (!referenceState) throw new Error("Stalwart did not return state for References import");
      const importedReference = await user.importEmail(
        accountId,
        referenceBlob,
        { [inbox!.id]: true },
        { "$seen": true },
        referenceState,
      );
      const importedReferenceId = (importedReference.created as Record<string, { id?: string }>).importedEmail?.id;
      if (!importedReferenceId) throw new Error("Stalwart did not return References import id");
      const importedReferenceFetched = jmapMethodResult(
        await user.call(using, [
          [
            "Email/get",
            { accountId, ids: [importedReferenceId], properties: ["threadId", "inReplyTo", "references"] },
            "references-import-get",
          ],
        ]),
        "references-import-get",
      ).list as Array<{ threadId?: string; inReplyTo?: string[]; references?: string[] }>;
      expect(importedReferenceFetched[0]?.threadId).toBe(originalEmail?.threadId);
      expect(importedReferenceFetched[0]?.inReplyTo).toContain(originalEmail?.messageId?.[0]);
      expect(importedReferenceFetched[0]?.references).toContain(originalEmail?.messageId?.[0]);

      const sameSubjectWithoutReference = await user.createEmail(accountId, {
        mailboxIds: { [inbox!.id]: true },
        keywords: { "$seen": true },
        from: [{ email: "other-sender@example.test" }],
        to: [{ email: address }],
        subject: "DZ23 JMAP e2e",
        bodyStructure: { type: "text/plain", partId: "1" },
        bodyValues: { "1": { value: "same subject, independent message" } },
      });
      const sameSubjectId = (sameSubjectWithoutReference.created as Record<string, { id?: string }>).newEmail?.id;
      if (!sameSubjectId) throw new Error("Stalwart did not return same-subject email id");
      const sameSubjectFetched = jmapMethodResult(
        await user.call(using, [
          ["Email/get", { accountId, ids: [sameSubjectId], properties: ["threadId", "inReplyTo"] }, "same-subject"],
        ]),
        "same-subject",
      ).list as Array<{ threadId?: string; inReplyTo?: string[] }>;
      expect(sameSubjectFetched[0]?.threadId).toBeTruthy();
      expect(sameSubjectFetched[0]?.threadId).not.toBe(originalEmail?.threadId);
      expect(sameSubjectFetched[0]?.inReplyTo ?? []).toHaveLength(0);

      const idempotentRaw = Buffer.from(
        [
          `From: ${address}`,
          `To: ${address}`,
          "Subject: DZ23 idempotent import",
          "Message-ID: <dz23-idempotent-import@example.test>",
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "",
          "idempotent body",
          "",
        ].join("\r\n"),
        "utf8",
      );
      const idempotentBlob = await user.uploadBlob(accountId, idempotentRaw, "message/rfc822");
      const staleState = await user.emailState(accountId);
      if (!staleState) throw new Error("Stalwart did not return an Email state");
      const importedOnce = await user.importEmail(
        accountId,
        idempotentBlob,
        { [sent!.id]: true },
        { "$seen": true },
        staleState,
      );
      const firstId = (importedOnce.created as Record<string, { id?: string }>).importedEmail?.id;
      await expect(
        user.importEmail(
          accountId,
          idempotentBlob,
          { [sent!.id]: true },
          { "$seen": true },
          staleState,
        ),
      ).rejects.toThrow();
      const foundId = await user.findEmailByMessageId(
        accountId,
        sent!.id,
        "dz23-idempotent-import@example.test",
      );
      expect(firstId).toBeTruthy();
      expect(foundId).toBe(firstId);
      const query = jmapMethodResult(
        await user.call(using, [
          ["Email/query", { accountId, filter: { text: "JMAP e2e" } }, "query"],
        ]),
        "query",
      );
      expect((query.ids as string[]).includes(emailId)).toBe(true);
      await user.updateEmail(accountId, emailId, {
        keywords: { "$seen": true, "$flagged": true },
      });
      const fetched = jmapMethodResult(
        await user.call(using, [
          ["Email/get", { accountId, ids: [emailId], properties: ["keywords"] }, "get"],
        ]),
        "get",
      );
      expect((fetched.list as Array<{ keywords: Record<string, boolean> }>)[0]?.keywords).toMatchObject({
        "$seen": true,
        "$flagged": true,
      });
    } finally {
      await admin.deleteAccount(account.accountId);
    }
  });

  it("revokes a mailbox credential when the Stalwart account is destroyed", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const address = `revoke-${Date.now()}@probe.example.test`;
    const account = await admin.provisionAccount(address, BigInt(1024 * 1024));
    const user = new StalwartJmapClient(account.credential);

    await expect(user.session()).resolves.toBeDefined();
    await admin.deleteAccount(account.accountId);
    await expect(user.session()).rejects.toThrow();
  });

  it("enforces IMAP command rate and IDLE session timeouts", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    const imapPort = Number(process.env.DZ23_STALWART_IMAP_PORT ?? 19994);
    const userCredential = `alice@probe.example.test:${process.env.DZ23_STALWART_USER_PASSWORD}`;

    const limitsSet = await admin.call(using, [
      [
        "x:Imap/set",
        {
          update: {
            singleton: {
              maxConcurrentConnections: 4,
              rateLimit: { count: 3, period: 60_000 },
              idleTimeout: 2_000,
            },
          },
        },
        "imap-limits-set",
      ],
    ]);
    expect(limitsSet.methodResponses?.[0]?.[0]).toBe("x:Imap/set");
    const limitsReload = await admin.call(using, [
      [
        "x:Action/set",
        { create: { reload: { "@type": "ReloadSettings" } } },
        "imap-limits-reload",
      ],
    ]);
    expect(limitsReload.methodResponses?.[0]?.[0]).toBe("x:Action/set");
    const limitsRead = await admin.call(using, [
      ["x:Imap/get", { ids: ["singleton"] }, "imap-limits-get"],
    ]);
    expect(limitsRead.methodResponses?.[0]?.[0]).toBe("x:Imap/get");

    try {
      const rateProbe = await ImapTlsProbe.connect(imapPort);
      await rateProbe.readUntil((line) => line.startsWith("* OK"));
      rateProbe.send(`a1 LOGIN ${userCredential.split(":")[0]} ${userCredential.split(":")[1]}`);
      const loginResponse = await rateProbe.readUntil((line) => line.startsWith("a1 "));
      expect(loginResponse).toMatch(/^a1 OK/);
      const responses: string[] = [];
      for (let index = 0; index < 8; index += 1) {
        const tag = `r${index + 2}`;
        rateProbe.send(`${tag} STATUS INBOX (MESSAGES)`);
        responses.push(await rateProbe.readUntil((line) => line.startsWith(`${tag} `)));
        if (responses.at(-1)?.includes("LIMIT")) break;
      }
      rateProbe.close();
      expect(responses.some((line) => line.includes("NO") && line.includes("LIMIT"))).toBe(true);

      await admin.call(using, [
        [
          "x:Imap/set",
          {
            update: {
              singleton: {
                rateLimit: { count: 2_000, period: 60_000 },
                idleTimeout: 2_000,
              },
            },
          },
          "imap-rate-restore",
        ],
      ]);
      await admin.call(using, [
        [
          "x:Action/set",
          { create: { reload: { "@type": "ReloadSettings" } } },
          "imap-rate-restore-reload",
        ],
      ]);

      const idleProbe = await ImapTlsProbe.connect(imapPort);
      await idleProbe.readUntil((line) => line.startsWith("* OK"));
      idleProbe.send(`i1 LOGIN ${userCredential.split(":")[0]} ${userCredential.split(":")[1]}`);
      await idleProbe.readUntil((line) => line.startsWith("i1 "));
      idleProbe.send("i2 IDLE");
      await idleProbe.readUntil((line) => line.startsWith("+"));
      const timeoutLine = await idleProbe.readUntil((line) => line.startsWith("* BYE"), 6_000);
      idleProbe.close();
      expect(timeoutLine).toContain("BYE");
    } finally {
      await admin.call(using, [
        [
          "x:Imap/set",
          {
            update: {
              singleton: {
                maxConcurrentConnections: 16,
                rateLimit: { count: 2_000, period: 60_000 },
                idleTimeout: 1_800_000,
              },
            },
          },
          "imap-limits-restore",
        ],
      ]);
      await admin.call(using, [
        [
          "x:Action/set",
          { create: { reload: { "@type": "ReloadSettings" } } },
          "imap-limits-restore-reload",
        ],
      ]);
    }
  }, 15_000);

  it("compiles a DZ23 filter and moves a submitted message to Archive", async () => {
    const admin = new StalwartJmapClient(
      `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
    );
    const address = `sieve-${Date.now()}@probe.example.test`;
    const account = await admin.provisionAccount(address, BigInt(1024 * 1024));

    try {
      const user = new StalwartJmapClient(account.credential);
      const session = await user.session();
      const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"] as
        | string
        | undefined;
      if (!accountId) throw new Error("Stalwart did not return a mail account id");
      const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
      const sieveUsing = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:sieve"];
      const submissionUsing = [
        ...using,
        "urn:ietf:params:jmap:submission",
      ];

      const initialMailboxes = jmapMethodResult(
        await user.call(using, [
          [
            "Mailbox/get",
            { accountId, ids: null, properties: ["id", "role", "name"] },
            "mailboxes",
          ],
        ]),
        "mailboxes",
      ).list as Array<{ id: string; role?: string; name?: string }>;
      if (!initialMailboxes.some((mailbox) => mailbox.role === "archive")) {
        await user.call(using, [
          [
            "Mailbox/set",
            { accountId, create: { archive: { name: "Archive", role: "archive" } } },
            "archive-create",
          ],
        ]);
      }
      const mailboxes = jmapMethodResult(
        await user.call(using, [
          [
            "Mailbox/get",
            { accountId, ids: null, properties: ["id", "role", "name"] },
            "mailboxes-after-create",
          ],
        ]),
        "mailboxes-after-create",
      ).list as Array<{ id: string; role?: string; name?: string }>;
      const drafts = mailboxes.find((mailbox) => mailbox.role === "drafts");
      const archive = mailboxes.find((mailbox) => mailbox.role === "archive");
      expect(drafts).toBeDefined();
      expect(archive).toBeDefined();

      const saved = await saveMailboxSieveFilter(
        {
          storeAccountId: accountId,
          storeCredentialCiphertext: encryptMailboxCredential(account.credential),
        },
        {
          name: "dz23-e2e-archive-filter",
          filter: {
            field: "subject",
            operator: "contains",
            value: "DZ23 SIEVE EFFECT",
            action: "archive",
          },
        },
      );
      expect(saved).toMatchObject({ id: expect.any(String), isActive: true });

      const subject = `DZ23 SIEVE EFFECT ${Date.now()}`;
      const created = jmapMethodResult(
        await user.call(using, [
          [
            "Email/set",
            {
              accountId,
              create: {
                draft: {
                  mailboxIds: { [drafts!.id]: true },
                  keywords: { "$draft": true },
                  from: [{ email: address }],
                  to: [{ email: address }],
                  subject,
                  bodyStructure: { type: "text/plain", partId: "1" },
                  bodyValues: { "1": { value: "Sieve effect test" } },
                },
              },
            },
            "draft-create",
          ],
        ]),
        "draft-create",
      );
      const emailId = (created.created as Record<string, { id?: string }>).draft?.id;
      if (!emailId) throw new Error("Stalwart did not return the Sieve draft id");
      const identities = jmapMethodResult(
        await user.call(submissionUsing, [
          ["Identity/get", { accountId, ids: null }, "identities"],
        ]),
        "identities",
      ).list as Array<{ id: string }>;
      const identity = identities[0];
      if (!identity) throw new Error("Stalwart did not return a submission identity");
      jmapMethodResult(
        await user.call(submissionUsing, [
          [
            "EmailSubmission/set",
            {
              accountId,
              create: {
                submission: {
                  emailId,
                  identityId: identity.id,
                  envelope: {
                    mailFrom: { email: address },
                    rcptTo: [{ email: address }],
                  },
                },
              },
            },
            "submit",
          ],
        ]),
        "submit",
      );
      await new Promise((resolve) => setTimeout(resolve, 500));

      const matchingIds = jmapMethodResult(
        await user.call(using, [
          ["Email/query", { accountId, filter: { text: subject }, limit: 20 }, "query"],
        ]),
        "query",
      ).ids as string[];
      const matching = jmapMethodResult(
        await user.call(using, [
          [
            "Email/get",
            { accountId, ids: matchingIds, properties: ["mailboxIds", "subject"] },
            "matching",
          ],
        ]),
        "matching",
      ).list as Array<{ mailboxIds?: Record<string, boolean>; subject?: string }>;
      expect(matching.some((email) => email.mailboxIds?.[archive!.id])).toBe(true);

      const scripts = jmapMethodResult(
        await user.call(sieveUsing, [
          [
            "SieveScript/get",
            { accountId, ids: null, properties: ["id", "name", "isActive"] },
            "scripts",
          ],
        ]),
        "scripts",
      ).list as Array<{ id: string; name?: string }>;
      const script = scripts.find((candidate) => candidate.name === "dz23-e2e-archive-filter");
      if (script) {
        await user.call(sieveUsing, [
          [
            "SieveScript/set",
            { accountId, onSuccessDeactivateScript: true, destroy: [script.id] },
            "sieve-cleanup",
          ],
        ]);
      }
    } finally {
      await admin.deleteAccount(account.accountId);
    }
  });
});
