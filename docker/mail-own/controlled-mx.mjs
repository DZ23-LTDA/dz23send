import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const port = Number(process.env.CONTROLLED_MX_PORT ?? 25);
const outputPath =
  process.env.CONTROLLED_MX_OUTPUT ??
  "/var/lib/dz23-controlled-mx/messages.jsonl";
const hostname = process.env.CONTROLLED_MX_HOSTNAME ?? "controlled-mx.fixture";
const deferredRecipients = new Set(
  (process.env.CONTROLLED_MX_DEFERRED_RECIPIENTS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);
const bouncedRecipients = new Set(
  (process.env.CONTROLLED_MX_BOUNCED_RECIPIENTS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

await mkdir(dirname(outputPath), { recursive: true });

function response(socket, line) {
  socket.write(`${line}\r\n`);
}

function messageId(raw) {
  return raw.match(/^Message-ID:\s*(<[^>]+>)/im)?.[1] ?? null;
}

function transactionResult(state, raw, remoteAddress) {
  return {
    schemaVersion: 1,
    acceptedAt: new Date().toISOString(),
    remoteAddress: remoteAddress ?? null,
    envelope: {
      mailFrom: state.mailFrom,
      rcptTo: state.rcptTo,
    },
    message: {
      bytes: Buffer.byteLength(raw, "utf8"),
      sha256: createHash("sha256").update(raw, "utf8").digest("hex"),
      messageId: messageId(raw),
      raw,
    },
    result: "accepted",
  };
}

function parsePath(argument) {
  const value = argument.trim();
  const match = value.match(/^<([^>]*)>(?:\s|$)/);
  if (!match) return null;
  return match[1] ?? "";
}

const server = createServer((socket) => {
  socket.setEncoding("utf8");
  const state = {
    mailFrom: null,
    rcptTo: [],
    mode: "command",
    data: "",
    lineBuffer: "",
  };
  let processing = Promise.resolve();

  const resetTransaction = () => {
    state.mailFrom = null;
    state.rcptTo = [];
    state.mode = "command";
    state.data = "";
  };

  const finishData = async () => {
    const result = transactionResult(state, state.data, socket.remoteAddress);
    await appendFile(outputPath, `${JSON.stringify(result)}\n`, "utf8");
    response(socket, "250 2.0.0 queued");
    resetTransaction();
  };

  const handleLine = async (line) => {
    if (state.mode === "data") {
      if (line === ".") {
        await finishData();
        return;
      }
      state.data += `${line.startsWith("..") ? line.slice(1) : line}\r\n`;
      return;
    }

    const [verb, ...rest] = line.trim().split(/\s+/);
    const argument = rest.join(" ");
    switch ((verb ?? "").toUpperCase()) {
      case "EHLO":
      case "HELO":
        response(socket, `250-${hostname}`);
        response(socket, "250 SIZE 10485760");
        return;
      case "NOOP":
        response(socket, "250 2.0.0 ok");
        return;
      case "RSET":
        resetTransaction();
        response(socket, "250 2.0.0 reset");
        return;
      case "QUIT":
        response(socket, "221 2.0.0 bye");
        socket.end();
        return;
      case "MAIL": {
        const path = argument.match(/^FROM:\s*(.*)$/i)?.[1];
        const parsed = path ? parsePath(path) : null;
        if (parsed === null) {
          response(socket, "501 5.1.7 invalid MAIL FROM");
          return;
        }
        resetTransaction();
        state.mailFrom = parsed;
        response(socket, "250 2.1.0 sender ok");
        return;
      }
      case "RCPT": {
        if (state.mailFrom === null) {
          response(socket, "503 5.5.1 send MAIL FROM first");
          return;
        }
        const path = argument.match(/^TO:\s*(.*)$/i)?.[1];
        const parsed = path ? parsePath(path) : null;
        if (parsed === null || parsed.length === 0) {
          response(socket, "501 5.1.3 invalid RCPT TO");
          return;
        }
        const normalized = parsed.toLowerCase();
        if (deferredRecipients.has(normalized)) {
          response(socket, "450 4.2.0 temporary controlled MX deferral");
          return;
        }
        if (bouncedRecipients.has(normalized)) {
          response(socket, "550 5.1.1 controlled MX recipient rejected");
          return;
        }
        state.rcptTo.push(parsed);
        response(socket, "250 2.1.5 recipient ok");
        return;
      }
      case "DATA":
        if (state.mailFrom === null || state.rcptTo.length === 0) {
          response(socket, "503 5.5.1 send MAIL FROM and RCPT TO first");
          return;
        }
        state.mode = "data";
        state.data = "";
        response(socket, "354 end with <CRLF>.<CRLF>");
        return;
      default:
        response(socket, "502 5.5.2 command not implemented");
    }
  };

  socket.on("data", (chunk) => {
    state.lineBuffer += chunk;
    let separator;
    while ((separator = state.lineBuffer.indexOf("\n")) >= 0) {
      const line = state.lineBuffer.slice(0, separator).replace(/\r$/, "");
      state.lineBuffer = state.lineBuffer.slice(separator + 1);
      processing = processing
        .then(() => handleLine(line))
        .catch((error) => {
          response(socket, "451 4.3.0 temporary fixture failure");
          socket.destroy(error);
        });
    }
  });
  socket.on("error", () => {});
  socket.on("close", () => {});
  response(socket, `220 ${hostname} ESMTP controlled MX fixture`);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`controlled MX listening on TCP ${port}; output=${outputPath}`);
});

const shutdown = () => {
  if (!server.listening) return;
  server.close(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
