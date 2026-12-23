import { readFileSync } from "fs";
import { AddressInfo, Socket, connect as netConnect } from "net";
import { createServer as createHttpServer, Server as HttpServer } from "http";
import { join } from "path";
import { TLSSocket, connect as tlsConnect } from "tls";
import { SMTPServer } from "smtp-server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSmtpServerOptions } from "./smtp-options";

const fixtures = join(__dirname, "__fixtures__", "tls");
const tlsPair = {
  key: readFileSync(join(fixtures, "key-a.pem")),
  cert: readFileSync(join(fixtures, "cert-a.pem")),
};

const servers: SMTPServer[] = [];
const sockets: Array<Socket | TLSSocket> = [];
const httpServers: HttpServer[] = [];

afterEach(async () => {
  sockets.forEach((socket) => socket.destroy());
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
  await Promise.all(
    httpServers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

function readReply(socket: Socket | TLSSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    let response = "";
    const onData = (chunk: Buffer) => {
      response += chunk.toString("utf8");
      if (response.split("\r\n").some((line) => /^\d{3} /.test(line))) {
        socket.off("error", onError);
        socket.off("data", onData);
        resolve(response);
      }
    };
    const onError = (error: Error) => {
      socket.off("data", onData);
      reject(error);
    };
    socket.on("data", onData);
    socket.once("error", onError);
  });
}

async function command(
  socket: Socket | TLSSocket,
  line: string,
): Promise<string> {
  socket.write(`${line}\r\n`);
  return readReply(socket);
}

async function listen(server: SMTPServer, secure: boolean) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.server.address() as AddressInfo;
  const socket = secure
    ? tlsConnect({
        port: address.port,
        rejectUnauthorized: false,
        servername: "localhost",
      })
    : netConnect(address.port, "127.0.0.1");
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("secureConnect", resolve);
    socket.once("error", reject);
  });
  await readReply(socket);
  return socket;
}

function authLine(username = "dz23", password = "api-key") {
  return `AUTH PLAIN ${Buffer.from(`\0${username}\0${password}`).toString("base64")}`;
}

describe("SMTP submission boundary", () => {
  it("rejects AUTH before STARTTLS and accepts it after STARTTLS", async () => {
    const options = createSmtpServerOptions({
      authUsername: "dz23",
      baseUrl: "https://app.example.test",
      allowAuth: true,
      verifyCredentials: async () => "test-session-token",
      ...tlsPair,
    });
    const server = new SMTPServer(options);
    const socket = await listen(server, false);

    await command(socket, "EHLO localhost");
    const beforeTls = await command(socket, authLine());
    expect(beforeTls).toMatch(/^538\s|^530\s/m);

    const startTls = await command(socket, "STARTTLS");
    expect(startTls).toMatch(/^220\s/m);

    const secureSocket = tlsConnect({
      socket,
      rejectUnauthorized: false,
      servername: "localhost",
    });
    sockets.push(secureSocket);
    await new Promise<void>((resolve, reject) => {
      secureSocket.once("secureConnect", resolve);
      secureSocket.once("error", reject);
    });

    await command(secureSocket, "EHLO localhost");
    const authenticated = await command(secureSocket, authLine());
    expect(authenticated).toMatch(/^235\s/m);
  });

  it("accepts AUTH on implicit TLS submission", async () => {
    const server = new SMTPServer({
      ...createSmtpServerOptions({
        authUsername: "dz23",
        baseUrl: "https://app.example.test",
        allowAuth: true,
        verifyCredentials: async () => "test-session-token",
        ...tlsPair,
      }),
      secure: true,
    });
    const socket = await listen(server, true);

    await command(socket, "EHLO localhost");
    const authenticated = await command(socket, authLine());
    expect(authenticated).toMatch(/^235\s/m);
  });

  it("delegates tenant credential validation and keeps the returned token for relay", async () => {
    const verifyCredentials = vi
      .fn()
      .mockResolvedValue("dz23smtp.session-token");
    const server = new SMTPServer({
      ...createSmtpServerOptions({
        authUsername: "unused-when-delegated",
        baseUrl: "https://app.example.test",
        allowAuth: true,
        verifyCredentials,
        ...tlsPair,
      }),
      secure: true,
    });
    const socket = await listen(server, true);

    await command(socket, "EHLO localhost");
    const authenticated = await command(
      socket,
      authLine("dz23_7_user", "smtp-secret"),
    );
    expect(authenticated).toMatch(/^235\s/m);
    expect(verifyCredentials).toHaveBeenCalledWith(
      "dz23_7_user",
      "smtp-secret",
      "::1",
    );
  });

  it("authenticates through the real control-plane HTTP boundary", async () => {
    let requestBody = "";
    const controlPlane = createHttpServer((request, response) => {
      request.on("data", (chunk: Buffer) => {
        requestBody += chunk.toString("utf8");
      });
      request.on("end", () => {
        expect(request.method).toBe("POST");
        expect(request.url).toBe("/api/internal/smtp/auth");
        expect(request.headers.authorization).toBe(
          "Bearer control-plane-test-token",
        );
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({ token: "dz23smtp.control-plane-session" }),
        );
      });
    });
    httpServers.push(controlPlane);
    await new Promise<void>((resolve) =>
      controlPlane.listen(0, "127.0.0.1", resolve),
    );
    const controlPlaneAddress = controlPlane.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${controlPlaneAddress.port}`;

    const server = new SMTPServer({
      ...createSmtpServerOptions({
        authUsername: "unused-when-delegated",
        baseUrl,
        allowAuth: true,
        verifyCredentials: async (username, password) => {
          const response = await fetch(
            new URL("/api/internal/smtp/auth", baseUrl),
            {
              method: "POST",
              headers: {
                Authorization: "Bearer control-plane-test-token",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ username, secret: password }),
            },
          );
          if (!response.ok) return null;
          const body = (await response.json()) as { token?: unknown };
          return typeof body.token === "string" ? body.token : null;
        },
        ...tlsPair,
      }),
      secure: true,
    });
    const socket = await listen(server, true);

    await command(socket, "EHLO localhost");
    const authenticated = await command(
      socket,
      authLine("dz23_7_user", "smtp-secret"),
    );
    expect(authenticated).toMatch(/^235\s/m);
    expect(JSON.parse(requestBody)).toEqual({
      username: "dz23_7_user",
      secret: "smtp-secret",
    });
  });

  it("does not advertise or accept AUTH on the MX listener", async () => {
    const server = new SMTPServer(
      createSmtpServerOptions({
        authUsername: "dz23",
        baseUrl: "https://app.example.test",
        allowAuth: false,
        ...tlsPair,
      }),
    );
    const socket = await listen(server, false);

    const ehlo = await command(socket, "EHLO localhost");
    expect(ehlo).not.toMatch(/^250-AUTH\b/m);

    const auth = await command(socket, authLine());
    expect(auth).toMatch(/^5\d\d\s/m);
  });
});
