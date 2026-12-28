import test from "node:test";
import assert from "node:assert/strict";
import { verifySecretBoundary } from "./verify-secret-boundary.mjs";

const envSource = `
  client: {
    NEXT_PUBLIC_IS_CLOUD: z.string(),
  },
  runtimeEnv: {
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  },
`;
const composeSources = {
  "compose.yml":
    "  environment:\n    NEXTAUTH_SECRET: \${NEXTAUTH_SECRET:?required}\n",
};

test("accepts public-only client schema and required secret references", () => {
  assert.deepEqual(verifySecretBoundary({ envSource, composeSources }), {
    clientBoundary: true,
    composeFiles: 1,
  });
});

test("rejects a secret declared in the client schema", () => {
  assert.throws(
    () =>
      verifySecretBoundary({
        envSource: envSource.replace("NEXT_PUBLIC_IS_CLOUD", "NEXTAUTH_SECRET"),
        composeSources,
      }),
    /non-public client variable NEXTAUTH_SECRET/,
  );
});

test("rejects literal and optional production secrets", () => {
  assert.throws(
    () =>
      verifySecretBoundary({
        envSource,
        composeSources: {
          "compose.yml":
            "  environment:\n    STRIPE_SECRET_KEY: leaked\n    SMTP_PASSWORD: \${SMTP_PASSWORD:-}\n",
        },
      }),
    /secret STRIPE_SECRET_KEY is literal[\s\S]*secret SMTP_PASSWORD is not required at deploy|secret SMTP_PASSWORD is not required at deploy[\s\S]*secret STRIPE_SECRET_KEY is literal/,
  );
});
