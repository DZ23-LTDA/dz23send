import { createDecipheriv, createHash } from "node:crypto";
import { connect } from "node:tls";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const subject = process.env.E2E_MESSAGE_SUBJECT ?? "Mensagem recebida via Stalwart";

function decrypt(value) {
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    createHash("sha256").update(process.env.NEXTAUTH_SECRET ?? "").digest(),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function imapCommand(socket, tag, command, bufferRef) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`IMAP timeout: ${tag}`)), 8000);
    const onData = (chunk) => {
      bufferRef.value += chunk;
      if (bufferRef.value.split("\r\n").some((line) => line.startsWith(`${tag} `))) {
        clearTimeout(timer);
        socket.off("data", onData);
        resolve(bufferRef.value);
      }
    };
    socket.on("data", onData);
    socket.write(`${tag} ${command}\r\n`);
  });
}

try {
  const message = await db.mailboxMessage.findFirst({
    where: { subject },
    select: { mailbox: { select: { storeCredentialCiphertext: true } } },
  });
  if (!message?.mailbox.storeCredentialCiphertext) {
    throw new Error("Mailbox credential is missing");
  }
  const credential = decrypt(message.mailbox.storeCredentialCiphertext);
  const separator = credential.lastIndexOf(":");
  const username = credential.slice(0, separator);
  const password = credential.slice(separator + 1);
  const socket = connect({
    host: "127.0.0.1",
    port: Number(process.env.STALWART_IMAP_PORT ?? 19994),
    rejectUnauthorized: false,
  });
  socket.setEncoding("utf8");
  const bufferRef = { value: "" };
  await new Promise((resolve, reject) => {
    socket.once("secureConnect", resolve);
    socket.once("error", reject);
  });
  await imapCommand(socket, "a1", `LOGIN ${username} ${password}`, bufferRef);
  await imapCommand(socket, "a2", "SELECT INBOX", bufferRef);
  const searchResponse = await imapCommand(
    socket,
    "a3",
    `SEARCH SUBJECT "${subject}"`,
    bufferRef,
  );
  await imapCommand(socket, "a4", "LOGOUT", bufferRef);
  socket.end();
  const searchLine = searchResponse
    .split("\r\n")
    .find((line) => line.startsWith("* SEARCH"));
  console.log(JSON.stringify({
    loginAndSelectOk: true,
    messageFound: Boolean(searchLine && searchLine.trim() !== "* SEARCH"),
  }));
} finally {
  await db.$disconnect();
}
