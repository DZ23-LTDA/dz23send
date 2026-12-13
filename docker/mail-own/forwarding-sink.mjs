import { appendFile, mkdir } from "node:fs/promises";
import { createServer } from "node:net";

const port = Number(process.env.FORWARDING_SINK_PORT ?? 10026);
const output = process.env.FORWARDING_SINK_OUTPUT ?? "/var/lib/dz23-sink/messages.jsonl";

await mkdir(new URL(".", `file://${output}`).pathname.replace(/\\/g, "/"), { recursive: true }).catch(() => undefined);

const server = createServer((socket) => {
  let commandBuffer = "";
  let message = "";
  let inData = false;
  socket.write("220 dz23-forwarding-sink ESMTP\r\n");
  socket.on("error", (error) => {
    if (error.code !== "ECONNRESET") {
      console.error(`forwarding sink socket error: ${error.message}`);
    }
  });

  socket.on("data", async (chunk) => {
    const text = chunk.toString("utf8");
    if (inData) {
      message += text;
      const terminator = message.indexOf("\r\n.\r\n");
      if (terminator === -1) return;
      const raw = message.slice(0, terminator);
      await appendFile(output, `${JSON.stringify({ receivedAt: new Date().toISOString(), message: raw })}\n`);
      const remainder = message.slice(terminator + 5);
      message = "";
      inData = false;
      socket.write("250 2.0.0 queued\r\n");
      if (remainder.length === 0) return;
      commandBuffer += remainder;
    } else {
      commandBuffer += text;
    }
    const lines = commandBuffer.split("\r\n");
    commandBuffer = lines.pop() ?? "";
    for (const line of lines) {
      const command = line.toUpperCase();
      if (command.startsWith("EHLO") || command.startsWith("HELO")) {
        socket.write("250-dz23-forwarding-sink\r\n250 8BITMIME\r\n");
      } else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) {
        socket.write("250 2.1.0 accepted\r\n");
      } else if (command === "DATA") {
        inData = true;
        socket.write("354 3.0.0 send message\r\n");
      } else if (command === "RSET" || command === "NOOP") {
        socket.write("250 2.0.0 ok\r\n");
      } else if (command === "QUIT") {
        socket.end("221 2.0.0 closing\r\n");
      }
    }
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`forwarding sink listening on ${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
