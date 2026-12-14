import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { decryptMailboxCredential } from "./mailbox-store-crypto";

const SIEVE_USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:sieve"];
const MAIL_USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
const UNSAFE_SIEVE_COMMAND = /\b(?:redirect|include|vacation|notify)\b/i;

type MailboxStoreIdentity = {
  storeAccountId: string | null;
  storeCredentialCiphertext: string | null;
};

function mailboxClient(mailbox: MailboxStoreIdentity) {
  if (!mailbox.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new Error("Mailbox is not provisioned in the Stalwart store");
  }
  return {
    accountId: mailbox.storeAccountId,
    client: new StalwartJmapClient(decryptMailboxCredential(mailbox.storeCredentialCiphertext)),
  };
}

type SieveDestination = { id: string; name: string; role: "archive" | "trash" };

async function resolveSieveDestination(
  client: StalwartJmapClient,
  accountId: string,
  action: MailboxSieveFilter["action"],
): Promise<SieveDestination | undefined> {
  if (action === "keep") return undefined;
  const role = action === "archive" ? "archive" : "trash";
  const fallbackName = action === "archive" ? "Archive" : "Trash";
  const mailboxes = jmapMethodResult(
    await client.call(MAIL_USING, [
      [
        "Mailbox/get",
        { accountId, ids: null, properties: ["id", "name", "role"] },
        "sieve-destination-get",
      ],
    ]),
    "sieve-destination-get",
  ).list as Array<{ id: string; name?: string; role?: string }>;
  const existing = mailboxes.find((mailbox) => mailbox.role === role);
  if (existing) return { id: existing.id, name: existing.name ?? fallbackName, role };

  const created = jmapMethodResult(
    await client.call(MAIL_USING, [
      [
        "Mailbox/set",
        { accountId, create: { destination: { name: fallbackName, role } } },
        "sieve-destination-create",
      ],
    ]),
    "sieve-destination-create",
  ).created as Record<string, { id?: string; name?: string; role?: string }> | undefined;
  const mailbox = created?.destination;
  if (!mailbox?.id) throw new Error(`Stalwart did not create the ${role} mailbox`);
  return { id: mailbox.id, name: mailbox.name ?? fallbackName, role };
}

export type MailboxSieveScript = {
  id: string;
  name?: string;
  isActive?: boolean;
};

export type MailboxSieveFilter = {
  field: "subject" | "from";
  operator: "contains" | "is";
  value: string;
  action: "archive" | "trash" | "keep";
};

function quoteSieveString(value: string) {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replace(/[\r\n]/g, " ")}"`;
}

export function compileMailboxSieveFilter(
  filter: MailboxSieveFilter,
  destinations: Partial<Record<"archive" | "trash", string>> = {},
) {
  const test = filter.operator === "is" ? ":is" : ":contains";
  const action =
    filter.action === "keep"
      ? "keep;"
      : `fileinto ${JSON.stringify(destinations[filter.action] ?? (filter.action === "archive" ? "Archive" : "Trash"))};`;
  return [
    'require ["fileinto"];',
    `if header ${test} ${quoteSieveString(filter.field)} ${quoteSieveString(filter.value)} {`,
    `  ${action}`,
    "}",
    "",
  ].join("\r\n");
}

export async function saveMailboxSieveFilter(
  mailbox: MailboxStoreIdentity,
  input: { name: string; filter: MailboxSieveFilter },
) {
  const { accountId, client } = mailboxClient(mailbox);
  const destination = await resolveSieveDestination(client, accountId, input.filter.action);
  return saveMailboxSieveScriptWithClient(client, accountId, {
    name: input.name,
    script: compileMailboxSieveFilter(input.filter, destination ? { [destination.role]: destination.name } : {}),
  });
}

export async function listMailboxSieveScripts(mailbox: MailboxStoreIdentity) {
  const { accountId, client } = mailboxClient(mailbox);
  const result = jmapMethodResult(
    await client.call(SIEVE_USING, [
      [
        "SieveScript/get",
        { accountId, ids: null, properties: ["id", "name", "isActive"] },
        "sieve-list",
      ],
    ]),
    "sieve-list",
  );
  return (result.list ?? []) as MailboxSieveScript[];
}

async function saveMailboxSieveScriptWithClient(
  client: StalwartJmapClient,
  accountId: string,
  input: { name: string; script: string },
) {
  if (UNSAFE_SIEVE_COMMAND.test(input.script)) {
    throw new Error("Sieve command is not allowed for mailbox filters");
  }
  const blobId = await client.uploadBlob(
    accountId,
    Buffer.from(input.script, "utf8"),
    "application/sieve",
  );
  await client.call(SIEVE_USING, [
    ["SieveScript/validate", { accountId, blobId }, "sieve-validate"],
  ]);
  const existing = jmapMethodResult(
    await client.call(SIEVE_USING, [
      [
        "SieveScript/get",
        { accountId, ids: null, properties: ["id", "name", "isActive"] },
        "sieve-existing",
      ],
    ]),
    "sieve-existing",
  ).list as MailboxSieveScript[];
  const current = existing.find((script) => script.name === input.name);
  const setArguments = current
    ? {
        accountId,
        update: { [current.id]: { name: input.name, blobId } },
        onSuccessActivateScript: current.id,
      }
    : {
        accountId,
        create: { newScript: { name: input.name, blobId } },
        onSuccessActivateScript: "#newScript",
      };
  const result = jmapMethodResult(
    await client.call(SIEVE_USING, [
      [
        "SieveScript/set",
        setArguments,
        "sieve-save",
      ],
    ]),
    "sieve-save",
  );
  return current
    ? (result.updated as Record<string, MailboxSieveScript>)[current.id] ?? current
    : (result.created as Record<string, MailboxSieveScript>).newScript;
}

export async function saveMailboxSieveScript(
  mailbox: MailboxStoreIdentity,
  input: { name: string; script: string },
) {
  const { accountId, client } = mailboxClient(mailbox);
  return saveMailboxSieveScriptWithClient(client, accountId, input);
}
