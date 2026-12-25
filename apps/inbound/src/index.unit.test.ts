import { mkdtemp, rm } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CatchAllRateLimiter,
  DurableSpool,
  InboundWorker,
  createInboundSmtpServer,
  enabledRouteTargets,
  extractForwardingRouteHeader,
  FORWARDING_ROUTE_HEADER,
  hasForwardingLoopHeaders,
  isStructurallyValidDsn,
  normalizeEnvelopeMailFrom,
  recipientUsesCatchAll,
  routeRecipient,
  routeTargets,
  hasInboundPolicyChecks,
  runInboundPolicyChecks,
  type AliasTable,
  type InboundPolicy,
  type InboundMessage,
} from "./index.js";
import { mintSrsAddress, verifySrsAddress } from "./srs.js";
import { parseModuleSwitch } from "./module-switch.js";

const roots: string[] = [];
const table: AliasTable = {
  tenants: {
    "7": {
      aliases: { "alias@example.test": ["dest-a"] },
      catchAll: ["dest-catchall"],
      catchAllEnabled: false,
    },
  },
};

describe("SMTP envelope normalization", () => {
  it("accepts smtp-server address objects and legacy strings", () => {
    expect(normalizeEnvelopeMailFrom({ address: "sender@example.test" })).toBe(
      "sender@example.test",
    );
    expect(normalizeEnvelopeMailFrom("sender@example.test")).toBe(
      "sender@example.test",
    );
    expect(normalizeEnvelopeMailFrom({ address: "" })).toBeUndefined();
    expect(normalizeEnvelopeMailFrom(undefined)).toBeUndefined();
  });
});

describe("inbound quarantine re-scan policy boundary", () => {
  it("runs the same configured policy chain and exposes whether it is configured", async () => {
    const context = {
      tenantId: 7,
      recipient: "alias@example.test",
      remoteAddress: "192.0.2.10",
      raw: "Subject: rescan\n\nbody",
    };
    expect(hasInboundPolicyChecks(undefined)).toBe(false);
    await expect(runInboundPolicyChecks(undefined, context)).resolves.toEqual({
      action: "accept",
    });
    const order: string[] = [];
    const policy: InboundPolicy = {
      spf: () => {
        order.push("spf");
      },
      rspamd: () => {
        order.push("rspamd");
        return { action: "quarantine", reason: "score" };
      },
    };
    expect(hasInboundPolicyChecks(policy)).toBe(true);
    await expect(runInboundPolicyChecks(policy, context)).resolves.toMatchObject({
      action: "quarantine",
      reason: "score",
    });
    expect(order).toEqual(["spf", "rspamd"]);
  });
});

describe("forwarding route transport header", () => {
  it("extracts only the opaque route token and preserves signed content", () => {
    const token = "v1.fixture-token-that-still-needs-hmac-revalidation";
    const raw = [
      `${FORWARDING_ROUTE_HEADER}: ${token}`,
      "From: author@example.test",
      "DKIM-Signature: v=1; d=example.test; s=mail; bh=fixture",
      "Subject: preserve signed content",
      "",
      "body must remain unchanged",
    ].join("\r\n");

    expect(extractForwardingRouteHeader(raw)).toEqual({
      routeToken: token,
      raw: [
        "From: author@example.test",
        "DKIM-Signature: v=1; d=example.test; s=mail; bh=fixture",
        "Subject: preserve signed content",
        "",
        "body must remain unchanged",
      ].join("\r\n"),
    });
  });

  it("does not treat a public header as proof or parse forwarding history", () => {
    const raw = [
      `${FORWARDING_ROUTE_HEADER}: not-an-hmac-proof`,
      "X-DZ23-Forwarding-History: alias@example.test",
      "Subject: ordinary message",
      "",
      "body",
    ].join("\n");

    const parsed = extractForwardingRouteHeader(raw);

    // The inbound edge only transports this opaque value. The web delivery
    // endpoint must revalidate its HMAC before honoring it as route authority.
    expect(parsed.routeToken).toBe("not-an-hmac-proof");
    expect(parsed.raw).toContain(
      "X-DZ23-Forwarding-History: alias@example.test",
    );
  });
});

describe("inbound module switch parsing", () => {
  it.each([
    [undefined, true],
    ["true", true],
    ["false", false],
  ])("parses %s as %s", (value, expected) => {
    expect(parseModuleSwitch(value, "TEST_SWITCH")).toBe(expected);
  });

  it.each(["0", "FALSE", "disabled", "garbage", ""])(
    "rejects invalid value %s",
    (value) => {
      expect(() => parseModuleSwitch(value, "TEST_SWITCH")).toThrow(
        'TEST_SWITCH must be exactly "true" or "false"',
      );
    },
  );
});

describe("inbound module kill switches", () => {
  it("removes disabled module targets without affecting enabled targets", () => {
    expect(
      enabledRouteTargets(
        [
          { kind: "forward", id: "dest-a" },
          { kind: "mailbox", id: "mailbox-7" },
        ],
        { moduleForwardEnabled: false },
      ),
    ).toEqual([{ kind: "mailbox", id: "mailbox-7" }]);
  });

  it("fails closed when both inbound modules are disabled", () => {
    expect(
      enabledRouteTargets([{ kind: "forward", id: "dest-a" }], {
        moduleForwardEnabled: false,
        moduleMailboxEnabled: false,
      }),
    ).toEqual([]);
  });
});

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "dz23-inbound-"));
  roots.push(root);
  return { root, spool: new DurableSpool(join(root, "spool.json")) };
}

async function readLine(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      socket.off("error", onError);
      resolve(chunk.toString("utf8"));
    };
    const onError = (error: Error) => {
      socket.off("data", onData);
      reject(error);
    };
    socket.once("data", onData);
    socket.once("error", onError);
  });
}

async function sendSmtpMessage(
  port: number,
  recipient: string | string[],
  raw: string,
  mailFrom = "sender@example.test",
): Promise<string[]> {
  const socket = connect(port, "127.0.0.1");
  socket.on("error", () => undefined);
  const replies: string[] = [];
  try {
    replies.push(await readLine(socket));
    socket.write("HELO client.example.test\r\n");
    replies.push(await readLine(socket));
    socket.write(`MAIL FROM:<${mailFrom}>\r\n`);
    replies.push(await readLine(socket));
    for (const address of Array.isArray(recipient) ? recipient : [recipient]) {
      socket.write(`RCPT TO:<${address}>\r\n`);
      replies.push(await readLine(socket));
    }
    socket.write("DATA\r\n");
    replies.push(await readLine(socket));
    socket.write(`${raw.replace(/\n/g, "\r\n")}\r\n.\r\n`);
    replies.push(await readLine(socket));
    socket.write("QUIT\r\n");
    replies.push(await readLine(socket));
    return replies;
  } finally {
    socket.destroy();
  }
}

async function rejectSmtpRecipient(
  port: number,
  recipient: string,
): Promise<string> {
  const socket = connect(port, "127.0.0.1");
  socket.on("error", () => undefined);
  try {
    await readLine(socket);
    socket.write("HELO client.example.test\r\n");
    await readLine(socket);
    socket.write("MAIL FROM:<sender@example.test>\r\n");
    await readLine(socket);
    socket.write(`RCPT TO:<${recipient}>\r\n`);
    const reply = await readLine(socket);
    socket.write("QUIT\r\n");
    await readLine(socket);
    return reply;
  } finally {
    socket.destroy();
  }
}

async function listen(
  server: ReturnType<typeof createInboundSmtpServer>,
): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.server.address();
  if (!address || typeof address === "string")
    throw new Error("SMTP server did not bind");
  return address.port;
}

async function closeServer(server: ReturnType<typeof createInboundSmtpServer>) {
  await new Promise<void>((resolve) => server.close(resolve));
}

function message(overrides: Partial<InboundMessage> = {}): InboundMessage {
  return {
    id: "m1",
    tenantId: 7,
    recipient: "alias@example.test",
    raw: "Subject: test\r\n\r\nbody",
    ...overrides,
  };
}

describe("inbound routing and durable spool", () => {
  it.each([
    ["Auto-Submitted: auto-generated\r\n\r\nbody", true],
    ["Precedence: list\r\n\r\nbody", true],
    ["List-Id: <list.example.test>\r\n\r\nbody", true],
    ["Auto-Submitted: no\r\n\r\nbody", false],
    ["Subject: ordinary\r\n\r\nbody", false],
  ])("classifies forwarding loop headers", (raw, expected) => {
    expect(hasForwardingLoopHeaders(raw)).toBe(expected);
  });

  it("blocks automatic/list forwarding while preserving a mailbox target", async () => {
    const { spool } = await fixture();
    const dualTable: AliasTable = {
      tenants: {
        "7": {
          aliases: { "dual@example.test": ["dest-a"] },
          mailboxes: { "dual@example.test": ["mailbox-7"] },
        },
      },
    };
    const delivered: string[] = [];
    const worker = new InboundWorker(
      spool,
      dualTable,
      new Map([
        [
          "dest-a",
          {
            id: "dest-a",
            tenantId: 7,
            deliver: async () => {
              delivered.push("forward");
            },
          },
        ],
      ]),
      {
        deliverMailbox: async () => {
          delivered.push("mailbox");
        },
      },
    );

    await spool.enqueue(
      message({
        recipient: "dual@example.test",
        raw: "Auto-Submitted: auto-generated\r\nList-Id: <list.test>\r\n\r\nbody",
      }),
    );
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["mailbox"]);
    await expect(spool.records()).resolves.toEqual([]);
  });

  it("rejects a forwarding-only automatic message instead of retrying it forever", async () => {
    const { spool } = await fixture();
    const worker = new InboundWorker(spool, table, new Map(), {
      deliverDestination: async () => {
        throw new Error("should not forward");
      },
    });
    await spool.enqueue(message({ raw: "Precedence: bulk\r\n\r\nbody" }));
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 0,
      rejected: 1,
    });
    await expect(spool.records()).resolves.toEqual([]);
  });

  it("rejects SMTP recipients when their module kill switch is disabled", async () => {
    const { spool } = await fixture();
    const forwardServer = createInboundSmtpServer({
      table,
      spool,
      resolveTenant: () => 7,
      moduleForwardEnabled: false,
    });
    const forwardPort = await listen(forwardServer);
    await expect(
      rejectSmtpRecipient(forwardPort, "alias@example.test"),
    ).resolves.toMatch(/550.*recipient rejected/);
    await closeServer(forwardServer);

    const mailboxTable: AliasTable = {
      tenants: {
        "7": { aliases: {}, mailboxes: { "box@example.test": ["mailbox-7"] } },
      },
    };
    const mailboxServer = createInboundSmtpServer({
      table: mailboxTable,
      spool,
      resolveTenant: () => 7,
      mailboxDeliveryConfigured: true,
      moduleMailboxEnabled: false,
    });
    const mailboxPort = await listen(mailboxServer);
    await expect(
      rejectSmtpRecipient(mailboxPort, "box@example.test"),
    ).resolves.toMatch(/550.*recipient rejected/);
    await closeServer(mailboxServer);
  });

  it("combines mailbox and forwarding targets for the same address", async () => {
    const { spool } = await fixture();
    const dualTable: AliasTable = {
      tenants: {
        "7": {
          aliases: { "dual@example.test": ["dest-a"] },
          mailboxes: { "dual@example.test": ["mailbox-7"] },
        },
      },
    };
    expect(routeTargets(7, "DUAL@EXAMPLE.TEST", dualTable)).toEqual([
      { kind: "forward", id: "dest-a" },
      { kind: "mailbox", id: "mailbox-7" },
    ]);

    const delivered: string[] = [];
    const worker = new InboundWorker(
      spool,
      dualTable,
      new Map([
        [
          "dest-a",
          {
            id: "dest-a",
            tenantId: 7,
            deliver: async () => {
              delivered.push("forward");
            },
          },
        ],
      ]),
      {
        deliverMailbox: async (mailboxId) => {
          delivered.push(`mailbox:${mailboxId}`);
        },
      },
    );
    await spool.enqueue(message({ recipient: "dual@example.test" }));
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["forward", "mailbox:mailbox-7"]);
    expect(await spool.records()).toEqual([]);
  });

  it("retries only the pending mailbox after a partial forward succeeds", async () => {
    const { spool } = await fixture();
    const delivered: string[] = [];
    let mailboxAvailable = false;
    const dualTable: AliasTable = {
      tenants: {
        "7": {
          aliases: { "dual@example.test": ["forward-destination"] },
          mailboxes: { "dual@example.test": ["mailbox-7"] },
        },
      },
    };
    const worker = new InboundWorker(
      spool,
      dualTable,
      new Map([
        [
          "forward-destination",
          {
            id: "forward-destination",
            tenantId: 7,
            deliver: async () => {
              delivered.push("forward");
            },
          },
        ],
      ]),
      {
        deliverMailbox: async () => {
          if (!mailboxAvailable)
            throw new Error("MAILBOX_TEMPORARILY_UNAVAILABLE");
          delivered.push("mailbox");
        },
      },
    );

    await spool.enqueue(message({ recipient: "dual@example.test" }));
    await expect(worker.runOnce()).rejects.toThrow(
      "MAILBOX_TEMPORARILY_UNAVAILABLE",
    );
    expect(delivered).toEqual(["forward"]);
    expect((await spool.records())[0]?.deliveredDestinationIds).toEqual([
      "forward-destination",
    ]);

    mailboxAvailable = true;
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["forward", "mailbox"]);
    expect(await spool.records()).toEqual([]);
  });

  it("consumes a terminal forwarding rejection instead of retrying the loop", async () => {
    const { spool } = await fixture();
    const worker = new InboundWorker(spool, table, new Map(), {
      deliverDestination: async () => {
        throw new Error("INBOUND_FORWARDING_TERMINAL:FORWARDING_LOOP_DETECTED");
      },
    });

    await spool.enqueue(message({ recipient: "alias@example.test" }));
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(await spool.records()).toEqual([]);
  });

  it("keeps a forwarding spool record pending while forwarding is disabled", async () => {
    const { spool } = await fixture();
    const delivered: string[] = [];
    const worker = new InboundWorker(spool, table, new Map(), {
      moduleForwardEnabled: false,
      deliverDestination: async () => {
        delivered.push("forward");
      },
    });

    await spool.enqueue(message());
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 0,
      rejected: 0,
    });
    expect(delivered).toEqual([]);
    expect(await spool.records()).toHaveLength(1);

    const resumed = new InboundWorker(spool, table, new Map(), {
      moduleForwardEnabled: true,
      deliverDestination: async () => {
        delivered.push("forward");
      },
    });
    await expect(resumed.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["forward"]);
    expect(await spool.records()).toHaveLength(0);
  });

  it("keeps a mailbox spool record pending while mailbox is disabled", async () => {
    const { spool } = await fixture();
    const delivered: string[] = [];
    const mailboxTable: AliasTable = {
      tenants: {
        "7": { aliases: {}, mailboxes: { "box@example.test": ["mailbox-7"] } },
      },
    };
    const paused = new InboundWorker(spool, mailboxTable, new Map(), {
      moduleMailboxEnabled: false,
      deliverMailbox: async () => {
        delivered.push("mailbox");
      },
    });

    await spool.enqueue(message({ recipient: "box@example.test" }));
    await expect(paused.runOnce()).resolves.toEqual({
      delivered: 0,
      rejected: 0,
    });
    expect(delivered).toEqual([]);
    expect(await spool.records()).toHaveLength(1);

    const resumed = new InboundWorker(spool, mailboxTable, new Map(), {
      moduleMailboxEnabled: true,
      deliverMailbox: async () => {
        delivered.push("mailbox");
      },
    });
    await expect(resumed.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["mailbox"]);
    expect(await spool.records()).toHaveLength(0);
  });

  it("rejects mailbox-only RCPT when mailbox delivery is not configured", async () => {
    const { spool } = await fixture();
    const server = createInboundSmtpServer({
      table: {
        tenants: {
          "7": {
            aliases: {},
            mailboxes: { "mailbox@example.test": ["mailbox-7"] },
          },
        },
      },
      spool,
      resolveTenant: (recipient) =>
        recipient === "mailbox@example.test" ? 7 : undefined,
    });
    try {
      const port = await listen(server);
      await expect(
        rejectSmtpRecipient(port, "mailbox@example.test"),
      ).resolves.toMatch(/^550/);
      expect(await spool.records()).toEqual([]);
    } finally {
      await closeServer(server);
    }
  });

  it("resolves exact aliases per tenant and keeps catch-all disabled by default", () => {
    expect(routeRecipient(7, " Alias@Example.Test ", table)).toEqual([
      "dest-a",
    ]);
    expect(routeRecipient(8, "alias@example.test", table)).toEqual([]);
    expect(routeRecipient(7, "unknown@example.test", table)).toEqual([]);
    expect(recipientUsesCatchAll(7, "unknown@example.test", table)).toBe(false);
  });

  it("delivers each destination once and leaves failed work durable", async () => {
    const { spool } = await fixture();
    const delivered: string[] = [];
    await spool.enqueue(message());
    const worker = new InboundWorker(
      spool,
      { tenants: { "7": { aliases: { "alias@example.test": ["a", "b"] } } } },
      new Map([
        [
          "a",
          {
            id: "a",
            tenantId: 7,
            deliver: async () => {
              delivered.push("a");
            },
          },
        ],
        [
          "b",
          {
            id: "b",
            tenantId: 7,
            deliver: async () => {
              throw new Error("temporary");
            },
          },
        ],
      ]),
    );

    await expect(worker.runOnce()).rejects.toThrow("temporary");
    expect(delivered).toEqual(["a"]);
    expect((await spool.records())[0]?.deliveredDestinationIds).toEqual(["a"]);
  });

  it("uses the current route snapshot for dynamic destination delivery", async () => {
    const { spool } = await fixture();
    await spool.enqueue(message());
    let current: AliasTable = {
      tenants: { "7": { aliases: { "alias@example.test": ["dynamic"] } } },
    };
    const delivered: string[] = [];
    const worker = new InboundWorker(spool, table, new Map(), {
      getTable: () => current,
      deliverDestination: async (destinationId, inbound) => {
        delivered.push(`${destinationId}:${inbound.id}`);
      },
    });

    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual(["dynamic:m1"]);
    current = {
      tenants: {
        "7": { aliases: { "alias@example.test": ["new-destination"] } },
      },
    };
    expect(await spool.records()).toEqual([]);
  });

  it("serializes concurrent enqueues without losing a record", async () => {
    const { spool } = await fixture();
    await Promise.all([
      spool.enqueue(message({ id: "concurrent-a" })),
      spool.enqueue(
        message({ id: "concurrent-b", raw: "Subject: other\r\n\r\nbody" }),
      ),
    ]);
    expect((await spool.records()).map((record) => record.id).sort()).toEqual([
      "concurrent-a",
      "concurrent-b",
    ]);
  });

  it("rejects cross-tenant destinations and removes unknown recipients", async () => {
    const { spool } = await fixture();
    await spool.enqueue(message());
    const worker = new InboundWorker(
      spool,
      { tenants: { "7": { aliases: { "alias@example.test": ["a"] } } } },
      new Map([
        ["a", { id: "a", tenantId: 8, deliver: async () => undefined }],
      ]),
    );
    await expect(worker.runOnce()).rejects.toThrow(
      "INBOUND_DESTINATION_TENANT_MISMATCH",
    );
    expect((await spool.records()).length).toBe(1);

    const rejectedSpool = await fixture();
    await rejectedSpool.spool.enqueue(
      message({ id: "unknown", recipient: "missing@example.test" }),
    );
    const rejectedWorker = new InboundWorker(
      rejectedSpool.spool,
      table,
      new Map(),
    );
    await expect(rejectedWorker.runOnce()).resolves.toEqual({
      delivered: 0,
      rejected: 1,
    });
    expect(await rejectedSpool.spool.records()).toEqual([]);
  });

  it("accepts SMTP DATA into the tenant-scoped durable spool and routes it", async () => {
    const { root, spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: { "7": { aliases: { "inbox@example.test": ["dest-a"] } } },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      resolveTenant: (recipient) =>
        recipient === "inbox@example.test" ? 7 : undefined,
    });
    const delivered: string[] = [];
    try {
      const port = await listen(server);
      const replies = await sendSmtpMessage(
        port,
        "INBOX@EXAMPLE.TEST",
        "From: sender@example.test\nTo: inbox@example.test\nSubject: local inbound\n\nhello",
      );
      expect(replies[3]).toMatch(/^250/);
      expect(replies[5]).toMatch(/^250/);

      const records = await spool.records();
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        tenantId: 7,
        recipient: "inbox@example.test",
      });

      const worker = new InboundWorker(
        spool,
        smtpTable,
        new Map([
          [
            "dest-a",
            {
              id: "dest-a",
              tenantId: 7,
              deliver: async (inbound) => {
                delivered.push(inbound.raw);
              },
            },
          ],
        ]),
      );
      await expect(worker.runOnce()).resolves.toEqual({
        delivered: 1,
        rejected: 0,
      });
      expect(delivered).toHaveLength(1);
      await expect(spool.records()).resolves.toEqual([]);
    } finally {
      await closeServer(server);
    }
  });

  it("extracts the route header at DATA without rewriting the message body", async () => {
    const { spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: { "7": { aliases: { "inbox@example.test": ["dest-a"] } } },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      resolveTenant: (recipient) =>
        recipient === "inbox@example.test" ? 7 : undefined,
    });
    const routeToken = "v1.fixture-token-that-still-needs-hmac-revalidation";
    const raw = [
      `${FORWARDING_ROUTE_HEADER}: ${routeToken}`,
      "From: author@example.test",
      "DKIM-Signature: v=1; d=example.test; s=mail; bh=fixture",
      "Subject: preserve signed content",
      "",
      "body must remain unchanged",
    ].join("\n");
    try {
      const port = await listen(server);
      const replies = await sendSmtpMessage(port, "inbox@example.test", raw);
      expect(replies[5]).toMatch(/^250/);
      const [record] = await spool.records();
      expect(record?.routeToken).toBe(routeToken);
      expect(record?.raw.replace(/\r\n$/, "")).toBe(
        [
          "From: author@example.test",
          "DKIM-Signature: v=1; d=example.test; s=mail; bh=fixture",
          "Subject: preserve signed content",
          "",
          "body must remain unchanged",
        ].join("\r\n"),
      );
    } finally {
      await closeServer(server);
    }
  });

  it("accepts an empty MAIL FROM envelope for DSN delivery", async () => {
    const { spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: {
        "7": { aliases: { "postmaster@example.test": ["dest-dsn"] } },
      },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      resolveTenant: (recipient) =>
        recipient === "postmaster@example.test" ? 7 : undefined,
    });
    try {
      const port = await listen(server);
      const replies = await sendSmtpMessage(
        port,
        "postmaster@example.test",
        "From: <>\nTo: postmaster@example.test\nAuto-Submitted: auto-generated\nContent-Type: message/delivery-status\n\nReporting-MTA: dns; mx.example.test\nFinal-Recipient: rfc822; sender@example.test\n",
        "",
      );
      expect(replies[3]).toMatch(/^250/);
      expect(replies[5]).toMatch(/^250/);
      await expect(spool.records()).resolves.toHaveLength(1);
    } finally {
      await closeServer(server);
    }
  });

  it("rejects structurally forged DSNs and accepts a valid null-sender DSN", () => {
    const valid = [
      "Auto-Submitted: auto-generated",
      "Content-Type: message/delivery-status",
      "",
      "Reporting-MTA: dns; mx.example.test",
    ].join("\n");
    expect(isStructurallyValidDsn("", valid)).toBe(true);
    expect(isStructurallyValidDsn("forged@example.test", valid)).toBe(false);
    expect(
      isStructurallyValidDsn(
        "",
        valid.replace(
          "Auto-Submitted: auto-generated",
          "From: forged@example.test",
        ),
      ),
    ).toBe(false);
  });

  it("spools each envelope recipient without exposing a BCC address", async () => {
    const { spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: {
        "7": {
          aliases: {
            "visible@example.test": ["dest-visible"],
            "private@example.test": ["dest-private"],
          },
        },
      },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      resolveTenant: (recipient) =>
        recipient === "visible@example.test" ||
        recipient === "private@example.test"
          ? 7
          : undefined,
    });
    try {
      const port = await listen(server);
      const replies = await sendSmtpMessage(
        port,
        ["visible@example.test", "private@example.test"],
        "From: sender@example.test\nTo: visible@example.test\nSubject: bcc boundary\n\nhello",
      );
      expect(replies.filter((reply) => /^250/.test(reply))).toHaveLength(5);

      const records = await spool.records();
      expect(records).toHaveLength(2);
      expect(records.map((record) => record.recipient).sort()).toEqual([
        "private@example.test",
        "visible@example.test",
      ]);
      expect(
        records.every((record) => !record.raw.includes("private@example.test")),
      ).toBe(true);
      expect(new Set(records.map((record) => record.id)).size).toBe(2);
    } finally {
      await closeServer(server);
    }
  });

  it("deduplicates SMTP retries by Message-ID despite transport-added headers", async () => {
    const { spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: { "7": { aliases: { "inbox@example.test": ["dest-a"] } } },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      resolveTenant: (recipient) =>
        recipient === "inbox@example.test" ? 7 : undefined,
    });
    try {
      const port = await listen(server);
      const first = [
        "Received: from first-hop",
        "Message-ID: <retry@example.test>",
        "Subject: retry",
        "",
        "body",
      ].join("\r\n");
      const second = first.replace("first-hop", "second-hop");
      await sendSmtpMessage(port, "inbox@example.test", first);
      await sendSmtpMessage(port, "inbox@example.test", second);
      expect(await spool.records()).toHaveLength(1);
    } finally {
      await closeServer(server);
    }
  });

  it("rewrites the forwarded MAIL FROM with tenant-bound SRS when configured", async () => {
    const { spool } = await fixture();
    const secret = { id: "current", value: "local-test-secret-0123456789" };
    const signedRaw = [
      "From: author@example.test",
      "Reply-To: replies@example.test",
      "DKIM-Signature: v=1; d=example.test; s=mail; bh=fixture",
      "Subject: preserve signed content",
      "",
      "body must remain unchanged",
    ].join("\r\n");
    await spool.enqueue({
      ...message({ recipient: "alias@example.test", raw: signedRaw }),
      mailFrom: "sender@example.test",
    });
    let outbound: InboundMessage | undefined;
    const worker = new InboundWorker(
      spool,
      {
        tenants: {
          "7": {
            aliases: { "alias@example.test": ["forward"] },
            forwardingDestinations: {
              forward: {
                forwardingDomain: "forward.example.test",
                srsSecrets: [secret],
              },
            },
          },
        },
      },
      new Map(),
      {
        deliverDestination: async (_destinationId, inbound) => {
          outbound = inbound;
        },
      },
    );
    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(outbound?.mailFrom).toBeTruthy();
    expect(
      verifySrsAddress({
        address: outbound?.mailFrom ?? "",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
      }).originalSender,
    ).toBe("sender@example.test");
    expect(
      verifySrsAddress({
        address: outbound?.mailFrom ?? "",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
      }).correlationId,
    ).toBe("m1:forward");
    expect(outbound?.raw).toBe(signedRaw);
  });

  it("consumes only an authenticated forwarding DSN and delivers its correlation", async () => {
    const { spool } = await fixture();
    const secret = { id: "current", value: "local-test-secret-0123456789" };
    const now = Math.floor(Date.now() / 1000);
    const finalRecipient = mintSrsAddress({
      originalSender: "sender@example.test",
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [secret],
      correlationId: "m1:forward",
      now,
    });
    await spool.enqueue(
      message({
        mailFrom: "",
        raw: [
          "From: <>",
          "Auto-Submitted: auto-generated",
          "Content-Type: message/delivery-status",
          "",
          "Reporting-MTA: dns; mx.example.test",
          `Final-Recipient: rfc822; ${finalRecipient}`,
        ].join("\r\n"),
      }),
    );
    const delivered: Array<{ messageId: string; destinationId: string }> = [];
    const worker = new InboundWorker(
      spool,
      {
        tenants: {
          "7": {
            aliases: {},
            forwardingDestinations: {
              forward: {
                forwardingDomain: "forward.example.test",
                srsSecrets: [secret],
              },
            },
          },
        },
      },
      new Map(),
      {
        deliverBounce: async ({ messageId, destinationId }) => {
          delivered.push({ messageId, destinationId });
        },
      },
    );

    await expect(worker.runOnce()).resolves.toEqual({
      delivered: 1,
      rejected: 0,
    });
    expect(delivered).toEqual([{ messageId: "m1", destinationId: "forward" }]);
    await expect(spool.records()).resolves.toEqual([]);
  });

  it("rejects unknown RCPT before DATA and oversized DATA without persistence", async () => {
    const { spool } = await fixture();
    const smtpTable: AliasTable = {
      tenants: { "7": { aliases: { "inbox@example.test": ["dest-a"] } } },
    };
    const server = createInboundSmtpServer({
      table: smtpTable,
      spool,
      maxMessageBytes: 32,
      resolveTenant: (recipient) =>
        recipient === "inbox@example.test" ? 7 : undefined,
    });
    try {
      const port = await listen(server);
      const rejected = await rejectSmtpRecipient(port, "unknown@example.test");
      expect(rejected).toMatch(/^550/);
      expect(await spool.records()).toEqual([]);

      const oversized = await sendSmtpMessage(
        port,
        "inbox@example.test",
        "Subject: this message is larger than the configured limit\n\nbody",
      );
      expect(oversized[5]).toMatch(/^552/);
      expect(await spool.records()).toEqual([]);
    } finally {
      await closeServer(server);
    }
  });

  it("rate-limits catch-all RCPT attempts after the configured window budget", async () => {
    const { spool } = await fixture();
    const catchAllTable: AliasTable = {
      tenants: {
        "7": {
          aliases: {},
          catchAll: ["dest-catchall"],
          catchAllEnabled: true,
        },
      },
    };
    const server = createInboundSmtpServer({
      table: catchAllTable,
      spool,
      resolveTenant: () => 7,
      catchAllPolicy: { windowMs: 60_000, maxRecipients: 1, tarpitMs: 5 },
    });
    try {
      const port = await listen(server);
      const startedAt = Date.now();
      const accepted = await sendSmtpMessage(
        port,
        "first@example.test",
        "Subject: catch-all\n\nbody",
      );
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(4);
      expect(accepted[3]).toMatch(/^250/);
      expect(accepted[5]).toMatch(/^250/);
      await expect(
        rejectSmtpRecipient(port, "second@example.test"),
      ).resolves.toMatch(/^451/);
      expect(await spool.records()).toHaveLength(1);
    } finally {
      await closeServer(server);
    }
  });

  it("keeps catch-all budgets independent for each tenant and source address", () => {
    let now = 1_000;
    const limiter = new CatchAllRateLimiter(
      { windowMs: 60_000, maxRecipients: 1, tarpitMs: 0 },
      () => now,
    );

    expect(limiter.consume("7:192.0.2.10").allowed).toBe(true);
    expect(limiter.consume("7:192.0.2.10").allowed).toBe(false);
    expect(limiter.consume("8:192.0.2.10").allowed).toBe(true);
    expect(limiter.consume("7:192.0.2.11").allowed).toBe(true);

    now += 60_001;
    expect(limiter.consume("7:192.0.2.10").allowed).toBe(true);
  });

  it("runs policy stages in order and quarantines before spool", async () => {
    const { spool } = await fixture();
    const events: string[] = [];
    const policy: InboundPolicy = {
      onConnection: () => {
        events.push("connection");
      },
      onRecipient: () => {
        events.push("recipient");
      },
      spf: () => {
        events.push("spf");
      },
      dkim: () => {
        events.push("dkim");
      },
      dmarc: () => {
        events.push("dmarc");
      },
      rspamd: () => {
        events.push("rspamd");
        return { action: "quarantine", reason: "fixture score" };
      },
      av: () => {
        events.push("av");
      },
      quarantine: async () => {
        events.push("quarantine");
      },
    };
    const server = createInboundSmtpServer({
      table,
      spool,
      policy,
      resolveTenant: (recipient) =>
        recipient === "alias@example.test" ? 7 : undefined,
    });
    try {
      const port = await listen(server);
      const replies = await sendSmtpMessage(
        port,
        "alias@example.test",
        "Subject: policy\n\nbody",
      );
      expect(replies[5]).toMatch(/^250/);
      expect(events).toEqual([
        "connection",
        "recipient",
        "spf",
        "dkim",
        "dmarc",
        "rspamd",
        "av",
        "quarantine",
      ]);
      expect(await spool.records()).toEqual([]);
    } finally {
      await closeServer(server);
    }
  });
});
