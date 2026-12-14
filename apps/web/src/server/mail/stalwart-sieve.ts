import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { decryptMailboxCredential } from "./mailbox-store-crypto";

const SIEVE_USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:sieve"];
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

export type MailboxSieveScript = {
  id: string;
  name?: string;
  isActive?: boolean;
};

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

export async function saveMailboxSieveScript(
  mailbox: MailboxStoreIdentity,
  input: { name: string; script: string },
) {
  if (UNSAFE_SIEVE_COMMAND.test(input.script)) {
    throw new Error("Sieve command is not allowed for mailbox filters");
  }
  const { accountId, client } = mailboxClient(mailbox);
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
