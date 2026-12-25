import { Resolver } from "node:dns/promises";
import { describe, expect, it } from "vitest";
import { verifyOwnedDns } from "./owned-dns-verification";

const runFixture = process.env.DZ23_DNS_FIXTURE === "1";
const fixtureDescribe = runFixture ? describe : describe.skip;

fixtureDescribe("owned DNS verification against CoreDNS fixture", () => {
  it("reads the test zone through Node DNS and verifies all required records", async () => {
    const resolver = new Resolver();
    resolver.setServers(["127.0.0.1:10553"]);
    const result = await verifyOwnedDns(
      {
        domain: "example.test",
        verificationToken: "token-123",
        dkimSelector: "dz23",
        dkimPublicKey: "PUBLICKEY0123456",
        mxHostname: "mail.example.test",
        spfInclude: "unused.example.test",
        spfValue: "v=spf1 a:mail.example.test mx ~all",
      },
      {
        resolveTxt: (name) => resolver.resolveTxt(name),
        resolveMx: (name) => resolver.resolveMx(name),
      },
    );

    expect(result.verified).toBe(true);
    expect(result.drift).toEqual([]);
  });
});
