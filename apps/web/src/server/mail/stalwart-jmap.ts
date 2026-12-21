import http from "node:http";
import https from "node:https";
import { createHash, randomBytes } from "node:crypto";
import { env } from "~/env";

type JmapMethodCall = [string, Record<string, unknown>, string];
type JmapResponse = {
  methodResponses?: Array<[string, Record<string, any>, string]>;
  [key: string]: any;
};

function provisioningMarker(provisioningKey: string) {
  return `DZ23 mailbox ${createHash("sha256").update(provisioningKey).digest("hex")}`;
}

export class StalwartJmapError extends Error {
  constructor(
    message: string,
    readonly response?: unknown,
  ) {
    super(message);
    this.name = "StalwartJmapError";
  }
}

function jsonResponse(response: string): JmapResponse {
  try {
    return JSON.parse(response) as JmapResponse;
  } catch {
    throw new StalwartJmapError("Stalwart returned invalid JSON");
  }
}

export function jmapMethodResult(response: JmapResponse, tag: string) {
  const method = response.methodResponses?.find((entry) => entry[2] === tag);
  if (!method) throw new StalwartJmapError(`Stalwart response missing ${tag}`);
  if (method[0] === "error") {
    throw new StalwartJmapError(`Stalwart JMAP error for ${tag}`, method[1]);
  }
  return method[1];
}

function requestJson(url: URL, credential: string, body?: string) {
  const transport = url.protocol === "https:" ? https : http;
  return new Promise<string>((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method: body ? "POST" : "GET",
        headers: {
          accept: "application/json",
          ...(body ? { "content-type": "application/json" } : {}),
          authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
        },
        ...(url.protocol === "https:" && env.STALWART_INSECURE_TLS
          ? { rejectUnauthorized: false }
          : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (
            (response.statusCode ?? 500) < 200 ||
            (response.statusCode ?? 500) >= 300
          ) {
            reject(
              new StalwartJmapError(
                `Stalwart HTTP ${response.statusCode}`,
                text,
              ),
            );
            return;
          }
          resolve(text);
        });
      },
    );
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}

function requestBytes(url: URL, credential: string) {
  const transport = url.protocol === "https:" ? https : http;
  return new Promise<Buffer>((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method: "GET",
        headers: {
          accept: "application/octet-stream",
          authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
        },
        ...(url.protocol === "https:" && env.STALWART_INSECURE_TLS
          ? { rejectUnauthorized: false }
          : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          if (
            (response.statusCode ?? 500) < 200 ||
            (response.statusCode ?? 500) >= 300
          ) {
            reject(
              new StalwartJmapError(`Stalwart HTTP ${response.statusCode}`),
            );
            return;
          }
          resolve(Buffer.concat(chunks));
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

function requestUpload(
  url: URL,
  credential: string,
  bytes: Buffer,
  contentType: string,
) {
  const transport = url.protocol === "https:" ? https : http;
  return new Promise<string>((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": contentType,
          "content-length": bytes.length,
          authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
        },
        ...(url.protocol === "https:" && env.STALWART_INSECURE_TLS
          ? { rejectUnauthorized: false }
          : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (
            (response.statusCode ?? 500) < 200 ||
            (response.statusCode ?? 500) >= 300
          ) {
            reject(
              new StalwartJmapError(
                `Stalwart HTTP ${response.statusCode}`,
                text,
              ),
            );
            return;
          }
          resolve(text);
        });
      },
    );
    request.on("error", reject);
    request.end(bytes);
  });
}

export class StalwartJmapClient {
  private readonly endpoint: URL;

  constructor(
    private readonly credential: string,
    baseUrl = env.STALWART_URL,
  ) {
    if (!baseUrl) throw new StalwartJmapError("STALWART_URL is not configured");
    this.endpoint = new URL("/jmap/", baseUrl);
  }

  async call(using: string[], methodCalls: JmapMethodCall[]) {
    const response = jsonResponse(
      await requestJson(
        this.endpoint,
        this.credential,
        JSON.stringify({ using, methodCalls }),
      ),
    );
    return response;
  }

  async session() {
    return jsonResponse(
      await requestJson(
        new URL("/jmap/session", this.endpoint),
        this.credential,
      ),
    );
  }

  async downloadBlob(accountId: string, blobId: string, name = "attachment") {
    const url = new URL(
      `/jmap/download/${encodeURIComponent(accountId)}/${encodeURIComponent(blobId)}/${encodeURIComponent(name)}`,
      this.endpoint,
    );
    return requestBytes(url, this.credential);
  }

  async uploadBlob(accountId: string, bytes: Buffer, contentType: string) {
    const url = new URL(
      `/jmap/upload/${encodeURIComponent(accountId)}/`,
      this.endpoint,
    );
    let response: { blobId?: string };
    try {
      response = JSON.parse(
        await requestUpload(url, this.credential, bytes, contentType),
      ) as { blobId?: string };
    } catch (error) {
      if (error instanceof StalwartJmapError) throw error;
      throw new StalwartJmapError("Stalwart returned invalid upload JSON");
    }
    if (!response.blobId)
      throw new StalwartJmapError("Stalwart upload returned no blob id");
    return response.blobId;
  }

  async createEmail(accountId: string, email: Record<string, unknown>) {
    const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
    return jmapMethodResult(
      await this.call(using, [
        [
          "Email/set",
          { accountId, create: { newEmail: email } },
          "email-create",
        ],
      ]),
      "email-create",
    );
  }

  async importEmail(
    accountId: string,
    blobId: string,
    mailboxIds: Record<string, boolean>,
    keywords: Record<string, boolean> = {},
    ifInState?: string,
  ) {
    const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
    return jmapMethodResult(
      await this.call(using, [
        [
          "Email/import",
          {
            accountId,
            emails: {
              importedEmail: { blobId, mailboxIds, keywords },
            },
            ...(ifInState ? { ifInState } : {}),
          },
          "email-import",
        ],
      ]),
      "email-import",
    );
  }

  async findEmailByMessageId(
    accountId: string,
    mailboxId: string,
    messageId: string,
  ) {
    const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
    const normalized = messageId.replace(/^<|>$/g, "");
    const pageSize = 200;
    for (let position = 0; ; position += pageSize) {
      const query = jmapMethodResult(
        await this.call(using, [
          [
            "Email/query",
            {
              accountId,
              filter: { inMailbox: mailboxId },
              limit: pageSize,
              position,
            },
            "message-id-query",
          ],
        ]),
        "message-id-query",
      );
      const ids = (query.ids as string[] | undefined) ?? [];
      if (!ids.length) return null;
      const fetched = jmapMethodResult(
        await this.call(using, [
          [
            "Email/get",
            { accountId, ids, properties: ["id", "messageId"] },
            "message-id-get",
          ],
        ]),
        "message-id-get",
      );
      const found = (
        fetched.list as Array<{ id: string; messageId?: string[] }> | undefined
      )?.find((email) =>
        email.messageId?.some(
          (value) => value.replace(/^<|>$/g, "") === normalized,
        ),
      )?.id;
      if (found) return found;
      if (ids.length < pageSize) return null;
    }
  }

  async emailState(accountId: string) {
    const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
    const result = jmapMethodResult(
      await this.call(using, [
        [
          "Email/get",
          { accountId, ids: [], properties: ["id"] },
          "email-state",
        ],
      ]),
      "email-state",
    );
    return result.state as string | undefined;
  }

  async provisionAccount(
    address: string,
    quotaBytes: bigint,
    provisioningKey?: string,
  ) {
    const separator = address.lastIndexOf("@");
    if (separator <= 0)
      throw new StalwartJmapError("Mailbox address has no domain");
    const localPart = address.slice(0, separator);
    const domain = address.slice(separator + 1);
    const password = randomBytes(32).toString("base64url");
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    const domains = jmapMethodResult(
      await this.call(using, [["x:Domain/get", { ids: null }, "domain-get"]]),
      "domain-get",
    );
    let domainId = (
      domains.list as Array<{ id: string; name: string }> | undefined
    )?.find((item) => item.name.toLowerCase() === domain.toLowerCase())?.id;
    if (!domainId) {
      const createdDomain = jmapMethodResult(
        await this.call(using, [
          [
            "x:Domain/set",
            {
              create: {
                newDomain: {
                  aliases: {},
                  certificateManagement: { "@type": "Manual" },
                  dnsManagement: { "@type": "Manual" },
                  name: domain,
                  subAddressing: { "@type": "Enabled" },
                },
              },
            },
            "domain-create",
          ],
        ]),
        "domain-create",
      );
      const createdDomainId = (
        createdDomain.created as Record<string, { id: string }>
      ).newDomain?.id;
      if (!createdDomainId)
        throw new StalwartJmapError("Stalwart did not return a domain id");
      domainId = createdDomainId;
    }
    const existing = jmapMethodResult(
      await this.call(using, [
        [
          "x:Account/query",
          { filter: { name: localPart, domainId } },
          "account-query",
        ],
      ]),
      "account-query",
    );
    const existingIds = (existing.ids as string[] | undefined) ?? [];
    if (existingIds.length > 0) {
      if (provisioningKey) {
        const accountDetails = jmapMethodResult(
          await this.call(using, [
            [
              "x:Account/get",
              {
                ids: existingIds,
                properties: ["id", "description"],
              },
              "account-get",
            ],
          ]),
          "account-get",
        );
        const marker = provisioningMarker(provisioningKey);
        const recovered = (
          (accountDetails.list as
            Array<{ id?: string; description?: string }> | undefined) ?? []
        ).find((item) => item.id && item.description === marker);
        if (recovered?.id) {
          jmapMethodResult(
            await this.call(using, [
              [
                "x:Account/set",
                {
                  update: {
                    [recovered.id]: {
                      "credentials/0/secret": password,
                      "quotas/maxDiskQuota": Number(quotaBytes),
                    },
                  },
                },
                "account-recover",
              ],
            ]),
            "account-recover",
          );
          return {
            accountId: recovered.id,
            credential: `${address}:${password}`,
          };
        }
      }
      throw new StalwartJmapError("Stalwart account already exists", {
        address,
        accountId: existingIds[0],
      });
    }
    const account = jmapMethodResult(
      await this.call(using, [
        [
          "x:Account/set",
          {
            create: {
              newAccount: {
                "@type": "User",
                aliases: {},
                credentials: {
                  "0": { "@type": "Password", secret: password },
                },
                domainId,
                ...(provisioningKey
                  ? { description: provisioningMarker(provisioningKey) }
                  : {}),
                encryptionAtRest: { "@type": "Disabled" },
                memberGroupIds: {},
                name: localPart,
                permissions: { "@type": "Inherit" },
                quotas: { maxDiskQuota: Number(quotaBytes) },
                roles: { "@type": "User" },
              },
            },
          },
          "account-create",
        ],
      ]),
      "account-create",
    );
    const created = account.created as
      Record<string, { id?: string }> | undefined;
    const accountId = created?.newAccount?.id;
    if (!accountId) {
      const notCreated = account.notCreated as
        Record<string, { type?: string }> | undefined;
      const errors = Object.values(notCreated ?? {})
        .map((item) => item.type)
        .filter(Boolean)
        .join(",");
      throw new StalwartJmapError(
        `Stalwart did not return an account id (keys=${Object.keys(account).join(",")}; errors=${errors || "none"})`,
      );
    }
    return { accountId, credential: `${address}:${password}` };
  }

  async deleteAccount(accountId: string) {
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    jmapMethodResult(
      await this.call(using, [
        ["x:Account/set", { destroy: [accountId] }, "account-destroy"],
      ]),
      "account-destroy",
    );
  }

  /**
   * Suspends a user without deleting its data. Stalwart models suspension by
   * disabling the account permissions rather than by an enabled flag.
   */
  async suspendAccount(accountId: string) {
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    jmapMethodResult(
      await this.call(using, [
        [
          "x:Account/set",
          {
            update: {
              [accountId]: {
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
            },
          },
          "account-suspend",
        ],
      ]),
      "account-suspend",
    );
  }

  /** Restores a previously suspended user while preserving its account id. */
  async restoreAccount(accountId: string) {
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    jmapMethodResult(
      await this.call(using, [
        [
          "x:Account/set",
          {
            update: { [accountId]: { permissions: { "@type": "Inherit" } } },
          },
          "account-restore",
        ],
      ]),
      "account-restore",
    );
  }

  /**
   * Lists mailbox accounts using the admin-only JMAP management surface.
   * Credentials are deliberately reduced to address + opaque account id
   * before leaving this boundary; passwords never enter reconciliation logs.
   */
  async listAccounts() {
    const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
    const domains = jmapMethodResult(
      await this.call(using, [["x:Domain/get", { ids: null }, "domain-list"]]),
      "domain-list",
    );
    const domainNames = new Map(
      (
        (domains.list as Array<{ id?: string; name?: string }> | undefined) ??
        []
      )
        .filter((domain): domain is { id: string; name: string } =>
          Boolean(domain.id && domain.name),
        )
        .map((domain) => [domain.id, domain.name]),
    );
    const accounts = jmapMethodResult(
      await this.call(using, [
        [
          "x:Account/get",
          { ids: null, properties: ["id", "name", "domainId", "roles"] },
          "account-list",
        ],
      ]),
      "account-list",
    );
    return (
      (accounts.list as
        | Array<{
            id?: string;
            name?: string;
            domainId?: string;
            roles?: string[];
          }>
        | undefined) ?? []
    )
      .filter(
        (account): account is { id: string; name: string; domainId: string } =>
          Boolean(account.id && account.name && account.domainId),
      )
      .map((account) => {
        const domain = domainNames.get(account.domainId);
        return domain
          ? { accountId: account.id, address: `${account.name}@${domain}` }
          : null;
      })
      .filter((account): account is { accountId: string; address: string } =>
        Boolean(account),
      );
  }

  async updateEmail(
    accountId: string,
    emailId: string,
    update: Record<string, unknown>,
  ) {
    const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
    return jmapMethodResult(
      await this.call(using, [
        [
          "Email/set",
          { accountId, update: { [emailId]: update } },
          "email-update",
        ],
      ]),
      "email-update",
    );
  }
}

export function stalwartAdminClient() {
  if (!env.STALWART_ADMIN_USER || !env.STALWART_ADMIN_PASSWORD) return null;
  return new StalwartJmapClient(
    `${env.STALWART_ADMIN_USER}:${env.STALWART_ADMIN_PASSWORD}`,
  );
}
