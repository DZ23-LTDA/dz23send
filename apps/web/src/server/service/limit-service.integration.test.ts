import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LimitService } from "./limit-service";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("LimitService atomic reservations", () => {
  beforeEach(async () => {
    await resetRedis();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("admits only the configured recipient total under concurrent claims", async () => {
    const teamId = 923;
    const day = "2099-01-01";
    const claims = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        LimitService.reserveNewSenderSlot(
          teamId,
          `concurrent-email-${index}`,
          1,
          3,
          day,
        ),
      ),
    );

    expect(claims.filter(Boolean)).toHaveLength(3);
    expect(
      await LimitService.reserveNewSenderSlot(
        teamId,
        "concurrent-email-0",
        1,
        3,
        day,
      ),
    ).toBe(true);
    expect(
      await LimitService.reserveNewSenderSlot(
        teamId,
        "concurrent-email-overflow",
        1,
        3,
        day,
      ),
    ).toBe(false);
  });
});
